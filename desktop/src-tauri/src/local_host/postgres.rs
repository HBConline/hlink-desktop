//! 便携 PostgreSQL：确保二进制 + initdb + pg_ctl 启动/停止 + pg_isready 等待 + 建库。

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use crate::util::configure_no_window;

use super::download::{download_file, extract_zip, find_executable};
use super::manifest::{artifacts, ArtifactKind};

pub const PG_PORT: u16 = 5432;
const PG_USER: &str = "buzz";
const PG_DB: &str = "buzz";

/// 确保 Postgres 二进制已下载解压，返回含 initdb/pg_ctl 的 bin 目录。
pub fn ensure_binaries(
    runtimes_root: &Path,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<PathBuf, String> {
    let component_dir = runtimes_root.join("postgres");
    // EDB 二进制 zip 解压后顶层是 pgsql/。
    let bin_dir = component_dir.join("pgsql").join("bin");
    if bin_dir.join("postgres.exe").exists() {
        return Ok(bin_dir);
    }

    let artifact = artifacts()
        .and_then(|list| {
            list.into_iter()
                .find(|a| a.component == "postgres" && a.kind == ArtifactKind::Zip)
        })
        .ok_or_else(|| "本机托管不支持当前平台".to_string())?;

    std::fs::create_dir_all(&component_dir).map_err(|e| e.to_string())?;
    let archive = component_dir.join(artifact.filename);
    if !archive.exists() {
        download_file(artifact.url, &archive, artifact.sha256, 512 * 1024 * 1024, progress)?;
    }
    extract_zip(&archive, &component_dir)?;

    if bin_dir.join("postgres.exe").exists() {
        Ok(bin_dir)
    } else {
        find_executable(&component_dir, "postgres")
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .ok_or_else(|| "Postgres 解压后未找到 postgres.exe".to_string())
    }
}

/// 首次初始化数据目录（幂等：已存在 PG_VERSION 则跳过）。
pub fn initdb_if_needed(bin_dir: &Path, data_dir: &Path) -> Result<(), String> {
    if data_dir.join("PG_VERSION").exists() {
        return Ok(());
    }
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let initdb = bin_dir.join("initdb.exe");
    let mut cmd = Command::new(&initdb);
    configure_no_window(&mut cmd);
    cmd.arg("-D")
        .arg(data_dir)
        .arg("-U")
        .arg(PG_USER)
        .arg("-A")
        .arg("trust")
        .arg("--encoding=UTF8")
        .arg("--no-locale");
    let out = cmd.output().map_err(|e| format!("initdb 失败: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "initdb 失败: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(())
}

/// 用 pg_ctl 启动（spawn 不等待，由调用方 wait_ready 轮询）。
/// Windows 上 `cmd.output()` + CREATE_NO_WINDOW 可能导致 pg_ctl 子进程挂起，
/// 改用 `cmd.spawn()` 立即返回，不阻塞在 pg_ctl。
pub fn start(bin_dir: &Path, data_dir: &Path, port: u16) -> Result<(), String> {
    let pg_ctl = bin_dir.join("pg_ctl.exe");
    let mut cmd = Command::new(&pg_ctl);
    configure_no_window(&mut cmd);
    cmd.arg("-D")
        .arg(data_dir)
        .arg("-l")
        .arg("NUL")
        .arg("-o")
        .arg(format!("-p {port} -h 127.0.0.1"))
        .arg("-w")
        .arg("start");
    cmd.spawn().map_err(|e| format!("pg_ctl start 失败: {e}"))?;
    Ok(())
}

/// 轮询 pg_isready 直到就绪或超时。
pub fn wait_ready(bin_dir: &Path, port: u16, timeout: Duration) -> Result<(), String> {
    let pg_isready = bin_dir.join("pg_isready.exe");
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        let mut cmd = Command::new(&pg_isready);
        configure_no_window(&mut cmd);
        cmd.arg("-h").arg("127.0.0.1").arg("-p").arg(port.to_string());
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                return Ok(());
            }
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    Err("等待 Postgres 就绪超时".to_string())
}

/// 确保 `buzz` 数据库存在（幂等）。
pub fn ensure_database(bin_dir: &Path, port: u16) -> Result<(), String> {
    let psql = bin_dir.join("psql.exe");
    let mut cmd = Command::new(&psql);
    configure_no_window(&mut cmd);
    cmd.arg("-h")
        .arg("127.0.0.1")
        .arg("-p")
        .arg(port.to_string())
        .arg("-U")
        .arg(PG_USER)
        .arg("-d")
        .arg("postgres")
        .arg("-tAc")
        .arg("SELECT 1 FROM pg_database WHERE datname = 'buzz'");
    let out = cmd.output().map_err(|e| format!("psql 查询失败: {e}"))?;
    if !out.status.success() {
        return Err(format!("psql 查询失败: {}", String::from_utf8_lossy(&out.stderr)));
    }
    if String::from_utf8_lossy(&out.stdout).trim() == "1" {
        return Ok(());
    }

    let createdb = bin_dir.join("createdb.exe");
    let mut cmd = Command::new(&createdb);
    configure_no_window(&mut cmd);
    cmd.arg("-h")
        .arg("127.0.0.1")
        .arg("-p")
        .arg(port.to_string())
        .arg("-U")
        .arg(PG_USER)
        .arg(PG_DB);
    let out = cmd.output().map_err(|e| format!("createdb 失败: {e}"))?;
    if !out.status.success() {
        return Err(format!("createdb 失败: {}", String::from_utf8_lossy(&out.stderr)));
    }
    Ok(())
}

/// 优雅停 Postgres（fast 模式，非 kill）。
pub fn stop(bin_dir: &Path, data_dir: &Path) {
    let pg_ctl = bin_dir.join("pg_ctl.exe");
    let mut cmd = Command::new(&pg_ctl);
    configure_no_window(&mut cmd);
    cmd.arg("-D")
        .arg(data_dir)
        .arg("-m")
        .arg("fast")
        .arg("-w")
        .arg("stop");
    let _ = cmd.output();
}

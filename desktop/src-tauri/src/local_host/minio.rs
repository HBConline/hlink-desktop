//! 便携 MinIO + mc：确保二进制 + spawn server + 等健康 + 建 bucket。

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::{Duration, Instant};

use crate::util::configure_no_window;

use super::download::download_file;
use super::manifest::artifacts;

pub const MINIO_PORT: u16 = 9010;
pub const MINIO_CONSOLE_PORT: u16 = 9011;
const MINIO_ROOT_USER: &str = "minioadmin";
const MINIO_ROOT_PASSWORD: &str = "minioadmin";

/// 确保 minio.exe 与 mc.exe 已下载，返回组件目录。
pub fn ensure_binaries(
    runtimes_root: &Path,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<PathBuf, String> {
    let component_dir = runtimes_root.join("minio");
    std::fs::create_dir_all(&component_dir).map_err(|e| e.to_string())?;

    let list = artifacts().ok_or_else(|| "本机托管不支持当前平台".to_string())?;
    for artifact in list.iter().filter(|a| a.component == "minio") {
        let dest = component_dir.join(artifact.filename);
        if !dest.exists() {
            download_file(artifact.url, &dest, artifact.sha256, 256 * 1024 * 1024, progress)?;
        }
    }
    Ok(component_dir)
}

/// spawn minio server，绑定 127.0.0.1。
pub fn spawn(component_dir: &Path, data_dir: &Path, port: u16) -> Result<Child, String> {
    let minio = component_dir.join("minio.exe");
    if !minio.exists() {
        return Err("未找到 minio.exe".to_string());
    }
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let mut cmd = Command::new(&minio);
    configure_no_window(&mut cmd);
    cmd.arg("server")
        .arg(data_dir)
        .arg("--address")
        .arg(format!("127.0.0.1:{port}"))
        .arg("--console-address")
        .arg(format!("127.0.0.1:{MINIO_CONSOLE_PORT}"))
        .env("MINIO_ROOT_USER", MINIO_ROOT_USER)
        .env("MINIO_ROOT_PASSWORD", MINIO_ROOT_PASSWORD);
    cmd.spawn().map_err(|e| format!("启动 minio 失败: {e}"))
}

/// 轮询 `/minio/health/live` 直到 200 或超时。
pub fn wait_ready(port: u16, timeout: Duration) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{port}/minio/health/live");
    let client = reqwest::blocking::Client::new();
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(resp) = client.get(&url).send() {
            if resp.status().is_success() {
                return Ok(());
            }
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    Err("等待 MinIO 就绪超时".to_string())
}

/// 用 mc 创建 `buzz-media` bucket（幂等）。
/// MinIO 健康检查通过后 IAM 可能尚未初始化，带重试。
pub fn ensure_bucket(component_dir: &Path, port: u16) -> Result<(), String> {
    let mc = component_dir.join("mc.exe");
    if !mc.exists() {
        return Err("未找到 mc.exe".to_string());
    }
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        let mut cmd = Command::new(&mc);
        configure_no_window(&mut cmd);
        cmd.arg("mb")
            .arg("--ignore-existing")
            .arg("local/buzz-media")
            .env(
                "MC_HOST_local",
                format!("http://{MINIO_ROOT_USER}:{MINIO_ROOT_PASSWORD}@127.0.0.1:{port}"),
            );
        let out = cmd.output().map_err(|e| format!("mc mb 失败: {e}"))?;
        if out.status.success() {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Err(format!(
                "mc mb 失败: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

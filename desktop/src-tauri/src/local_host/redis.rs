//! 便携 Redis（tporadowski 5.0.14.1）：确保二进制 + spawn + PING 等待。

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::{Duration, Instant};

use crate::util::configure_no_window;

use super::download::{download_file, extract_zip, find_executable};
use super::manifest::artifacts;

pub const REDIS_PORT: u16 = 6379;

/// 确保 Redis 二进制已下载解压，返回组件目录。
pub fn ensure_binaries(
    runtimes_root: &Path,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<PathBuf, String> {
    let component_dir = runtimes_root.join("redis");
    if find_executable(&component_dir, "redis-server").is_some() {
        return Ok(component_dir);
    }

    let artifact = artifacts()
        .and_then(|list| list.into_iter().find(|a| a.component == "redis"))
        .ok_or_else(|| "本机托管不支持当前平台".to_string())?;

    std::fs::create_dir_all(&component_dir).map_err(|e| e.to_string())?;
    let archive = component_dir.join(artifact.filename);
    if !archive.exists() {
        download_file(artifact.url, &archive, artifact.sha256, 128 * 1024 * 1024, progress)?;
    }
    extract_zip(&archive, &component_dir)?;

    find_executable(&component_dir, "redis-server")
        .map(|_| component_dir)
        .ok_or_else(|| "Redis 解压后未找到 redis-server.exe".to_string())
}

/// spawn redis-server，绑定 127.0.0.1，禁用持久化（数据走 Postgres，Redis 仅 pub/sub + 缓存）。
pub fn spawn(component_dir: &Path, data_dir: &Path, port: u16) -> Result<Child, String> {
    let server = find_executable(component_dir, "redis-server")
        .ok_or_else(|| "未找到 redis-server.exe".to_string())?;
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let mut cmd = Command::new(&server);
    configure_no_window(&mut cmd);
    cmd.arg("--port")
        .arg(port.to_string())
        .arg("--bind")
        .arg("127.0.0.1")
        .arg("--dir")
        .arg(data_dir)
        .arg("--save")
        .arg("")
        .arg("--appendonly")
        .arg("no");
    cmd.spawn().map_err(|e| format!("启动 redis-server 失败: {e}"))
}

/// TCP PING 轮询直到 `+PONG` 或超时。
pub fn wait_ready(port: u16, timeout: Duration) -> Result<(), String> {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(mut stream) = TcpStream::connect(("127.0.0.1", port)) {
            if stream.write_all(b"PING\r\n").is_ok() {
                let mut buf = [0u8; 16];
                if stream.read(&mut buf).is_ok()
                    && String::from_utf8_lossy(&buf).starts_with("+PONG")
                {
                    return Ok(());
                }
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err("等待 Redis 就绪超时".to_string())
}

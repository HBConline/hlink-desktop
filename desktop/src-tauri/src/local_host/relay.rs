//! 内置 relay：定位 buzz-relay 可执行文件，组装 env，spawn，等 /_readiness。

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::{Duration, Instant};

use crate::util::configure_no_window;

pub const RELAY_PORT: u16 = 3000;
pub const RELAY_HEALTH_PORT: u16 = 8080;
pub const RELAY_METRICS_PORT: u16 = 9102;

/// 定位 buzz-relay（dev 走 target/debug，生产走 sidecar/current_exe 同目录）。
pub fn resolve_relay() -> Option<PathBuf> {
    crate::managed_agents::resolve_command("buzz-relay")
}

/// relay 子进程 env 面（来自 `crates/buzz-relay/src/config.rs`）。
pub struct RelayEnv {
    pub database_url: String,
    pub redis_url: String,
    pub relay_url: String,
    pub relay_private_key: String,
    pub owner_pubkey: String,
    pub s3_endpoint: String,
}

/// spawn relay 子进程。
pub fn spawn(relay_bin: &Path, env: &RelayEnv, data_root: &Path) -> Result<Child, String> {
    let mut cmd = Command::new(relay_bin);
    configure_no_window(&mut cmd);
    cmd.env("DATABASE_URL", &env.database_url)
        .env("REDIS_URL", &env.redis_url)
        .env("BUZZ_BIND_ADDR", format!("0.0.0.0:{RELAY_PORT}"))
        .env("RELAY_URL", &env.relay_url)
        .env("BUZZ_RELAY_PRIVATE_KEY", &env.relay_private_key)
        .env("RELAY_OWNER_PUBKEY", &env.owner_pubkey)
        .env("BUZZ_AUTO_MIGRATE", "1")
        .env("BUZZ_HEALTH_PORT", RELAY_HEALTH_PORT.to_string())
        .env("BUZZ_METRICS_PORT", RELAY_METRICS_PORT.to_string())
        .env("BUZZ_S3_ENDPOINT", &env.s3_endpoint)
        .env("BUZZ_S3_ACCESS_KEY", "minioadmin")
        .env("BUZZ_S3_SECRET_KEY", "minioadmin")
        .env("BUZZ_S3_BUCKET", "buzz-media")
        .env("BUZZ_S3_REGION", "us-east-1")
        .env("BUZZ_S3_ADDRESSING_STYLE", "path")
        .env("BUZZ_GIT_REPO_PATH", data_root.join("git-repos"))
        .env("BUZZ_GIT_PACK_CACHE_PATH", data_root.join("git-pack-cache"));
    cmd.spawn().map_err(|e| format!("启动 buzz-relay 失败: {e}"))
}

/// 轮询 `/_readiness` 直到 200 或超时。
pub fn wait_ready(health_port: u16, timeout: Duration) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{health_port}/_readiness");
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
    Err("等待 relay 就绪超时".to_string())
}

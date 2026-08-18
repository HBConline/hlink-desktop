//! 本机托管编排：下载 → initdb → spawn 4 进程 → 等健康 → 登记。

use std::path::PathBuf;
use std::process::Child;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::managed_agents::terminate_process;

use super::download::{host_data_root, runtimes_root};
use super::{firewall, keys, lan_ip, minio, postgres, redis, relay};

const HEALTH_TIMEOUT: Duration = Duration::from_secs(120);

/// 本机托管进程注册表（Tauri managed state）。
#[derive(Default)]
pub struct LocalHostState {
    /// 已启动的子进程；`Some` = 本机托管在运行。
    pub processes: std::sync::Mutex<Option<LocalHostProcesses>>,
    /// 当前 relay 的 ws URL。
    pub relay_url: std::sync::Mutex<Option<String>>,
    /// 串行化 start/stop，避免并发起两套进程。
    pub install_lock: tokio::sync::Mutex<()>,
}

/// Postgres 经 pg_ctl 启动（脱离进程），故记录 bin/data 目录供优雅停止。
pub struct PostgresRuntime {
    pub bin_dir: PathBuf,
    pub data_dir: PathBuf,
}

/// 四个子进程的句柄。
pub struct LocalHostProcesses {
    pub postgres: Option<PostgresRuntime>,
    pub redis: Option<Child>,
    pub minio: Option<Child>,
    pub relay: Option<Child>,
}

impl LocalHostProcesses {
    pub(crate) fn stop(&mut self) {
        if let Some(c) = self.relay.take() {
            let _ = terminate_process(c.id());
        }
        if let Some(c) = self.minio.take() {
            let _ = terminate_process(c.id());
        }
        if let Some(c) = self.redis.take() {
            let _ = terminate_process(c.id());
        }
        if let Some(pg) = self.postgres.take() {
            postgres::stop(&pg.bin_dir, &pg.data_dir);
        }
    }
}

impl Drop for LocalHostProcesses {
    fn drop(&mut self) {
        self.stop();
    }
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostStartResult {
    pub relay_url: String,
    pub lan_ip: String,
    pub ports: Ports,
    pub status: String,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Ports {
    pub postgres: u16,
    pub redis: u16,
    pub minio: u16,
    pub relay: u16,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostStatus {
    pub running: bool,
    pub relay_url: Option<String>,
}

pub fn start_result(relay_url: String, lan_ip: String) -> LocalHostStartResult {
    LocalHostStartResult {
        relay_url,
        lan_ip,
        ports: Ports {
            postgres: postgres::PG_PORT,
            redis: redis::REDIS_PORT,
            minio: minio::MINIO_PORT,
            relay: relay::RELAY_PORT,
        },
        status: "ready".to_string(),
    }
}

/// 在阻塞线程中执行完整启动流程。返回 (进程句柄, relay_url, lan_ip)。
pub fn start_blocking(
    app: &AppHandle,
    owner_pubkey: &str,
) -> Result<(LocalHostProcesses, String, String), String> {
    if !cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        return Err("本机托管当前仅支持 Windows x86_64".to_string());
    }

    let runtimes = runtimes_root().ok_or_else(|| "无法定位运行时代码目录".to_string())?;
    let data_root = host_data_root().ok_or_else(|| "无法定位宿主数据目录".to_string())?;
    std::fs::create_dir_all(&runtimes).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&data_root).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(data_root.join("git-repos")).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(data_root.join("git-pack-cache")).map_err(|e| e.to_string())?;

    // 首次启动：从安装包 bundled resources 复制运行时，跳过下载。
    super::download::copy_bundled_runtimes(app)?;

    let mut progress = |downloaded: u64, total: Option<u64>| {
        let _ = app.emit(
            "local-host://progress",
            serde_json::json!({ "downloadedBytes": downloaded, "totalBytes": total }),
        );
    };

    let mut spawned = LocalHostProcesses {
        postgres: None,
        redis: None,
        minio: None,
        relay: None,
    };

    // M3: 探测 LAN IP 用于 RELAY_URL 与返回；relay 绑 0.0.0.0，只有它需要放行。
    let lan_ip = lan_ip::detect_lan_ip();
    let relay_url = format!("ws://{lan_ip}:{}", relay::RELAY_PORT);

    // 失败时清理已启动的子进程。
    let result = (|| -> Result<(), String> {
        emit_phase(app, "postgres-download")?;
        let pg_bin = postgres::ensure_binaries(&runtimes, &mut progress)?;
        let pg_data = data_root.join("postgres-data");
        emit_phase(app, "postgres-initdb")?;
        postgres::initdb_if_needed(&pg_bin, &pg_data)?;
        emit_phase(app, "postgres-start")?;
        postgres::start(&pg_bin, &pg_data, postgres::PG_PORT)?;
        postgres::wait_ready(&pg_bin, postgres::PG_PORT, HEALTH_TIMEOUT)?;
        postgres::ensure_database(&pg_bin, postgres::PG_PORT)?;
        spawned.postgres = Some(PostgresRuntime {
            bin_dir: pg_bin,
            data_dir: pg_data,
        });

        emit_phase(app, "redis-download")?;
        let redis_bin = redis::ensure_binaries(&runtimes, &mut progress)?;
        let redis_data = data_root.join("redis-data");
        emit_phase(app, "redis-start")?;
        let redis_child = redis::spawn(&redis_bin, &redis_data, redis::REDIS_PORT)?;
        redis::wait_ready(redis::REDIS_PORT, HEALTH_TIMEOUT)?;
        spawned.redis = Some(redis_child);

        emit_phase(app, "minio-download")?;
        let minio_bin = minio::ensure_binaries(&runtimes, &mut progress)?;
        let minio_data = data_root.join("minio-data");
        emit_phase(app, "minio-start")?;
        let minio_child = minio::spawn(&minio_bin, &minio_data, minio::MINIO_PORT)?;
        minio::wait_ready(minio::MINIO_PORT, HEALTH_TIMEOUT)?;
        minio::ensure_bucket(&minio_bin, minio::MINIO_PORT)?;
        spawned.minio = Some(minio_child);

        emit_phase(app, "relay-start")?;
        let relay_bin =
            relay::resolve_relay().ok_or_else(|| "未找到 buzz-relay 可执行文件".to_string())?;
        let relay_key = keys::relay_private_key(&data_root.join("relay.key"))?;
        // 防火墙放行 relay 端口；失败仅告警，不阻断（非管理员常见）。
        if let Err(warn) = firewall::open_port(relay::RELAY_PORT) {
            let _ = app.emit("local-host://warning", serde_json::json!({ "message": warn }));
        }
        let env = relay::RelayEnv {
            database_url: format!("postgres://buzz:buzz@127.0.0.1:{}/buzz", postgres::PG_PORT),
            redis_url: format!("redis://127.0.0.1:{}", redis::REDIS_PORT),
            relay_url: relay_url.clone(),
            relay_private_key: relay_key,
            owner_pubkey: owner_pubkey.to_string(),
            s3_endpoint: format!("http://127.0.0.1:{}", minio::MINIO_PORT),
        };
        let relay_child = relay::spawn(&relay_bin, &env, &data_root)?;
        relay::wait_ready(relay::RELAY_HEALTH_PORT, HEALTH_TIMEOUT)?;
        spawned.relay = Some(relay_child);

        emit_phase(app, "ready")?;
        Ok(())
    })();

    if let Err(e) = result {
        spawned.stop();
        return Err(e);
    }

    Ok((spawned, relay_url, lan_ip))
}

/// 读取当前状态（不探测健康，纯读 state）。
pub fn status(app: &AppHandle) -> Result<LocalHostStatus, String> {
    let state = app.state::<LocalHostState>();
    let running = state
        .processes
        .lock()
        .map_err(|e| e.to_string())?
        .is_some();
    let relay_url = state
        .relay_url
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    Ok(LocalHostStatus { running, relay_url })
}

fn emit_phase(app: &AppHandle, phase: &str) -> Result<(), String> {
    app.emit(
        "local-host://state",
        serde_json::json!({ "phase": phase }),
    )
    .map_err(|e| e.to_string())
}

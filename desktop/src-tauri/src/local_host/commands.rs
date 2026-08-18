//! Tauri 命令：本机托管 start/stop/status。

use tauri::{AppHandle, Manager};

use crate::app_state::AppState;

use super::relay;
use super::supervisor::{self, LocalHostStartResult, LocalHostState, LocalHostStatus};
use super::invite::{self, LocalHostInvite};

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostStartConfig {
    /// 社区名（M2 生成邀请时使用）。
    pub community_name: Option<String>,
}

/// 一键启动本机托管：下载便携 DB → initdb → 起 4 进程 → 等 relay 健康。
#[tauri::command]
pub async fn local_host_start(
    app: AppHandle,
    config: LocalHostStartConfig,
) -> Result<LocalHostStartResult, String> {
    let _ = config.community_name;
    let owner_pubkey = app.state::<AppState>().signing_keys()?.public_key().to_hex();

    let state = app.state::<LocalHostState>();
    let _guard = state.install_lock.lock().await;

    // 幂等：已在运行则直接返回。
    {
        let procs = state.processes.lock().map_err(|e| e.to_string())?;
        if procs.is_some() {
            let url = state
                .relay_url
                .lock()
                .map_err(|e| e.to_string())?
                .clone()
                .unwrap_or_else(|| format!("ws://127.0.0.1:{}", relay::RELAY_PORT));
            return Ok(supervisor::start_result(url, "127.0.0.1".to_string()));
        }
    }

    let app_handle = app.clone();
    let owner = owner_pubkey.clone();
    let (procs, relay_url, lan_ip) = tauri::async_runtime::spawn_blocking(move || {
        supervisor::start_blocking(&app_handle, &owner)
    })
    .await
    .map_err(|e| format!("本机托管启动失败: {e}"))??;

    *state.processes.lock().map_err(|e| e.to_string())? = Some(procs);
    *state.relay_url.lock().map_err(|e| e.to_string())? = Some(relay_url.clone());

    Ok(supervisor::start_result(relay_url, lan_ip))
}

/// 优雅停 4 子进程（Postgres 走 pg_ctl stop，其余 taskkill tree）。
#[tauri::command]
pub async fn local_host_stop(app: AppHandle) -> Result<(), String> {
    let state = app.state::<LocalHostState>();
    let _guard = state.install_lock.lock().await;
    let mut procs = state.processes.lock().map_err(|e| e.to_string())?;
    if let Some(mut p) = procs.take() {
        p.stop();
    }
    *state.relay_url.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

/// 查询本机托管运行状态。
#[tauri::command]
pub async fn local_host_status(app: AppHandle) -> Result<LocalHostStatus, String> {
    supervisor::status(&app)
}

/// 以 owner 身份 mint 一个本机托管邀请，返回 code + 落地页 URL。
#[tauri::command]
pub async fn local_host_mint_invite(app: AppHandle) -> Result<LocalHostInvite, String> {
    let state = app.state::<AppState>();
    let local = app.state::<LocalHostState>();
    if local.processes.lock().map_err(|e| e.to_string())?.is_none() {
        return Err("本机托管未运行，无法生成邀请".to_string());
    }
    invite::mint_invite(&state, &local).await
}

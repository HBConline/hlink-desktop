//! 本机托管邀请：以 owner 身份 NIP-98 签名 mint 邀请码（`POST /api/invites`）。

use reqwest::Method;
use serde::Serialize;

use crate::app_state::AppState;
use crate::relay::{
    build_nip98_auth_header, classify_request_error, parse_json_response, relay_error_message,
    relay_http_base_url,
};

use super::supervisor::LocalHostState;

/// relay 返回的邀请。字段来自 `mint_invite` 的 JSON 契约，蛇形命名与 relay 一致。
#[derive(Debug, serde::Deserialize)]
struct InviteResponse {
    code: String,
    expires_at: u64,
    #[serde(default)]
    max_uses: Option<i32>,
    #[serde(default)]
    uses_remaining: Option<i32>,
    url: String,
}

/// 暴露给前端的邀请，驼峰命名。
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LocalHostInvite {
    pub code: String,
    pub expires_at: u64,
    pub max_uses: Option<i32>,
    pub uses_remaining: Option<i32>,
    pub url: String,
}

/// 以用户 owner 身份 mint 一个邀请，返回可分享的 code + 落地页 URL。
///
/// 目标 relay 取本机托管当前 `relay_url`（`http://127.0.0.1:3000`，M3 起为 LAN IP），
/// 不经 workspace override——本机托管刚启动、未必已 apply_workspace。
pub async fn mint_invite(
    state: &AppState,
    local_host: &LocalHostState,
) -> Result<LocalHostInvite, String> {
    crate::relay_admission::wait_for_rate_limit().await;

    let relay_url = local_host
        .relay_url
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .unwrap_or_else(|| format!("ws://127.0.0.1:{}", super::relay::RELAY_PORT));

    let url = format!("{}/api/invites", relay_http_base_url(&relay_url));
    // 空 body `{}` → relay 侧走默认 TTL(72h)/无限次数。
    let body_bytes = b"{}".to_vec();
    let auth = build_nip98_auth_header(&Method::POST, &url, &body_bytes, state)?;

    let response = state
        .http_client
        .post(&url)
        .header("Authorization", auth)
        .header("Content-Type", "application/json")
        .body(body_bytes)
        .send()
        .await
        .map_err(|e| classify_request_error(&e))?;

    if !response.status().is_success() {
        return Err(relay_error_message(response).await);
    }

    let resp: InviteResponse = parse_json_response(response).await?;
    Ok(LocalHostInvite {
        code: resp.code,
        expires_at: resp.expires_at,
        max_uses: resp.max_uses,
        uses_remaining: resp.uses_remaining,
        url: resp.url,
    })
}

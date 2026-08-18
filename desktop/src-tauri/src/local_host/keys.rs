//! relay 签名私钥的生成与持久化（owner-only，仿 `save_key_file`）。

use std::path::Path;

use nostr::nips::nip19::ToBech32;
use nostr::Keys;

/// 读取或生成 relay 私钥，持久化为 nsec bech32（`BUZZ_RELAY_PRIVATE_KEY` 直接接受）。
/// 返回 nsec 字符串。relay 身份在重启间保持不变。
pub fn relay_private_key(path: &Path) -> Result<String, String> {
    if path.exists() {
        let content = std::fs::read_to_string(path).map_err(|e| format!("读取 relay.key: {e}"))?;
        let trimmed = content.trim();
        if !trimmed.is_empty() {
            // 校验可解析，避免损坏 key 被透传给 relay。
            Keys::parse(trimmed).map_err(|e| format!("解析 relay.key: {e}"))?;
            return Ok(trimmed.to_string());
        }
    }
    let keys = Keys::generate();
    crate::app_state::save_key_file(path, &keys)?;
    keys.secret_key()
        .to_bech32()
        .map_err(|e| format!("编码 relay nsec: {e}"))
}

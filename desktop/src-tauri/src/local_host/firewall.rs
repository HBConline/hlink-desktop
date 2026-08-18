//! 用 `netsh advfirewall` 放行 relay 入站端口（best-effort，非管理员时返回警告）。

use std::process::Command;

use crate::util::configure_no_window;

/// 放行 `port` 的 TCP 入站（relay 暴露给 LAN 的端口）。失败不阻断启动，返回原因供 UI 提示。
pub fn open_port(port: u16) -> Result<(), String> {
    let rule = format!("buzz-local-host-{port}");
    let mut cmd = Command::new("netsh");
    configure_no_window(&mut cmd);
    let output = cmd
        .arg("advfirewall")
        .arg("firewall")
        .arg("add")
        .arg("rule")
        .arg(format!("name={rule}"))
        .arg("dir=in")
        .arg("action=allow")
        .arg("protocol=TCP")
        .arg(format!("localport={port}"))
        .output()
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    Err(if stderr.is_empty() {
        format!("防火墙未放行端口 {port}（可能需要管理员权限，同网段设备将无法连接）")
    } else {
        stderr
    })
}

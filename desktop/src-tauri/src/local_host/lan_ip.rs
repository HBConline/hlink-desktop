//! 探测本机局域网 IPv4，用于 `RELAY_URL=ws://<LAN_IP>:3000` 供同网段设备加入。

use std::net::{IpAddr, Ipv4Addr, UdpSocket};

/// 返回首选局域网 IPv4；探测失败回退 `127.0.0.1`。
pub fn detect_lan_ip() -> String {
    detect().map(|ip| ip.to_string()).unwrap_or_else(|| "127.0.0.1".to_string())
}

/// UDP connect 到公共 IP（不发任何报文），由 OS 路由表选出对外网卡，
/// 读 `local_addr()` 得到该网卡的 LAN IP。离线/无网卡返回 `None`。
fn detect() -> Option<IpAddr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    let ip = socket.local_addr().ok()?.ip();
    match ip {
        IpAddr::V4(v4) if is_usable_lan_ip(v4) => Some(IpAddr::V4(v4)),
        _ => None,
    }
}

/// 排除回环、未指定、链路本地（169.254，APIPA 无 DHCP）——这些都不是可分享的 LAN 地址。
fn is_usable_lan_ip(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    !ip.is_loopback()
        && !ip.is_unspecified()
        && !(o[0] == 169 && o[1] == 254)
}

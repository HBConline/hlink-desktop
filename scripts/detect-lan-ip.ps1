# detect-lan-ip.ps1 — 输出当前活跃局域网网卡的 IPv4 地址(纯 IP,无换行噪声)
#
# 用途:热点/WiFi 的 DHCP 每次连接都会重新分配 IP,不能硬编码。这里用
# 「默认网关对应的、处于 Up 状态的网卡」来定位正在通外网的那张网卡
# (即热点/局域网),返回它的本机 IP。其他设备连同一网络后,用这个 IP 访问
# 本机的 relay。
#
# 无默认网关(纯本机)时回退到 127.0.0.1。

$ip = (Get-NetIPConfiguration |
    Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } |
    Select-Object -First 1).IPv4Address.IPAddress

if ($ip) {
    Write-Output $ip
} else {
    Write-Output "127.0.0.1"
}

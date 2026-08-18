#!/usr/bin/env bash
# 把「持有数据的社区」重定向到当前局域网 host,让本机与局域网内其他设备共享同一个工作区。
#
# 背景(为什么需要这一步):relay 的 row-zero 多租户模型用 communities.host
# (UNIQUE lower(host)) 作为唯一选择器。局域网内另一台设备连接 ws://<本机IP>:3000,
# 它的 Host 头就是 <本机IP>:3000,只能命中 host 正好等于这个值的社区。本机应用默认
# 连的是 127.0.0.1:3000 / localhost:3000,那是另一个社区。要共享数据,就必须把
# 数据所在社区的 host 改成当前局域网 IP。这里只改 host 字符串,community id 以及
# 它下面的 channels / events / relay_members 全部不动。
#
# 幂等:同一 IP 再跑一次 → host 已一致 → 直接跳过。IP 变了 → 从旧 IP host 改到
# 新 IP host。首次从 127.0.0.1:3000 切到局域网 IP 也走同一条路径。
#
# 用法: repoint-lan-community.sh <lan-ip> [db-name]
set -euo pipefail

LAN_IP="${1:-}"
DB_NAME="${2:-buzz}"
if [[ -z "$LAN_IP" ]]; then
  echo "usage: repoint-lan-community.sh <lan-ip>" >&2
  exit 1
fi

# 只接受干净的 IPv4(防御性;来源是 detect-lan-ip.ps1 的 Get-NetIPConfiguration,
# 正常情况下就是纯 IP,不包含空格/分号等可注入字符)。
if ! [[ "$LAN_IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "error: invalid lan-ip '${LAN_IP}'" >&2
  exit 1
fi

LAN_HOST="${LAN_IP}:3000"

psql_exec() {
  docker exec buzz-postgres psql -U buzz -d "$DB_NAME" -v ON_ERROR_STOP=1 -tAc "$1"
}

# 「主社区」= 持有 channels(即用户数据)的那个。全新安装没有数据时为空,
# 这时什么都不做——relay 启动时会用 RELAY_URL 自动 ensure 出 LAN host。
PRIMARY_ID="$(psql_exec "SELECT community_id FROM channels GROUP BY community_id ORDER BY count(*) DESC LIMIT 1;")"

if [[ -z "$PRIMARY_ID" ]]; then
  echo "[lan] 无数据社区,跳过迁移(relay 启动时会自动创建 ${LAN_HOST})"
  exit 0
fi

CURRENT_HOST="$(psql_exec "SELECT host FROM communities WHERE id = '${PRIMARY_ID}';")"

if [[ "${CURRENT_HOST,,}" == "${LAN_HOST,,}" ]]; then
  echo "[lan] 社区已在 ${LAN_HOST},无需迁移"
  exit 0
fi

# 先清理可能占着 LAN host 的空社区(上次以不同 IP 跑时 relay 自动 seed 出来的)。
# 只有确认它「空无一物」才删,避免误删任何数据。
psql_exec "
DELETE FROM communities
WHERE lower(host) = lower('${LAN_HOST}')
  AND NOT EXISTS (SELECT 1 FROM channels      WHERE community_id = communities.id)
  AND NOT EXISTS (SELECT 1 FROM relay_members WHERE community_id = communities.id)
  AND NOT EXISTS (SELECT 1 FROM events        WHERE community_id = communities.id);
"

# 把数据社区改到当前 LAN host。
psql_exec "UPDATE communities SET host = '${LAN_HOST}' WHERE id = '${PRIMARY_ID}';"

echo "[lan] 社区迁移: ${CURRENT_HOST} -> ${LAN_HOST}"

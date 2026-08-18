@echo off
title Buzz Local Stack
cd /d D:\buzz-main\buzz-main
set PATH=C:\Users\HBC\.cargo\bin;C:\Program Files\Git\usr\bin;%PATH%
set SHERPA_ONNX_ARCHIVE_DIR=D:\buzz-main\buzz-main\sherpa-cache

rem ── AI 配置,agent 走 DeepSeek ──
set ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic
set ANTHROPIC_AUTH_TOKEN=sk-dc87df5cc71f43258256daa3593a91ac
set ANTHROPIC_API_KEY=sk-dc87df5cc71f43258256daa3593a91ac
set ANTHROPIC_MODEL=deepseek-v4-flash

rem ── 局域网联机,自动检测当前热点/WiFi 的 IP ──
rem 热点 DHCP 每次连接都会换 IP,所以每次启动都要重新检测。
rem detect-lan-ip.ps1 用默认网关对应的 Up 网卡定位正在通外网的那张卡。
set "LAN_IP="
for /f "delims=" %%a in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\detect-lan-ip.ps1"') do set "LAN_IP=%%a"
if not defined LAN_IP set "LAN_IP=127.0.0.1"

rem relay 对外公布的地址用局域网 IP,本机应用也连这个 IP,这样两边共享同一个社区。
rem RELAY_URL 让 relay 启动时 seed 出 LAN 社区;BUZZ_RELAY_URL 让桌面应用默认连它。
rem just dev 的 dotenv-load 不会覆盖已 set 的环境变量,所以能盖掉 .env 里的 127.0.0.1。
set RELAY_URL=ws://%LAN_IP%:3000
set BUZZ_RELAY_URL=ws://%LAN_IP%:3000

rem IP 变了才重置桌面端已保存的社区。
rem 存一份上次的 IP 到 .lan-ip.cache,相同就跳过重置,保留草稿/主题等本地状态。
set "CACHE_FILE=%~dp0.lan-ip.cache"
set "LAST_IP="
if exist "%CACHE_FILE%" set /p LAST_IP=<"%CACHE_FILE%"
if "%LAST_IP%"=="%LAN_IP%" goto ip_same
set BUZZ_RESET_WEBVIEW_STATE=1
<nul set /p "=%LAN_IP%">"%CACHE_FILE%"
:ip_same

echo.
echo  ============================================
echo    Buzz 局域网模式
echo    本机地址: ws://%LAN_IP%:3000
echo    其他设备在 Buzz 加入社区 填这个地址即可联机
echo  ============================================
echo.

rem ── 放行防火墙,需要管理员权限 ──
net session >nul 2>&1
if errorlevel 1 goto not_admin
netsh advfirewall firewall add rule name="Buzz Relay 3000" dir=in action=allow protocol=TCP localport=3000 >nul 2>&1
echo [防火墙] 已放行端口 3000。
echo.
goto firewall_done
:not_admin
echo [!] 当前不是管理员,无法放行防火墙端口 3000。
echo     首次请右键 start-buzz.cmd 选 以管理员身份运行 一次。
echo     或手动执行下面这条 只需一次:
echo     netsh advfirewall firewall add rule name="Buzz Relay 3000" dir=in action=allow protocol=TCP localport=3000
echo.
:firewall_done

echo [1/3] 检查 Docker...
docker info >nul 2>&1
if not errorlevel 1 goto docker_ok
echo 启动 Docker Desktop...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
echo 等待 Docker 30 秒...
timeout /t 30 /nobreak >nul
:docker_ok

echo [2/3] 等待 Postgres 就绪...
set /a PG_WAIT=0
:wait_postgres
docker exec buzz-postgres pg_isready -U buzz -d buzz >nul 2>&1
if not errorlevel 1 goto postgres_ready
set /a PG_WAIT+=1
if %PG_WAIT% GEQ 30 goto postgres_timeout
timeout /t 2 /nobreak >nul
goto wait_postgres
:postgres_timeout
echo [!] Postgres 30 秒内未就绪,继续启动,relay 可能报错。
goto start_stack
:postgres_ready
echo [Postgres] 已就绪。

echo [3/3] 迁移社区到局域网地址 %LAN_IP%:3000 ...
bash "%~dp0scripts\repoint-lan-community.sh" "%LAN_IP%"
if errorlevel 1 echo [!] 社区迁移失败,继续启动,可能连到空社区。

:start_stack
echo 启动 relay + 应用...
just dev

echo.
echo Stack 已停止。
echo 局域网地址,下次启动会重新检测: ws://%LAN_IP%:3000
pause >nul

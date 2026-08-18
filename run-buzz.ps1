# run-buzz.ps1 — hidden one-click launcher for LAN multiplayer.
# Double-clicked via run-buzz.vbs (no console window). Starts Docker + Postgres,
# repoints the community to the current LAN IP, starts the relay hidden, then
# launches the production Buzz.exe with the right env vars.

$ErrorActionPreference = "Continue"
$repo = "D:\buzz-main\buzz-main"
$relay = Join-Path $repo "target\debug\buzz-relay.exe"
$buzzExe = Join-Path $repo "desktop\src-tauri\target\release\buzz-desktop.exe"

# Fallback: if the standalone exe isn't at the build path, use the NSIS install.
if (-not (Test-Path $buzzExe)) {
    $installed = Join-Path $env:LOCALAPPDATA "Buzz\Buzz.exe"
    if (Test-Path $installed) { $buzzExe = $installed }
}

# --- env --------------------------------------------------------------------
# Load .env (DB/Redis/S3/relay config the relay binary needs). `just dev` did
# this via dotenv-load; the hidden launcher must do it explicitly.
$envFile = Join-Path $repo ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $idx = $line.IndexOf("=")
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim()
            if ($k) { [Environment]::SetEnvironmentVariable($k, $v, "Process") }
        }
    }
}

$env:PATH = "C:\Users\HBC\.cargo\bin;C:\Program Files\Git\usr\bin;" + $env:PATH
$env:SHERPA_ONNX_ARCHIVE_DIR = Join-Path $repo "sherpa-cache"

# AI / agent LLM (DeepSeek). Same values the old start-buzz.cmd used.
$env:ANTHROPIC_BASE_URL  = "https://api.deepseek.com/anthropic"
$env:ANTHROPIC_AUTH_TOKEN = "sk-dc87df5cc71f43258256daa3593a91ac"
$env:ANTHROPIC_API_KEY   = "sk-dc87df5cc71f43258256daa3593a91ac"
$env:ANTHROPIC_MODEL     = "deepseek-v4-flash"

# --- LAN IP -----------------------------------------------------------------
$lanIp = (& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo "scripts\detect-lan-ip.ps1")).Trim()
if (-not $lanIp) { $lanIp = "127.0.0.1" }

$env:RELAY_URL      = "ws://${lanIp}:3000"
$env:BUZZ_RELAY_URL = "ws://${lanIp}:3000"

# IP changed since last run -> reset webview state so onboarding isn't stale.
$cache = Join-Path $repo ".lan-ip.cache"
$lastIp = if (Test-Path $cache) { (Get-Content $cache -Raw).Trim() } else { "" }
if ($lastIp -ne $lanIp) {
    $env:BUZZ_RESET_WEBVIEW_STATE = "1"
    Set-Content -Path $cache -Value $lanIp -NoNewline
}

# --- firewall (once, needs admin) -------------------------------------------
try {
    netsh advfirewall firewall add rule name="Buzz Relay 3000" dir=in action=allow protocol=TCP localport=3000 | Out-Null
} catch {}

# --- Docker + Postgres ------------------------------------------------------
$dockerOk = & docker info *> $null
if (-not $?) {
    Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe" | Out-Null
    Start-Sleep -Seconds 30
}
for ($i = 0; $i -lt 30; $i++) {
    & docker exec buzz-postgres pg_isready -U buzz -d buzz *> $null
    if ($?) { break }
    Start-Sleep -Seconds 2
}

# --- repoint community host to LAN IP --------------------------------------
& bash (Join-Path $repo "scripts\repoint-lan-community.sh") $lanIp *> $null

# --- relay ------------------------------------------------------------------
# Start only if port 3000 isn't already listening.
$listening = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if (-not $listening) {
    Start-Process -FilePath $relay -WorkingDirectory $repo -WindowStyle Hidden | Out-Null
    # wait for readiness
    for ($i = 0; $i -lt 60; $i++) {
        try { if (Invoke-WebRequest -Uri "http://127.0.0.1:8080/_readiness" -UseBasicParsing -TimeoutSec 1) { break } } catch {}
        Start-Sleep -Milliseconds 500
    }
}

# --- app --------------------------------------------------------------------
if (Test-Path $buzzExe) {
    Start-Process -FilePath $buzzExe | Out-Null
} else {
    Write-Output "Buzz.exe not found at: $buzzExe"
}

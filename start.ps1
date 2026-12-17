# =============================================================================
# StreamPanel — запуск всех сервисов одним действием (Windows / PowerShell).
#
# Что делает скрипт:
#  1. Проверяет/устанавливает Node.js 20+ и Docker Desktop (через winget).
#  2. Сам запускает Docker Desktop и ждёт готовности Docker.
#  3. Создаёт .env из .env.example и генерирует секреты (JWT/ENCRYPTION_KEY).
#  4. Поднимает PostgreSQL 16 + Redis 7 через docker compose.
#  5. Ставит/обновляет npm-зависимости (включая FFmpeg для рестрима).
#  6. Применяет миграции БД и создаёт тестовых пользователей.
#  7. Запускает api-gateway, stream-worker и frontend в фоне.
#  8. Ждёт готовности сервисов и открывает браузер.
#
# Запуск: двойной клик по start.bat (или .\start.ps1 в PowerShell).
# Требования: Windows 10/11, PowerShell 5+.
# =============================================================================
$ErrorActionPreference = "Stop"
try { chcp 65001 > $null } catch { }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$LogDir = Join-Path $env:TEMP "stream-panel"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$DatabaseUrl = "postgresql://streamer:streamer@localhost:5432/stream_panel?schema=public"
$FrontendUrl = "http://localhost:5173"

function Info($m) { Write-Host "[stream-panel] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "[stream-panel] $m" -ForegroundColor Yellow }
function Fail($m) { Write-Host "[stream-panel] $m" -ForegroundColor Red }
function Have($cmd) { return $null -ne (Get-Command $cmd -ErrorAction SilentlyContinue) }

function Refresh-Path {
    try {
        $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
        $user = [Environment]::GetEnvironmentVariable("Path", "User")
        $env:Path = ($machine + ";" + $user)
    } catch { }
    foreach ($extra in @(
        (Join-Path $env:ProgramFiles "nodejs"),
        (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin")
    )) {
        if ($extra -and (Test-Path $extra) -and ($env:Path -notlike "*$extra*")) {
            $env:Path = $extra + ";" + $env:Path
        }
    }
}

function New-RandomBase64([int]$byteCount) {
    $bytes = New-Object byte[] $byteCount
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return [Convert]::ToBase64String($bytes)
}

function Get-EnvValue([string]$Path, [string]$Key) {
    if (-not (Test-Path $Path)) { return "" }
    foreach ($line in [System.IO.File]::ReadAllLines($Path)) {
        if ($line -match ("^" + [regex]::Escape($Key) + "=(.*)$")) {
            return $Matches[1].Trim()
        }
    }
    return ""
}

function Set-EnvValue([string]$Path, [string]$Key, [string]$Value) {
    $lines = @()
    if (Test-Path $Path) { $lines = @([System.IO.File]::ReadAllLines($Path)) }
    $found = $false
    for ($i = 0; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match ("^" + [regex]::Escape($Key) + "=")) {
            $lines[$i] = "$Key=$Value"
            $found = $true
        }
    }
    if (-not $found) { $lines += "$Key=$Value" }
    [System.IO.File]::WriteAllLines($Path, $lines, (New-Object System.Text.UTF8Encoding($false)))
}

function Ensure-EnvSecret([string]$Key, [int]$Bytes) {
    $cur = Get-EnvValue ".env" $Key
    $ok = $false
    if (-not [string]::IsNullOrWhiteSpace($cur)) {
        if ($Key -eq "ENCRYPTION_KEY") {
            try {
                $raw = [Convert]::FromBase64String($cur)
                if ($raw.Length -eq 32) { $ok = $true }
            } catch { $ok = $false }
        } elseif ($cur.Length -ge 16 -and $cur -notmatch '^(change-me|CHANGE_ME|__SECRET|your-|replace)') {
            $ok = $true
        }
    }
    if (-not $ok) {
        Set-EnvValue ".env" $Key (New-RandomBase64 $Bytes)
        Info "  сгенерирован секрет $Key"
    }
}

function Test-DockerRunning {
    try {
        $outFile = Join-Path $LogDir "docker-check.out"
        $errFile = Join-Path $LogDir "docker-check.err"
        $proc = Start-Process -FilePath "docker" -ArgumentList "info" -NoNewWindow -PassThru `
            -RedirectStandardOutput $outFile -RedirectStandardError $errFile
        if ($proc.WaitForExit(6000)) { return ($proc.ExitCode -eq 0) }
        try { $proc.Kill() } catch { }
        return $false
    } catch {
        return $false
    }
}

function Stop-PortListener([int]$Port) {
    try {
        Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty OwningProcess -Unique |
            ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    } catch { }
}

# =============================================================================
# 1. Проверка / установка Node.js и Docker
# =============================================================================
Info "Проверка зависимостей (Node.js, npm, Docker)..."

if (-not (Have "node")) {
    Warn "Node.js не найден — устанавливаю Node.js LTS через winget (может занять 1-3 минуты, не закрывайте окно)..."
    if (-not (Have "winget")) {
        Fail "winget не найден. Установите Node.js вручную: https://nodejs.org (версия LTS 20+) и запустите start.bat снова."
        exit 1
    }
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
    Refresh-Path
    if (-not (Have "node")) {
        Warn "Node.js установлен, но не виден в текущем окне. ЗАКРОЙТЕ это окно и запустите start.bat ещё раз."
        exit 0
    }
}
try { Info "  Node.js: $(& node --version 2>$null)" } catch { }

$nodeVer = "0.0.0"
try { $nodeVer = (& node -p "process.versions.node" 2>$null).Trim() } catch { }
$nodeMajor = 0
try { $nodeMajor = [int]($nodeVer.Split('.')[0]) } catch { $nodeMajor = 0 }
if ($nodeMajor -lt 20) {
    Warn "Установлен Node.js $nodeVer, требуется 20+. Обновляю через winget..."
    if (Have "winget") {
        winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
        Refresh-Path
        try { $nodeVer = (& node -p "process.versions.node" 2>$null).Trim(); $nodeMajor = [int]($nodeVer.Split('.')[0]) } catch { }
    }
    if ($nodeMajor -lt 20) {
        Fail "Нужен Node.js 20+. Установите LTS с https://nodejs.org, перезапустите терминал и запустите start.bat снова."
        exit 1
    }
}

if (-not (Have "npm")) {
    Fail "npm не найден (переустановите Node.js LTS с https://nodejs.org)."
    exit 1
}
Info "  npm: OK"

Info "  Проверяю Docker..."
if (-not (Have "docker")) {
    Warn "Docker Desktop не найден — устанавливаю через winget (может занять несколько минут, не закрывайте окно)..."
    if (-not (Have "winget")) {
        Fail "winget не найден. Установите Docker Desktop вручную: https://www.docker.com/products/docker-desktop/ и запустите start.bat снова."
        exit 1
    }
    winget install -e --id Docker.DockerDesktop --accept-source-agreements --accept-package-agreements
    Refresh-Path
    if (-not (Have "docker")) {
        Warn "Docker Desktop установлен. Если он ещё не запущен — откройте его один раз вручную (или перезагрузите Windows) и запустите start.bat снова."
        exit 0
    }
}

Info "  Проверяю, запущен ли Docker..."
if (-not (Test-DockerRunning)) {
    $dockerCandidates = @()
    if ($env:ProgramFiles) { $dockerCandidates += (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe") }
    if (${env:ProgramFiles(x86)}) { $dockerCandidates += (Join-Path ${env:ProgramFiles(x86)} "Docker\Docker\Docker Desktop.exe") }
    if ($env:LOCALAPPDATA) { $dockerCandidates += (Join-Path $env:LOCALAPPDATA "Docker\Docker Desktop.exe") }
    $dockerExe = $dockerCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

    if ($dockerExe) {
        Info "Docker Desktop не запущен — запускаю и жду готовности (до 2-3 минут)..."
        Start-Process -FilePath $dockerExe | Out-Null
    } else {
        Warn "Docker не отвечает — пробую дождаться, пока Docker Desktop запустится..."
    }

    $waited = 0
    Write-Host -NoNewline "[stream-panel] Ожидаю Docker"
    while (-not (Test-DockerRunning) -and $waited -lt 180) {
        Start-Sleep -Seconds 3
        $waited += 3
        Write-Host -NoNewline "."
    }
    Write-Host ""
    if (-not (Test-DockerRunning)) {
        Fail "Docker Desktop не запустился. Откройте Docker Desktop вручную, дождитесь статуса 'Engine running' и повторите start.bat."
        exit 1
    }
    Info "Docker готов."
}

Info "OK: Node.js $nodeVer и Docker на месте."
Write-Host ""

# =============================================================================
# 2. .env (создаём и генерируем безопасные секреты)
# =============================================================================
if (-not (Test-Path ".env")) {
    Info "Создаю .env из .env.example и генерирую секреты..."
    Copy-Item ".env.example" ".env"
    Set-EnvValue ".env" "APP_URL" $FrontendUrl
    Set-EnvValue ".env" "CORS_ORIGIN" $FrontendUrl
}

Ensure-EnvSecret "JWT_ACCESS_SECRET" 48
Ensure-EnvSecret "JWT_REFRESH_SECRET" 48
Ensure-EnvSecret "ENCRYPTION_KEY" 32
Ensure-EnvSecret "OBS_TOKEN_SECRET" 32

# Если в старом .env остались адреса 8080 (старый шаблон) — приводим к локальному frontend
if ((Get-EnvValue ".env" "APP_URL") -eq "http://localhost:8080") { Set-EnvValue ".env" "APP_URL" $FrontendUrl }
if ((Get-EnvValue ".env" "CORS_ORIGIN") -eq "http://localhost:8080") { Set-EnvValue ".env" "CORS_ORIGIN" $FrontendUrl }

# =============================================================================
# 3. Запуск PostgreSQL + Redis через docker compose
# =============================================================================
Info "Запуск PostgreSQL и Redis (docker compose)..."
& docker compose -f docker-compose.dev.yml up -d
if ($LASTEXITCODE -ne 0) {
    Fail "Не удалось запустить docker compose. Проверьте, что Docker Desktop запущен, и повторите start.bat."
    exit 1
}

Info "Ожидание готовности PostgreSQL..."
$pgReady = $false
for ($i = 0; $i -lt 30; $i++) {
    & docker compose -f docker-compose.dev.yml exec -T postgres pg_isready -U streamer -d stream_panel *> $null
    if ($LASTEXITCODE -eq 0) { $pgReady = $true; break }
    Start-Sleep -Seconds 2
}
if ($pgReady) { Info "PostgreSQL готов." } else { Warn "PostgreSQL ещё просыпается — продолжаю, миграции повторят подключение." }

# =============================================================================
# 4. npm-зависимости
# =============================================================================
function Install-NpmDeps([string]$Dir) {
    $nm = Join-Path $Dir "node_modules"
    $need = -not (Test-Path $nm)

    if (-not $need) {
        $lock = Join-Path $Dir "package-lock.json"
        $marker = Join-Path $nm ".package-lock.json"
        if ((Test-Path $lock) -and (Test-Path $marker)) {
            if ((Get-Item $lock).LastWriteTimeUtc -gt (Get-Item $marker).LastWriteTimeUtc) {
                $need = $true
            }
        }
        if ($Dir -eq "services/api-gateway") {
            foreach ($req in @("node-media-server", "ffmpeg-static", "ws")) {
                if (-not (Test-Path (Join-Path $nm $req))) { $need = $true }
            }
        }
        if ($Dir -eq "frontend") {
            if (-not (Test-Path (Join-Path $nm "mpegts.js"))) { $need = $true }
        }
    }

    if ($need) {
        Info "  npm install -> $Dir (может занять несколько минут)..."
        Push-Location $Dir
        & npm install --no-audit --no-fund
        $code = $LASTEXITCODE
        Pop-Location
        if ($code -ne 0) {
            Fail "Ошибка npm install в $Dir. Проверьте интернет-соединение и повторите start.bat."
            exit 1
        }
    } else {
        Info "  OK: $Dir"
    }
}

Info "Установка/проверка npm-зависимостей..."
foreach ($d in @("services/api-gateway", "services/stream-worker", "frontend")) {
    Install-NpmDeps $d
}

# FFmpeg для рестрима (ffmpeg-static): догружаем бинарник, если install-скрипт не сработал
$FfmpegExe = Join-Path $Root "services\api-gateway\node_modules\ffmpeg-static\ffmpeg.exe"
if (-not (Test-Path $FfmpegExe)) {
    $FfmpegInstall = Join-Path $Root "services\api-gateway\node_modules\ffmpeg-static\install.js"
    if (Test-Path $FfmpegInstall) {
        Info "  Догружаю FFmpeg для рестрима..."
        Push-Location (Join-Path $Root "services\api-gateway")
        & node $FfmpegInstall *> $null
        Pop-Location
    }
    if (-not (Test-Path $FfmpegExe)) {
        Warn "FFmpeg не скачался автоматически — рестрим будет недоступен. Позже выполните: cd services\api-gateway; node node_modules\ffmpeg-static\install.js"
    }
}

# =============================================================================
# 5. Миграции + seed
# =============================================================================
Info "Применяю миграции БД и наполняю тестовыми пользователями..."
$env:DATABASE_URL = $DatabaseUrl
Push-Location "services/api-gateway"
& npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) {
    Pop-Location
    Remove-Item Env:\DATABASE_URL -ErrorAction SilentlyContinue
    Fail "Ошибка миграций БД. Проверьте, что Docker Desktop запущен, и повторите start.bat."
    exit 1
}
& npx prisma generate *> $null
& npx prisma db seed
if ($LASTEXITCODE -ne 0) {
    Warn "Seed пропущен (возможно, тестовые пользователи уже созданы)."
}
Pop-Location
Remove-Item Env:\DATABASE_URL -ErrorAction SilentlyContinue

# =============================================================================
# 6. Остановка предыдущих копий сервисов (если запускали ранее)
# =============================================================================
Info "Останавливаю предыдущие запущенные копии сервисов (если есть)..."
foreach ($p in @(3000, 5173, 1935, 8001)) { Stop-PortListener $p }
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*stream-worker*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

# =============================================================================
# 7. Запуск сервисов (в фоне)
# =============================================================================
Info "Запуск api-gateway (порт 3000)..."
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npx tsx src/index.ts" `
    -WorkingDirectory (Join-Path $Root "services/api-gateway") `
    -RedirectStandardOutput (Join-Path $LogDir "api-gateway.log") `
    -RedirectStandardError (Join-Path $LogDir "api-gateway.err.log") `
    -WindowStyle Hidden

Info "Запуск stream-worker..."
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npx tsx src/index.ts" `
    -WorkingDirectory (Join-Path $Root "services/stream-worker") `
    -RedirectStandardOutput (Join-Path $LogDir "stream-worker.log") `
    -RedirectStandardError (Join-Path $LogDir "stream-worker.err.log") `
    -WindowStyle Hidden

Info "Запуск frontend (порт 5173)..."
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev" `
    -WorkingDirectory (Join-Path $Root "frontend") `
    -RedirectStandardOutput (Join-Path $LogDir "frontend.log") `
    -RedirectStandardError (Join-Path $LogDir "frontend.err.log") `
    -WindowStyle Hidden

# =============================================================================
# 8. Проверка готовности и открытие браузера
# =============================================================================
Info "Ожидание запуска сервисов (до 60 секунд)..."
$gw = 0; $fe = 0
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
    try { $gw = (Invoke-WebRequest -Uri "http://127.0.0.1:3000/health" -UseBasicParsing -TimeoutSec 3).StatusCode } catch { $gw = 0 }
    try { $fe = (Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 3).StatusCode } catch { $fe = 0 }
    if ($gw -eq 200 -and $fe -eq 200) { break }
    Start-Sleep -Seconds 2
}

Write-Host ""
if ($gw -eq 200) { Info "OK api-gateway  -> http://127.0.0.1:3000 (health OK)" }
else { Warn "!!! api-gateway не ответил (HTTP $gw) -> лог: $LogDir\api-gateway.log" }
if ($fe -eq 200) { Info "OK frontend     -> $FrontendUrl" }
else { Warn "!!! frontend не ответил (HTTP $fe) -> лог: $LogDir\frontend.log" }
Write-Host ""

if ($gw -eq 200 -and $fe -eq 200) {
    Info "Готово! Открываю дашборд в браузере..."
    try { Start-Process $FrontendUrl | Out-Null } catch { }
} else {
    Warn "Один из сервисов не запустился. Последние строки логов:"
    foreach ($logFile in @("api-gateway.err.log", "api-gateway.log", "frontend.err.log", "frontend.log")) {
        $p = Join-Path $LogDir $logFile
        if ((Test-Path $p) -and ((Get-Item $p).Length -gt 0)) {
            Warn "--- $logFile ---"
            Get-Content $p -Tail 12 | ForEach-Object { Write-Host $_ -ForegroundColor DarkGray }
        }
    }
}

Info "Вход:  Streamer / Streamer (стример)   ·   Admin / Admin (админ)"
Info "OBS-рестрим: сервер rtmp://127.0.0.1:1935/live, ключ — в Настройки → Прямая трансляция"
Info "OBS WebSocket (метрики и уведомления): OBS → Сервис → Настройки сервера WebSocket → Включить сервер"
Info "Логи:  $LogDir"
Info "Остановить всё:  stop.bat (или .\stop.ps1)"

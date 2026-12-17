# =============================================================================
# StreamPanel — остановка всех сервисов (Windows / PowerShell).
# Запуск: двойной клик по stop.bat (или .\stop.ps1).
# =============================================================================
$ErrorActionPreference = "SilentlyContinue"
try { chcp 65001 > $null } catch { }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Info($m) { Write-Host "[stream-panel] $m" -ForegroundColor Green }

function Stop-PortListener([int]$Port) {
    try {
        Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty OwningProcess -Unique |
            ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    } catch { }
}

Info "Останавливаю api-gateway (порт 3000) и RTMP/предпросмотр (1935/8001)..."
foreach ($p in @(3000, 1935, 8001)) { Stop-PortListener $p }

Info "Останавливаю frontend (порт 5173)..."
Stop-PortListener 5173

Info "Останавливаю stream-worker..."
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*stream-worker*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Start-Sleep -Seconds 1
Info "Готово. Контейнеры PostgreSQL/Redis (Docker) остаются запущенными — это нормально."
Info "Чтобы запустить снова: start.bat (или .\start.ps1)."

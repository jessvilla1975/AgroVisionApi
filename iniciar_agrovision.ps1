$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

Write-Host "Iniciando PostgreSQL (Docker Compose)..." -ForegroundColor Cyan
docker compose -f docker-compose.local.yml up -d postgres

Write-Host "Iniciando backend en nueva ventana..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$projectRoot\server'; node index.js"
)

Write-Host "Iniciando frontend en nueva ventana..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$projectRoot\client'; npm run dev"
)

Start-Sleep -Seconds 4

$ip = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object {
    $_.IPAddress -ne "127.0.0.1" -and
    $_.IPAddress -notlike "169.254*" -and
    $_.InterfaceAlias -notmatch "vEthernet|WSL|Docker|Loopback"
  } |
  Select-Object -First 1 -ExpandProperty IPAddress

if (-not $ip) {
  $ip = "localhost"
}

$url = "http://$ip:3000"
Write-Host "Abriendo navegador en: $url" -ForegroundColor Green
Start-Process $url

Write-Host ""
Write-Host "AgroVision iniciada." -ForegroundColor Green
Write-Host "Login: admin / admin"

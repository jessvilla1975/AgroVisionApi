Set-Location -Path $PSScriptRoot

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  AgroVision - Inicio Local" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

if (!(Test-Path ".venv-train\Scripts\python.exe")) {
    Write-Host "[ERROR] No existe .venv-train." -ForegroundColor Red
    Write-Host "Crea el entorno antes de iniciar."
    exit 1
}

if (!(Test-Path "frontend\node_modules")) {
    Write-Host "[INFO] Instalando dependencias del frontend..." -ForegroundColor Yellow
    Push-Location frontend
    npm install
    Pop-Location
}

Write-Host "[INFO] Iniciando backend en http://localhost:8000" -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot'; .\.venv-train\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload"

Write-Host "[INFO] Iniciando frontend en http://localhost:3000" -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\frontend'; npm run dev"

Write-Host "[OK] App iniciada. Abre http://localhost:3000" -ForegroundColor Cyan

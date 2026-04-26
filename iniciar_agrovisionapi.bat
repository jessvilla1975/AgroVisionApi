@echo off
setlocal

cd /d "%~dp0"

echo ==========================================
echo   AgroVision - Inicio Local
echo ==========================================

if not exist ".venv-train\Scripts\python.exe" (
  echo [ERROR] No existe .venv-train. Ejecuta primero la configuracion del entorno.
  pause
  exit /b 1
)

if not exist "frontend\node_modules" (
  echo [INFO] Instalando dependencias del frontend...
  cd frontend
  call npm install
  cd ..
)

echo [INFO] Iniciando backend en http://localhost:8000
start "AgroVision Backend" cmd /k "cd /d %cd% && .venv-train\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload"

echo [INFO] Iniciando frontend en http://localhost:3000
start "AgroVision Frontend" cmd /k "cd /d %cd%\frontend && npm run dev"

echo [OK] App iniciada. Cierra esta ventana si deseas.
pause

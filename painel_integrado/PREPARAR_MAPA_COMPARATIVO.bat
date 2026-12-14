@echo off
cd /d "%~dp0aba3_next"
where npm >nul 2>&1
if errorlevel 1 (
  echo Instale Node.js LTS em https://nodejs.org/ e tente novamente.
  pause
  exit /b 1
)
set NEXT_PUBLIC_BASE_PATH=/comparativo
call npm ci
if errorlevel 1 goto erro
call npm run build
if errorlevel 1 goto erro
echo Mapa comparativo preparado. Abra o painel e acesse Mapa comparativo.
pause
exit /b 0
:erro
echo Falha na compilacao. O mapa principal em Dash continua disponivel.
pause
exit /b 1

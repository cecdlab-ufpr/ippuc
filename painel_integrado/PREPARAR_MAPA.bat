@echo off
cd /d "%~dp0aba3_next"
where npm >nul 2>&1
if errorlevel 1 (
  echo Instale Node.js LTS em https://nodejs.org/ e tente novamente.
  pause
  exit /b 1
)
set NEXT_PUBLIC_BASE_PATH=/mapa
call npm ci
if errorlevel 1 goto erro
call npm run build
if errorlevel 1 goto erro
echo Mapa interativo compilado em aba3_next\out. Abra o painel e acesse Mapa interativo.
pause
exit /b 0
:erro
echo Falha na compilacao. A versao ja compilada em aba3_next\out continua valendo.
pause
exit /b 1

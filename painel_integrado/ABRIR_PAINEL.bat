@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set PYTHONUTF8=1
set "ENV=.venv_painel"
if not exist "%ENV%\Scripts\python.exe" (
  where py >nul 2>&1
  if errorlevel 1 (
    python -m venv "%ENV%"
  ) else (
    py -3.12 -m venv "%ENV%"
    if errorlevel 1 py -3 -m venv "%ENV%"
  )
  if not exist "%ENV%\Scripts\python.exe" goto python_error
)
if not exist "%ENV%\instalado.ok" (
  echo Instalando as bibliotecas do painel. Necessario internet na primeira abertura.
  "%ENV%\Scripts\python.exe" -m pip install --upgrade pip
  if errorlevel 1 goto erro
  "%ENV%\Scripts\python.exe" -m pip install -r requirements_portal.txt
  if errorlevel 1 goto erro
  type nul > "%ENV%\instalado.ok"
)
echo Abrindo Curitiba de Volta ao Centro. Mantenha esta janela aberta.
"%ENV%\Scripts\python.exe" portal.py
if errorlevel 1 goto erro
exit /b 0
:python_error
echo Instale Python 3.12 de https://www.python.org/downloads/ e marque Add python.exe to PATH.
pause
exit /b 1
:erro
echo Falha ao instalar ou iniciar o painel. Envie a mensagem de erro acima ao responsavel tecnico.
pause
exit /b 1

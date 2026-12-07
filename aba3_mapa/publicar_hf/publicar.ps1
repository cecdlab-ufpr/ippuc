# Monta a pasta do Space e envia ao Hugging Face.
# Uso:  .\publicar.ps1 -Space usuario/nome-do-space
param([Parameter(Mandatory)][string]$Space)
$ErrorActionPreference = "Stop"

$aba = Split-Path $PSScriptRoot -Parent
$pasta = Join-Path $env:TEMP "space_ippuc"
if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
New-Item -ItemType Directory $pasta | Out-Null

Copy-Item "$aba\app.py", "$aba\documentacao.py" $pasta
Copy-Item "$aba\assets", "$aba\dados" $pasta -Recurse
Copy-Item "$PSScriptRoot\Dockerfile", "$PSScriptRoot\wsgi.py", "$PSScriptRoot\requirements.txt", "$PSScriptRoot\README.md" $pasta

hf upload $Space $pasta . --repo-type space --commit-message "Atualiza painel"

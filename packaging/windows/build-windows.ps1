$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $Root

python -m pip install --upgrade pip
pip install -r requirements.txt pyinstaller
pyinstaller --noconfirm --clean packaging/windows/uwu-engine.spec

Write-Host "Windows build complete: $Root\dist\UwU-Engine.exe"


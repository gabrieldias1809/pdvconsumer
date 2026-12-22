@echo off
cd /d "%~dp0"
if not exist "dist-electron\main.cjs" (
  echo Compilando BalcaoFacil PDV pela primeira vez...
  call npm.cmd run build
)
start "" "node_modules\electron\dist\electron.exe" .

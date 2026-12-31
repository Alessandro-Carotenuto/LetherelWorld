@echo off
setlocal
cd /d "%~dp0"

powershell -NoProfile -Command "try{$a=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1;if($a.service -eq 'letherel-world' -and $a.protocol -eq 1){exit 0};exit 2}catch{$client=New-Object Net.Sockets.TcpClient;try{$client.Connect('127.0.0.1',8765);exit 2}catch{exit 1}finally{$client.Dispose()}}" >nul 2>nul
if %errorlevel%==0 goto open_site
if %errorlevel%==2 (
  echo Un vecchio server LetherelWorld occupa la porta 8765. Chiudilo e riprova.
  pause
  exit /b 1
)

where python >nul 2>nul
if not errorlevel 1 (
  start "" /min python local-admin\music-dashboard\server.py
) else (
  where py >nul 2>nul
  if errorlevel 1 (
    echo Python non trovato. Installa Python 3 per aprire il sito in locale.
    pause
    exit /b 1
  )
  start "" /min py -3 local-admin\music-dashboard\server.py
)

powershell -NoProfile -Command "for($i=0;$i -lt 20;$i++){try{$a=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1;if($a.service -eq 'letherel-world' -and $a.protocol -eq 1){exit 0}}catch{};Start-Sleep -Milliseconds 250};exit 1" >nul 2>nul
if errorlevel 1 (
  echo Il server LetherelWorld non ha risposto su http://127.0.0.1:8765/.
  echo Chiudi eventuali vecchi server sulla porta 8765 e riprova.
  pause
  exit /b 1
)

:open_site
start "" "http://127.0.0.1:8765/#rovere"

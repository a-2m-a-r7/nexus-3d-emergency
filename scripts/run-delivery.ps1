param([switch]$NoAI,[switch]$NoBrowser,[int]$WebPort=5173,[int]$ApiPort=8080)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$nodeCommand=Get-Command node -ErrorAction SilentlyContinue
if(!$nodeCommand){throw 'Install Node.js 22.9 or newer, then run Start-NEXUS.cmd again.'}
$nodeVersion=& $nodeCommand.Source -p 'process.versions.node'
$versionParts=$nodeVersion.Split('.')
if([int]$versionParts[0] -lt 22 -or ([int]$versionParts[0] -eq 22 -and [int]$versionParts[1] -lt 9)){throw 'Node.js 22.9 or newer is required.'}
$backendPath=Join-Path $projectRoot 'runtime\nexus_server.exe'
if(!(Test-Path -LiteralPath $backendPath)){$backendPath=Join-Path $projectRoot 'backend\build\Release\nexus_server.exe'}
if(!(Test-Path -LiteralPath $backendPath)){throw 'Build the C++ project first using scripts\build.ps1.'}
if(!(Test-Path -LiteralPath (Join-Path $projectRoot 'frontend\dist\index.html'))){throw 'Build the frontend first using npm --prefix frontend run build.'}
function Test-LocalPort([int]$Port){$client=New-Object Net.Sockets.TcpClient;try{return $client.ConnectAsync('127.0.0.1',$Port).Wait(300)}catch{return $false}finally{$client.Dispose()}}
foreach($portNumber in @($WebPort,$ApiPort)){if(Test-LocalPort $portNumber){throw "Port $portNumber is occupied. Close the previous NEXUS instance or select other ports."}}
$logDir=Join-Path $projectRoot 'runtime\logs'
$dataDir=Join-Path $projectRoot 'runtime\data'
New-Item -ItemType Directory -Path $logDir,$dataDir -Force | Out-Null
$databasePath=Join-Path $dataDir 'nexus.db'
$processes=@()
$oldWebPort=$env:NEXUS_WEB_PORT;$oldApiPort=$env:NEXUS_API_PORT
try{
 $processes+=Start-Process -FilePath $backendPath -ArgumentList @("$ApiPort","`"$databasePath`"") -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log')
 if(!$NoAI -and !(Test-LocalPort 8081)){$processes+=Start-Process -FilePath $nodeCommand.Source -ArgumentList @('ai/server.mjs') -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'ai.log') -RedirectStandardError (Join-Path $logDir 'ai-error.log')}
 $env:NEXUS_WEB_PORT="$WebPort";$env:NEXUS_API_PORT="$ApiPort"
 $processes+=Start-Process -FilePath $nodeCommand.Source -ArgumentList @('scripts/serve.mjs') -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'web.log') -RedirectStandardError (Join-Path $logDir 'web-error.log')
 $ready=$false
 for($attempt=0;$attempt -lt 30;$attempt++){
  if($processes|Where-Object {$_.HasExited}){throw 'A NEXUS service stopped. Inspect runtime\logs for details.'}
  try{$health=Invoke-RestMethod "http://127.0.0.1:$WebPort/api/health" -TimeoutSec 1;if($health.ok){$ready=$true;break}}catch{}
  Start-Sleep -Milliseconds 300
 }
 if(!$ready){throw 'Services did not become ready. Inspect runtime\logs.'}
 Write-Host "NEXUS 3.0 is ready at http://127.0.0.1:$WebPort"
 Write-Host 'Keep this window open. Press Ctrl+C to stop. Data: runtime\data; logs: runtime\logs.'
 if(!$NoBrowser){Start-Process "http://127.0.0.1:$WebPort"}
 while($true){Start-Sleep -Seconds 1;if($processes|Where-Object {$_.HasExited}){throw 'A service exited. Inspect runtime\logs.'}}
}finally{
 $env:NEXUS_WEB_PORT=$oldWebPort;$env:NEXUS_API_PORT=$oldApiPort
 foreach($ownedProcess in $processes){if(!$ownedProcess.HasExited){Stop-Process -Id $ownedProcess.Id -ErrorAction SilentlyContinue}}
}

param([switch]$NoAI)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backend = Join-Path $root 'backend\build\Release\nexus_server.exe'
if (!(Test-Path -LiteralPath $backend)) { throw 'Run .\scripts\build.ps1 first.' }
$processes = @()
try {
    $processes += Start-Process -FilePath $backend -WorkingDirectory $root -PassThru -WindowStyle Hidden
    if (!$NoAI) {
        $processes += Start-Process -FilePath (Get-Command node).Source -ArgumentList @('ai/server.mjs') -WorkingDirectory $root -PassThru -WindowStyle Hidden
    }
    Write-Host 'NEXUS Mini: http://127.0.0.1:5173. Press Ctrl+C to stop.'
    Push-Location frontend
    try { & npm.cmd run dev -- --port 5173 --strictPort } finally { Pop-Location }
} finally {
    foreach ($process in $processes) { if (!$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue } }
}

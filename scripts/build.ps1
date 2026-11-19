$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$cmakeCommand = Get-Command cmake -ErrorAction SilentlyContinue
if ($cmakeCommand) { $cmake = $cmakeCommand.Source } else {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (!(Test-Path -LiteralPath $vswhere)) { throw 'Install CMake 3.20+ and a C++17 compiler.' }
    $vs = & $vswhere -latest -products '*' -property installationPath
    $cmake = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
    if (!(Test-Path -LiteralPath $cmake)) { throw 'Install the Visual Studio C++ CMake tools component.' }
}
& $cmake -S backend -B backend/build
if ($LASTEXITCODE) { throw 'CMake configuration failed.' }
& $cmake --build backend/build --config Release --parallel 4
if ($LASTEXITCODE) { throw 'C++ build failed.' }
& (Join-Path (Split-Path $cmake) 'ctest.exe') --test-dir backend/build -C Release --output-on-failure
if ($LASTEXITCODE) { throw 'Core tests failed.' }
Push-Location frontend
try {
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Dependency installation failed.' }
    & npm.cmd run build
    if ($LASTEXITCODE) { throw 'Frontend build failed.' }
} finally { Pop-Location }

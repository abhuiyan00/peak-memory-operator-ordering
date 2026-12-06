# Build peakmem.exe (release) or peakmem_dbg.exe (-Debug). One translation unit, no dependencies.
param([switch]$Debug, [string]$Out = "")
$ErrorActionPreference = "Stop"
$gxx = (Get-Command g++ -ErrorAction SilentlyContinue).Source
if (-not $gxx) {
    # winget puts WinLibs here; a shell opened before the install does not have it on PATH yet
    $gxx = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Filter "g++.exe" -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $gxx) { throw "g++ not found. Install: winget install -e --id BrechtSanders.WinLibs.POSIX.UCRT" }
$env:PATH = (Split-Path $gxx) + ";" + $env:PATH
$warn = "-Wall", "-Wextra", "-Wshadow", "-Wconversion", "-pedantic"
# -static: do not pick up libstdc++/libgomp DLLs from another MinGW on PATH (Git ships one)
if ($Debug) {
    if (-not $Out) { $Out = "peakmem_dbg.exe" }
    & $gxx -std=c++20 -Og -g -fopenmp -static -D_GLIBCXX_DEBUG -D_GLIBCXX_DEBUG_PEDANTIC @warn -o $Out "$PSScriptRoot\src\main.cpp"
} else {
    if (-not $Out) { $Out = "peakmem.exe" }
    & $gxx -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS @warn -o $Out "$PSScriptRoot\src\main.cpp"
}
if ($LASTEXITCODE -ne 0) { throw "build failed" }
"built $Out with $gxx"

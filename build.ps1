$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if ($IsWindows -or $env:OS -eq 'Windows_NT') {
        $env:CC_wasm32_unknown_emscripten = (Get-Command emcc.exe).Source
        $env:CXX_wasm32_unknown_emscripten = (Get-Command em++.exe).Source
        $env:AR_wasm32_unknown_emscripten = (Get-Command emar.exe).Source
    }
    $env:CFLAGS_wasm32_unknown_emscripten = '-fwasm-exceptions'
    $env:CXXFLAGS_wasm32_unknown_emscripten = '-fwasm-exceptions'
    cargo build --locked --release --target wasm32-unknown-emscripten
    if ($LASTEXITCODE) { throw "WASM build failed" }
    # Desktop build: writes the page's text for search engines (package.cjs runs it).
    cargo build --locked --release
    if ($LASTEXITCODE) { throw "Desktop build failed" }
    node package.cjs
    if ($LASTEXITCODE) { throw "Packaging failed" }
} finally {
    Pop-Location
}

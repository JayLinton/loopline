param([switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$previous = $env:TAURI_CONFIG
try {
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) {throw 'Frontend build failed'}
  $config = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
  $config.app.windows[0] | Add-Member -MemberType NoteProperty -Name additionalBrowserArgs -Value '--remote-debugging-port=19237'
  $env:TAURI_CONFIG = @{identifier='com.loopline.desktop.smoke';app=@{windows=$config.app.windows}} | ConvertTo-Json -Depth 6 -Compress
  cargo build --manifest-path src-tauri/Cargo.toml --release --features custom-protocol
  if ($LASTEXITCODE -ne 0) {throw 'Native test build failed'}
  Copy-Item src-tauri/target/release/loopline.exe tests/smoke.exe
  if ($BuildOnly) {return}
  python -X utf8 -u tests/smoke.py
  if ($LASTEXITCODE -ne 0) {throw 'Smoke test failed'}
} finally {
  $env:TAURI_CONFIG = $previous
  Pop-Location
}
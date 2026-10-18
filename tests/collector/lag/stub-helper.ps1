param([string]$Root = "")
# Isolated stub for the protected-config helper. Pure ASCII on purpose.
# Behaviour flags inside -Root:
#   stub-hang.txt : seconds to sleep before answering (simulates a slow/hung helper)
#   stub-fail.flag: answer with a stable failure and a non-zero exit code
# Every call appends start/end lines with its own PID so a test can count helper
# starts and measure real concurrency.
$ErrorActionPreference = "Stop"
$log = Join-Path $Root "stub-starts.log"
$pid2 = $PID
Add-Content -LiteralPath $log -Value ("start " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
$raw = [Console]::In.ReadToEnd()
$request = $raw | ConvertFrom-Json
$hangFile = Join-Path $Root "stub-hang.txt"
if (Test-Path -LiteralPath $hangFile) {
  $seconds = [int](Get-Content -LiteralPath $hangFile -Raw).Trim()
  if ($seconds -gt 0) { Start-Sleep -Seconds $seconds }
}
if (Test-Path -LiteralPath (Join-Path $Root "stub-fail.flag")) {
  Write-Output (@{ ok = $false; error = "STUB_FAILED" } | ConvertTo-Json -Compress)
  Add-Content -LiteralPath $log -Value ("end " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
  exit 1
}
if (Test-Path -LiteralPath (Join-Path $Root "stub-garbage.flag")) {
  # Garbage mode: exit successfully but emit something that is not a valid result.
  Write-Output "this is not json"
  Add-Content -LiteralPath $log -Value ("end " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
  exit 0
}
if ($request.mode -eq "unprotect") {
  $bytes = [System.IO.File]::ReadAllBytes($request.path)
  Write-Output (@{ ok = $true; data = [Convert]::ToBase64String($bytes) } | ConvertTo-Json -Compress)
  Add-Content -LiteralPath $log -Value ("end " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
  exit 0
}
if ($request.mode -eq "protect") {
  $bytes = [Convert]::FromBase64String($request.data)
  [System.IO.File]::WriteAllBytes($request.path, $bytes)
  Write-Output (@{ ok = $true; data = "" } | ConvertTo-Json -Compress)
  Add-Content -LiteralPath $log -Value ("end " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
  exit 0
}
Write-Output (@{ ok = $true; data = "" } | ConvertTo-Json -Compress)
Add-Content -LiteralPath $log -Value ("end " + $pid2 + " " + (Get-Date).ToUniversalTime().ToString("o")) -Encoding ascii
exit 0

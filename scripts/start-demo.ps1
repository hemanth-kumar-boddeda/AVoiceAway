# Starts ONE demo server for the competition. Never touches another port. Secrets are read from .env by the app itself and never printed.
# Usage (repo root):
#   .\scripts\start-demo.ps1 -Port 3500 -Dist .next-r5c                 # SAFE: all phone settings blanked, nothing can ring
#   .\scripts\start-demo.ps1 -Port 3500 -Dist .next-r5c -Telephony -Supervised   # LIVE: real call to the ONE authorized number in .env, 5 s demo escalation
# -Supervised sets DEMO_CALL_AFTER_MS=5000 and DEMO_TICK_MS=2000 for THIS process only. The product default (call after 2 min, everyone at
# 5 min, "unreached" at 10 min) is untouched in code and applies whenever -Supervised is not given.
# -Gate puts the app behind a secret link (?k=...) for the tunnel; Twilio's four callbacks stay reachable (they verify themselves).
param([int]$Port = 3500, [string]$Dist = ".next", [switch]$Telephony, [switch]$Supervised, [switch]$Gate, [string]$LinksFile = "$env:USERPROFILE\avoiceaway-demo-links.txt")
$ErrorActionPreference = "Stop"
if ($Port -eq 3400) { throw "Port 3400 is the verified candidate: restart it only with the founder's approval (scripts\restart-acceptance.ps1)." }
if (-not (Test-Path "$Dist\BUILD_ID")) { throw "$Dist has no build. Run: `$env:NEXT_DIST_DIR='$Dist'; npm run build" }
$env:NEXT_DIST_DIR = $Dist; $env:PORT = "$Port"
$phone = "TWILIO_ACCOUNT_SID","TWILIO_AUTH_TOKEN","TWILIO_FROM_NUMBER","TELEPHONY_AUTHORIZED_NUMBERS","TELEPHONY_ALLOW_SYNTHETIC","PUBLIC_BASE_URL","TWILIO_TWIML_MODE"
$blank = ""
if (-not $Telephony) { $blank = ($phone + "PRESENTER_TOKEN") -join ","; Write-Host "SAFE mode: Twilio, authorized numbers and callback URL are blanked for this process. Nothing can ring." }
else {
  $envText = Get-Content .env -Raw
  foreach ($k in "TWILIO_ACCOUNT_SID","TWILIO_AUTH_TOKEN","TWILIO_FROM_NUMBER","TELEPHONY_AUTHORIZED_NUMBERS","PUBLIC_BASE_URL","PRESENTER_TOKEN","CRON_SECRET") { if ($envText -notmatch "(?m)^$k=.+") { throw "$k is empty in .env; not starting in LIVE mode." } }
  $env:TELEPHONY_ALLOW_SYNTHETIC = "1"; $env:TWILIO_TWIML_MODE = "url"
  $base = (Select-String -Path .env -Pattern '^PUBLIC_BASE_URL=(.+)$').Matches.Groups[1].Value.Trim('"')
  $code = try { (Invoke-WebRequest "$base/api/health" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop).StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
  if ($code -ne 200 -and $code -ne 401) { throw "PUBLIC_BASE_URL answers ${code}: the tunnel is not up, so press-1 and receipts cannot work. Start it first: ngrok http --url=<your reserved domain> $Port" }
  Write-Host "LIVE mode: a synthetic household started by the presenter may ring the ONE number in TELEPHONY_AUTHORIZED_NUMBERS."
}
if ($Supervised) { $env:DEMO_CALL_AFTER_MS = "5000"; $env:DEMO_TICK_MS = "2000"; Write-Host "SUPERVISED timing: first call after 5 s (demo only)." } else { Remove-Item Env:DEMO_CALL_AFTER_MS, Env:DEMO_TICK_MS -ErrorAction SilentlyContinue }
if ($Gate) { $bytes = New-Object byte[] 32; $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose(); $key = -join ($bytes | ForEach-Object { $_.ToString('x2') }); $env:ACCESS_GATE_TOKEN = $key; Set-Content $LinksFile "Open ONCE per browser: http://localhost:$Port/?k=$key" ; Write-Host "Gate on. Link written to $LinksFile (outside the repo)." }
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
$args2 = @("scripts/serve.mjs","$Port",$Dist); if ($blank) { $args2 += @("--blank",$blank) }
node @args2
Start-Sleep 8
try { (Invoke-RestMethod "http://localhost:$Port/api/health") | ConvertTo-Json -Depth 4 } catch { "health answered $($_.Exception.Response.StatusCode.value__) (401 is expected behind the gate)" }

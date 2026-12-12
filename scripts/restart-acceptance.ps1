# Restart ONLY the acceptance server on port 3400 (run after the provider keys are in .env). Rows in the timing log hold numbers only.
# Usage (repo root): powershell -ExecutionPolicy Bypass -File scripts\restart-acceptance.ps1 [-Stable | -Dist .next-restyle]  (-Dist serves any build directory, e.g. -Dist .next-final to roll back to e5a7e12)
# Candidate = build in .next-exp (npm run build with NEXT_DIST_DIR=.next-exp). -Stable serves the untouched previous build in .next (rollback).
param([switch]$Stable, [string]$Dist = "")
$ErrorActionPreference = "Stop"
if ($Dist) { if (-not (Test-Path "$Dist\BUILD_ID")) { throw "$Dist has no build." }; $env:NEXT_DIST_DIR = $Dist } elseif (-not $Stable) { if (-not (Test-Path .next-exp\BUILD_ID)) { throw ".next-exp build missing; run: `$env:NEXT_DIST_DIR='.next-exp'; npm run build" }; $env:NEXT_DIST_DIR = ".next-exp" } else { Remove-Item Env:NEXT_DIST_DIR -ErrorAction SilentlyContinue }
$envText = Get-Content .env -Raw
foreach ($k in "SARVAM_API_KEY","GEMINI_API_KEY","SARVAM_TTS_PROFILES") { if ($envText -notmatch "(?m)^$k=.+") { throw "$k is missing in .env; not restarting." } }
if ($envText -notmatch "(?m)^SARVAM_TTS_PROFILES=.*te-IN:female=bulbul:v3/roopa") { throw "Roopa profile missing; not restarting." }
# migrate.mjs does not read .env: hand it DATABASE_URL for this process only (never printed).
$db = (Select-String -Path .env -Pattern '^DATABASE_URL=(.+)$' | Select-Object -First 1).Matches.Groups[1].Value
if (-not $db) { throw "DATABASE_URL missing in .env; not restarting." }
$env:DATABASE_URL = $db
node scripts/migrate.mjs
if ($LASTEXITCODE -ne 0) { throw "migrate failed; not restarting." }
Remove-Item Env:DATABASE_URL
Get-NetTCPConnection -LocalPort 3400 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
$env:PORT = "3400"; $env:VOICE_TIMING_LOG = "audit\timings\acceptance.jsonl"; $env:VOICE_ENGINE_LABEL = "v3-roopa-gemini-free"
Start-Process -FilePath npx.cmd -ArgumentList "next","start","-p","3400" -WindowStyle Minimized
Start-Sleep 8
(Invoke-RestMethod http://localhost:3400/api/health) | ConvertTo-Json -Depth 5   # booleans only, no key values
node scripts/acceptance-setup.mjs http://localhost:3400                          # fresh single-use codes
"Timing report afterwards: node scripts/voice-timing-report.mjs audit\timings\acceptance.jsonl"

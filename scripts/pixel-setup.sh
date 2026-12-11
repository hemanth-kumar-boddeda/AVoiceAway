#!/usr/bin/env bash
# Prepares a USB-connected Pixel for local acceptance: port forwards and opens Chrome on the candidate. Needs USB debugging on and the RSA prompt accepted.
# Forwarding makes the phone's http://localhost:PORT reach this Mac. localhost counts as a secure origin, so the microphone works without HTTPS.
# The phone and the Mac need no shared network for the page and its audio (plain HTTP over the USB tunnel).
set -euo pipefail
ADB="${ADB:-adb}"
$ADB devices -l | tail -n +2 | grep -q "device " || { echo "No authorised device. Plug in the Pixel, enable USB debugging, accept the prompt, run: $ADB devices -l"; exit 1; }
for p in 3400 3410; do $ADB reverse tcp:$p tcp:$p; done
$ADB reverse --list
# Chrome microphone permission is asked in the page; this only pre-grants the Android-level permission so the prompt appears once.
$ADB shell pm grant com.android.chrome android.permission.RECORD_AUDIO 2>/dev/null || echo "(could not pre-grant RECORD_AUDIO; Chrome will ask)"
$ADB shell am start -a android.intent.action.VIEW -d "${1:-http://localhost:3400/pair}" com.android.chrome >/dev/null
echo "Opened ${1:-http://localhost:3400/pair} on the phone."

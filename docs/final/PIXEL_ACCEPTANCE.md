# Pixel acceptance (local, USB)

Setup (done once per USB reconnect): `scripts/pixel-setup.sh` -> `adb reverse` for 3400 and 3410, opens Chrome on `http://localhost:3400/pair`. Verified 2026-12-11 on Pixel 10 (Android 17, Chrome 158): the pairing page loads over the tunnel and follows the phone's dark theme.

Order of checks (tick only what you saw or heard yourself):
1. Mac: open http://localhost:3400/ , start a demo household, create an elder invite. Phone: enter the code on /pair. (Pairing works across the two devices.)
2. Phone: Talk -> allow microphone -> speak 5+ exchanges. Note any stop and its time. Try interrupting the reply (barge-in).
3. Say "open My Day", "go back", "dark mode" (spoken app control).
4. Say "tablet vesukunna" (medication) -> confirm yes. Mac caregiver screen should show it (independent device sync).
5. Say a sharing withdrawal ("stop sharing with my family"); then press the on-screen SOS and confirm: the Mac caregiver screen should show the alert without routine sharing resuming. Press acknowledge on the Mac; phone wording must say acknowledged, not "help has arrived".
6. Chrome menu -> Install app / Add to Home screen -> open from the home icon (standalone, no address bar). Airplane mode -> reopen: offline help page with a 112 dialer button and "family NOT alerted".
7. Leave the phone screen on for 5 minutes of continuous talk; report the time of any stop.

Not claimed: background listening, offline AI, offline alert delivery. Chrome on http://localhost only; a public HTTPS address is not deployed.

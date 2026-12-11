# Device acceptance: Mac and Pixel 10 (and what cannot be claimed)

Microphone access needs a **secure context**. `http://localhost` and `http://127.0.0.1` count as secure; `http://192.168.x.x` (a Mac's LAN address) does NOT, so a phone using the Mac's LAN IP will be refused the mic. No tunnels and no corporate-security bypass are used.

## Mac (physical)
- Chrome (or Edge) -> http://localhost:3210 (acceptance server) or :3200 (keyless).
- **Safari (real, macOS):** open http://localhost:3210. Safari treats localhost as secure; if it still denies the mic, note it (Safari > Settings > Websites > Microphone). Safari on a Mac is real Safari, but it is NOT an iPhone.
- Check: mic permission prompt, mic dot on while listening and off after "goodbye", audible reply on the speaker, orb states, 360 px window (drag narrow) and 200% zoom.

## Pixel 10 (physical Android) over USB, still secure, no tunnel
1. Pixel: Settings > About phone > tap Build number 7 times; Developer options > USB debugging on. Plug into the Mac, accept the RSA prompt.
2. Mac: `brew install android-platform-tools` (if needed), then `adb devices` shows the Pixel, then `adb reverse tcp:3210 tcp:3210`.
3. Pixel Chrome: open **http://localhost:3210** (that is the Mac's server through the USB cable; localhost is secure, so the mic works). Add one forward per extra port you need.
4. Pair the Pixel as the **Elder** (code from the Mac's Family browser). Run Groups A-C on the Pixel; the Mac stays the caregiver. This is the independent cross-device synchronization test.
5. Check on the phone: permission prompt, speaker volume, screen stays on during a long turn, switching tab/lock-screen mid-turn then returning, 360 px layout, text size 200% (Android Settings > Display > Font size), TalkBack on for 1 minute (SOS reachable by swipe).
If USB debugging is not allowed on the device, the only other secure route is the deployed HTTPS URL (after approved deployment).

## iPhone
There is **no physical iPhone test possible today** except against the deployed HTTPS URL on a real iPhone. Anything else (Safari on Mac, Playwright WebKit, devtools emulation) is labelled EMULATION and must not be described as iPhone-verified. Known iOS risk to test on the real phone: audio autoplay needs the first tap (the app starts on a tap), and the mic indicator.

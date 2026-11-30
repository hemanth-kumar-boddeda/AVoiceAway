# Phase 7: checks only a person can do

**Status: PENDING. Nothing here has been run by Claude, and none of it is claimed as passed.** A computer test cannot stand in for a real microphone, speaker, phone or native speaker. Fill the result column and send it back. Use synthetic data only; do not say real medicine names or personal details aloud.

## A. Physical microphone and playback (laptop, then phone)

Open https://localhost:3000 on the laptop (microphone works on `localhost` or HTTPS only). Elder screen, tap **Talk**.

| # | Do this | Pass looks like | Result |
|---|---|---|---|
| A1 | Allow the browser's microphone prompt, say "I took my BP tablet" | Orb reacts to your voice level, transcript shown, AVoiceAway asks to confirm | |
| A2 | Say "yes" | Reply says it was noted; caregiver page shows "reported taken" | |
| A3 | Block the microphone in browser settings, tap Talk | Plain message, typed box still works | |
| A4 | Unplug or disable the mic, tap Talk | "No microphone was found", typed box works | |
| A5 | Speak in a noisy room (TV on) | Either right words or a request to repeat. Never a wrong medicine recorded without a yes | |
| A6 | Speak quietly, then at a normal distance of 1 m | Note which works | |
| A7 | Play the reply on the phone speaker at 50% volume | Audible, not clipped | |
| A8 | Switch **Voice** in settings between woman and man, replay | Both voices play, not distorted | |

## B. Voices and regional language review (needs a native speaker each for Telugu and Hindi)

| # | Reviewer listens or reads for | Result |
|---|---|---|
| B1 | Is the female voice (ElevenLabs "Alice") warm and respectful in Telugu, Hindi, English? Pronunciation of "BP", "112", names? | |
| B2 | Is the male voice natural in each language? | |
| B3 | Telugu and Hindi screen text (`src/app/elder/i18n.ts`): wording respectful, natural, not machine-translated? Mark each line OK or rewrite | |
| B4 | Forms of address: "గారు", "అమ్మా", "నాన్నా", "जी". Right register for an older person? | |
| B5 | Emergency wording ("112కి ఫోన్ చేయండి", "112 पर कॉल करें"): clear and calm? | |
| B6 | Telugu/Hindi replies about medicine and symptoms: any advice-like phrase? | |

The Telugu and Hindi UI text is a first draft by Claude and is **not native-reviewed**.

## C. Real phone (Android and, if available, iPhone)

Phone and laptop on the same Wi-Fi do **not** give microphone access over a plain IP. Use `localhost` via USB debugging, or an HTTPS address (needs your approval to create).

| # | Do this | Pass looks like | Result |
|---|---|---|---|
| C1 | Open elder screen in portrait and landscape | No sideways scroll, text readable | |
| C2 | Thumb reach: can you press Talk, Call 112 and Alert family one-handed? | Yes, no accidental taps | |
| C3 | Tap **Call 112** | Phone dialer opens with 112 filled in. **Do not press call.** | |
| C4 | Tap Alert family, then "No" | Cancels, nothing sent | |
| C5 | Turn on Android TalkBack (or VoiceOver), swipe through the page | Buttons announced with clear names, in order | |
| C6 | Set system text size to Largest | Nothing cut off, emergency buttons still visible | |
| C7 | Turn on "Remove animations" / reduce motion | Orb stops moving | |
| C8 | Open in a browser or setting where WebGL is off | Orb shows as a plain glow, everything still works | |
| C9 | Turn on airplane mode, tap Alert family and Yes | Message says the alert was **not** sent and to call 112 | |
| C10 | Dark and light mode, in sunlight | Readable | |

## D. What to send back

For each row: pass, fail or can't test, plus one line. A screenshot for any fail.

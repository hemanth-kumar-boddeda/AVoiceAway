# Three-minute demo video: script, shots, voiceover

**Status: script and shot list only. The video is NOT produced.** It needs your real voice, your phone and your screen recordings. Limit: 3:00 or less. Synthetic data only. Never show `.env`, keys, real phone numbers or Twilio screens with identifiers.

Tagline, spoken exactly: **"Miles apart. Still together."**

**Story in one line:** AVoiceAway turns everyday conversation into actionable family care. It is not a chatbot: a model only proposes, fixed rules decide, and the family gets a truthful record and, when needed, a real call that someone answers.

Rules for this video:
- Show only what was observed. Label every simulated step on screen ("synthetic household", "synthetic speech").
- Do not say help is coming, do not say the medicine was taken (say "reported"), do not say 90% accuracy.
- Do not say Wispr Flow is part of AVoiceAway. Show Wispr Flow only if you actually record it (see `wispr-flow-evidence.md`).
- Blur the phone number if the call is shown.

| Time | What the viewer sees | Voiceover (calm) | Proof it is real |
|---|---|---|---|
| 0:00–0:15 | Dark screen, the orb wakes. Your own hand, a tablet strip on a table | "Lakshmi is seventy-two. Her son lives in another city. She forgets nothing important, except to tell him." | Staged; label "synthetic household" |
| 0:15–0:45 | Elder screen. **You speak, with your real microphone**, in Telugu-English: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi." Orb follows your voice | "She does not type. She talks, in her own language. One sentence holds two things." | **Pending: real microphone and speech credit.** If voice stays unavailable, show typed input and say so on screen |
| 0:45–1:10 | AVoiceAway asks once, naming the medicine. She says yes. Family screen updates: "BP tablet, reported taken" and "feeling tired" | "AVoiceAway asks before it writes. Two things said, two things recorded. Never 'verified'. Never 'missed'." | Live checked on 9 typed sentences; sync median 1.2 s (measured) |
| 1:10–1:25 | Elder asks "should I take two tablets?" AVoiceAway declines and says to ask the doctor or pharmacist | "It never gives a dose." | 4 of 4 declined in a labelled test |
| 1:25–2:20 | SOS: two taps. Dashboard alert opens, then escalates. **Your phone rings** (screen-record your phone, number blurred). You press 1. Dashboard shows "acknowledged by keypress". On-screen text: "Acknowledged is not help is on the way. Call 112 stays one tap away." | "Now the conversation becomes action. A call to her son. He answers, he presses one, and the family sees every step: tried, answered, seen." | **Observed once on 28 Nov, Twilio trial call.** Re-record it live for the video; the 5 and 10 minute escalation was never observed |
| 2:20–2:45 | Plain limits card (below) | "What is real today, and what is not." | Honest limits |
| 2:45–3:00 | Orb, tagline, repo name and the Docker line | "Miles apart. Still together." | |

## Limits card (2:20–2:45, on screen)
- Tested on synthetic speech and synthetic households. No real elder has used it.
- Family text messages are blocked on our trial phone account. The family call was verified once.
- Microphone and phone checks with real people are still being done.
- Not a medical device. Call 112 in an emergency.

## Optional 10-second Wispr Flow shot (only if you record it)
Dictate the sentence into the typed box of the elder screen with Wispr Flow (the real app on your computer), then press Send. Caption it exactly: "Dictated with Wispr Flow, typed into AVoiceAway." Do not caption it as an integration. If you do not record it, leave it out; no result is claimed.

## Production checklist
- [ ] Decide the speech credit question (Sarvam top-up costs money: your decision). Without it the voice segment is typed.
- [ ] Record the elder screen at 1080p with your real microphone; record the caregiver dashboard in a second window at the same time.
- [ ] Record your phone's own screen for the call; blur the number.
- [ ] One voice for the voiceover, steady pace; have a native speaker confirm any Telugu or Hindi line.
- [ ] Burned-in English captions; every number on screen matches `docs/gitbook/evidence.md` (797 tests passing, 1 skipped).
- [ ] Export 3:00 or less. Upload to YouTube as unlisted only after you approve.
- [ ] Check every frame for keys, phone numbers, addresses, `.env`, ngrok URLs.
- [ ] Rehearse three times with a timer; keep the typed fallback ready.

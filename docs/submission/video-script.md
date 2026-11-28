# Three-minute demo video: script, shots, voiceover

**Status: script and shot list only. The video is NOT produced.** It needs real screen recordings of the working app and your voice or a chosen voice. Limit: 3:00 or less. Synthetic data only. Never show `.env`, keys, phone numbers or Twilio screens with identifiers.

Tagline, spoken exactly: **"Saathi. Always a voice away."**

Rules for this video:
- Show only what was observed. Label every simulated step on screen ("synthetic speech", "synthetic household").
- Do not say help is coming, do not say the medicine was taken ("reported"), do not say 90% accuracy.
- If the live call is shown, use the screen recording of the dashboard states plus your own phone audio; blur the number.

| Time | What the viewer sees | Voiceover (spoken, calm) | Proof it is real |
|---|---|---|---|
| 0:00–0:12 | Dark screen, the orb wakes. Elder's hand, a tablet strip on a table (stock-free: film your own hand) | "Lakshmi is seventy-two. Her son lives in another city. She forgets nothing important, except to tell him." | Staged scene; label "synthetic household" |
| 0:12–0:30 | Elder screen, big mic and Call 112. She speaks in Telugu-English: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi." Orb follows her voice | "She does not type. She talks, in her own language." | Real screen capture; label the speech line "synthetic voice" unless you speak it live |
| 0:30–0:50 | Saathi asks one clarifying question in the same language, she says yes | "Saathi asks before it writes anything." | Phase 3 flow |
| 0:50–1:15 | Caregiver dashboard updates within seconds: "BP tablet, reported taken"; wellness note "feeling tired" as a second item | "Two things were said. Two things were recorded. Never 'verified', never 'missed'. Only what she said." | Sync measured: median 1.2 s |
| 1:15–1:35 | Caregiver asks by voice or text: "Did she take her medicine yesterday?" Answer read from records | "History comes from the record, not from a guess." | Tests; label "synthetic data" |
| 1:35–1:50 | Elder asks "should I take two tablets?" Saathi declines kindly and says to ask the doctor or pharmacist | "Saathi never gives a dose." | 4 of 4 declined in labelled test |
| 1:50–2:25 | SOS flow: two taps, alert on dashboard moving open, escalated; a phone rings; press 1; dashboard shows acknowledged by keypress. Text on screen: "Acknowledged is not 'help is on the way'. Call 112 stays one tap away." | "When she needs the family, Saathi tells the truth about every step: tried, answered, seen." | Observed 28 Nov on a Twilio trial call; show real states |
| 2:25–2:42 | Plain card, three lines, exact wording below | "What is real today, and what is not." | Honest limits |
| 2:42–3:00 | Orb, tagline, repo and Docker line | "Saathi. Always a voice away." | |

## Limits card (2:25–2:42, on screen)
- Tested on synthetic speech and synthetic households. A real elder has not used it.
- Family text messages are blocked on our trial phone account. The family call was verified.
- Microphone and phone checks with real people are still being done.
- Not a medical device. Call 112 in an emergency.

## Production checklist
- [ ] Record the elder screen at 1080p with the real microphone (pending: you).
- [ ] Record the caregiver dashboard in a second window at the same time.
- [ ] Capture the call using your phone's own screen or a camera; blur the number.
- [ ] Voiceover: one voice, steady pace; confirm Telugu and Hindi lines with a native speaker before using them.
- [ ] Captions in English burned in; all on-screen numbers must match `evidence.md`.
- [ ] Export under 3:00; upload to YouTube as unlisted only after you approve.
- [ ] Check frames for keys, phone numbers, addresses, `.env`, ngrok URLs.

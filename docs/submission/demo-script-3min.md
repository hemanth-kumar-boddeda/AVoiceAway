# AVoiceAway pitch and live demo: 2 minutes 59 seconds

Theme: India Runs on Voice, Everyday Access for All. The story: **Ratnam, 52, lives in Vizag. Her child lives in Hyderabad.** No founder name is said. The Hindi household is the fictional "Sunita, 68". Only her first name is used. Every health line in the demo is scripted fiction, not her real health. The stage says "Synthetic demonstration · fictional details only"; say that once.

The app is voice only. She never taps or types. Every yes and no works in Telugu, Hindi and English. If a live step fails, use the fallback and say so on camera. Do not edit out a failure.

## Recording layout
Full screen: `/experience` on the tunnel link (never localhost on camera). You are in the bottom-right corner (webcam bubble) from the first second to the last. Captions and motion text are added after recording in the editor (CapCut or Canva) from the CAPTION column below. Nothing is typed live in a notepad. Never show the link or the key. The demo phone is on speaker beside you.

## Before you press record
1. `node scripts/preflight.mjs` says ready. Tunnel running with telephony.
2. Mac: open `/experience`, allow the microphone once. Do one throwaway turn first (the first reply can be slow), then restart the household.
3. Refresh right before recording so the opening title plays on camera.
4. Speak slowly, one sentence at a time. Wait for the orb and the voice line to settle.

## The pitch, word for word (Y Combinator style: problem, insight, demo, why it matters)

| Time | CAPTION (editor adds) | You say, or Ratnam says |
|---|---|---|
| 0:00 to 0:12 | **My mother lives in Vizag. I live in Hyderabad.** | "My mother, Ratnam, lives in Vizag. I live in Hyderabad. She is educated. She has a smartphone. She is fine." |
| 0:12 to 0:28 | **Did you eat? Did you take your tablet?** | "But every day I ask the same questions. Did you eat? Did you take your tablet? Are you okay? And every day one of us is too busy to ask, or too tired to answer." |
| 0:28 to 0:42 | **149 million Indians are 60+** | "Now think of the families where it is harder. Parents who cannot type. Parents who cannot read a screen. Children who are further away, or busier. There are 149 million people in India aged sixty and above. For them, the call that does not happen is the one that matters." |
| 0:42 to 0:50 | **AVoiceAway. One voice. A connected family.** | "This is AVoiceAway. She just talks, in her language. Her family sees what she chooses to share." |
| 0:50 to 1:10 | **Pair once. Then just talk.** | On the right phone (The Family) type "Ratnam", press **Create pairing code**. You: "I set it up once, from Hyderabad. My phone makes a one-time code." On the left phone (The Elder) type the code, press **Pair her phone**. You: "Her phone enters it. That is the only setup. From now on, she only talks." Both phones switch to the live app. Press **H**, tap Talk once. |
| 1:10 to 1:25 | **Her language. Her words. No forms.** | Ratnam (Telugu): "తెలుగు." "నా పేరు రత్నం." "నా వయసు 52." You: "She chooses her language by voice. No forms." |
| 1:25 to 1:35 | **She decides what her family sees.** | You: "Before anything reaches me, it asks her." Ratnam: "అవును." |
| 1:35 to 1:50 | **Telugu + English? Still understood.** | Ratnam (Tenglish): "Ee roju lunch lo pappu annam chesanu. Vachche Aadivaaram maa manavaralu pelli undi." You: "She mixes Telugu and English. It answers in Telugu." |
| 1:50 to 2:10 | **Reported, never verified.** | Ratnam (Tenglish): "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi." Family screen: dose "40 mg, one tablet", tick morning, tick the check box, Add. You: "Two things, two records. It is what she said, not proof. I check it against her prescription." |
| 2:10 to 2:40 | **One sentence. Her family is told.** | Ratnam (Telugu): "నా కుటుంబానికి తెలియజేయండి, నాకు సహాయం కావాలి." The alert reaches the family screen. The phone rings after a few seconds, a Telugu voice speaks. Press **1**. You: "My phone rang. I pressed one. She heard that her family has seen it. We never say help has arrived. If nobody answers, she is told to press Call 112 herself. AVoiceAway does not call 112 for her." (For the demo the call comes after a few seconds; in normal use it waits two minutes.) |
| 2:40 to 2:50 | **Same app. Hindi.** | Ratnam: "ధన్యవాదాలు. బై." Press **H**, **Restart demo**, press **Skip pairing**, **H**, tap Talk. Sunita (Hindi): "हिन्दी." "मेरा नाम सुनीता है." "मेरी उम्र 68 है." |
| 2:50 to 2:59 | **Miles apart. Still together.** | "India does not speak one language. Neither should its care. Miles apart. Still together." |

## Plain-English meaning of the lines
- Telugu: "Telugu." / "My name is Ratnam." / "I am 52." / "Yes." / "Tell my family, I need help." / "Thank you. Bye."
- Tenglish: "Today I made dal and rice for lunch. Next Sunday my granddaughter has a wedding." / "I took my BP tablet this morning, but I feel a little tired."
- Hindi: "Hindi." / "My name is Sunita." / "I am 68."

## Fallbacks
- Mic or Sarvam fails: use the typed box and say "speech is unavailable, so I am typing".
- Phone does not ring in 30 seconds: say so. Show the waiting state. Do not simulate a call.
- A wrong name is saved: say "wrong name", restart the household, redo that part.
- Pairing fails: press "Skip pairing" and say so.
- Yes or no not understood: repeat once ("avunu" or "vaddu"). If still stuck, say so and continue.

## Rules for what you say
- Never say "help is on the way", "verified adherence", "diagnosis", or that this replaces emergency services.
- Never say AVoiceAway calls 112. It does not.
- Do not say the first reply is instant; do one throwaway turn first.
- No Wispr Flow claim without dated evidence in `wispr-flow-evidence.md`.
- Add English subtitles after recording, from what was actually said.

## Not yet verified (prove in the rehearsal)
Real-voice speed, goodbye stopping the mic, the slow first reply, and this exact order on the Mac.

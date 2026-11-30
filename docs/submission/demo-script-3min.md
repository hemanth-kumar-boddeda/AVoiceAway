# AVoiceAway pitch and live demo: 2 minutes 55 seconds

Theme: India Runs on Voice, Everyday Access for All. The story is your mother, **Ratnam**. In the demo she is "Ratnam, 72" and speaks Telugu. The Hindi household is the fictional "Sunita, 68".

Use only her first name. Every health line spoken in the demo (BP tablet, tired) is scripted fiction, not her real health. The stage already shows "Synthetic demonstration · fictional details only". Say it out loud once.

The app is voice only. She never taps or types. Every yes and no works in Telugu, Hindi and English. If a live step fails, use the fallback and say so on camera. Do not edit out a failure.

## On screen the whole time
One page: `/experience` on the tunnel link. You are in the bottom-right corner (webcam bubble) from the first second to the last. Controls are hidden with **H** after you start. The demo phone is on speaker beside you. Never show the link or the key.

## Before you press record
1. `node scripts/preflight.mjs` says ready. Tunnel running with telephony.
2. Mac: open `/experience`, allow the microphone once. Do one throwaway turn first (the first reply can be slow), then restart the household.
3. Refresh the page right before recording so the opening title plays on camera.
4. Speak slowly, one sentence at a time. Wait for the orb and the voice line to settle.

## The pitch, word for word

**0:00 to 0:30. To camera, over the opening title and the empty stage.**
"My mother is Ratnam. She is seventy-two. She lives in another city.
She will not type. She will not install an app. And she will never say 'I need help' to a screen.
But she talks. All day. To the television, to the neighbours, to God.
There are 149 million people in India aged sixty and above. Most of them are one phone call away from the people who love them, and that call only happens when they remember to make it.
This is AVoiceAway. Miles apart. Still together."
(Source for the number, say it once, show it in the PDF: India Ageing Report 2023, UNFPA India and IIPS.)

**0:30 to 0:50. Pairing, on camera.**
You: "I am the family. I type her name and create a one-time code." Type "Ratnam" in "Her name (optional)", press **Create pairing code**.
You: "Her phone enters the code." Type the code into "Pairing code", press **Pair her phone**. Press **H**. Tap Talk once.
(If you leave the name empty, she says it by voice. If pairing fails, press "Skip pairing" and say so.)
You: "She chooses her language by voice, and it stays her language. No forms."
Ratnam (Telugu): "తెలుగు." then "నా పేరు రత్నం." then "నా వయసు 72."
You, as her name and age appear: "She said her name. The app wrote it down."

**0:50 to 1:05. Trust.**
You: "Before anything reaches me, it asks her. She decides what her family sees."
Ratnam: "అవును."
You: "Before her yes, I saw nothing."

**1:05 to 1:30. A normal day, mixed language.**
Ratnam (Tenglish): "Ee roju lunch lo pappu annam chesanu. Vachche Aadivaaram maa manavaralu pelli undi."
You: "She mixes Telugu and English. It answers in her language, warmly, and remembers the wedding only with her permission."

**1:30 to 1:55. Medicine, honestly.**
Ratnam (Tenglish): "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi."
On the family screen: dose "40 mg, one tablet", tick morning, tick the check box, Add.
You: "Two things were said, so two records: the tablet and 'tired'. It is what she said, not proof. I check it against her prescription."

**1:55 to 2:30. The moment that matters. Hold the phone in view.**
You: "Now she needs her family."
Ratnam (Telugu): "నా కుటుంబానికి తెలియజేయండి, నాకు సహాయం కావాలి."
The alert reaches the family screen. The phone rings after a few seconds. A Telugu voice speaks. Press **1**. The three screens change.
You: "My phone rang. I pressed one. She heard that her family has seen it. We never say help has arrived, because we cannot promise it. If nobody answers, she is told to press the red Call 112 button herself. AVoiceAway does not call 112 for her."
(Say plainly that for the demo the call comes after a few seconds. In normal use it waits two minutes.)

**2:30 to 2:38. Goodbye.**
Ratnam: "ధన్యవాదాలు. బై." The mic stops, the orb rests.

**2:38 to 2:55. Hindi, then the close.**
Press **H**, **Restart demo**, **H**, tap Talk. Sunita (Hindi): "हिन्दी." then "मेरा नाम सुनीता है." then "मैं 68 साल की हूँ."
To camera: "Same app, another household, another language. India does not speak one language. Neither should its care. Everyday access, for every family, by voice. Miles apart. Still together."

## Plain-English meaning of the lines
- Telugu: "Telugu." / "My name is Ratnam." / "I am 72." / "Yes." / "Tell my family, I need help." / "Thank you. Bye."
- Tenglish: "Today I made dal and rice for lunch. Next Sunday my granddaughter has a wedding." / "I took my BP tablet this morning, but I feel a little tired."
- Hindi: "Hindi." / "My name is Sunita." / "I am 68."

## Pairing
Not shown on the stage (it pairs her phone for you). Say one sentence: "On real phones, her family pairs her phone with a one-time code." The real pairing page is described in the README.

## Fallbacks
- Mic or Sarvam fails: use the typed box and say "speech is unavailable, so I am typing".
- Phone does not ring in 30 seconds: say so. Show the waiting state. Do not simulate a call.
- A wrong name is saved: say "wrong name", restart the household, redo that part.
- Yes or no not understood: repeat once ("avunu" or "vaddu"). If still stuck, say so and continue.

## Rules for what you say
- Never say "help is on the way", "verified adherence", "diagnosis", or that this replaces emergency services.
- Never say AVoiceAway calls 112. It does not.
- No Wispr Flow claim without dated evidence in `wispr-flow-evidence.md`.
- Add English subtitles after recording, from what was actually said.

## Not yet verified (prove in the rehearsal)
Real-voice speed, goodbye stopping the mic, the slow first reply, friendly chat by voice, and this exact order on the Mac.

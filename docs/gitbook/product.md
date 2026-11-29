# What it does

**Two screens, one household.**

| Elder screen | Family screen |
|---|---|
| Big talk button, a living orb that moves with the voice, Call 112 and Alert family always visible, Telugu, Hindi or English text | One day at a glance: each medicine time as "reported taken", "reported not taken" or "no report", wellness notes, alerts, who acknowledged |
| Choose a woman's or a man's voice and a "friend" or "family" manner | Updates arrive by polling every 2 seconds, with a visible Live or Reconnecting bar |

**The core moment.** The elder says, in her own mix of languages, "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi." AVoiceAway records two separate things (a medicine report and a wellness note), but writes the medicine report only after a spoken yes to a question that names the medicine, the day and the time. The family sees both within seconds.

**How it works.** The browser records speech. The server converts speech to text (Sarvam), understands intent and replies (Gemini or Claude, behind replaceable adapters), validates the result against fixed rules, writes to PostgreSQL, and speaks back (ElevenLabs or Sarvam). The model never decides what is written: deterministic rules do.

**Proactive care.** Scheduled medicine reminders and check-ins, a notice to the family when there is no response, and an explicit alert button with escalation: one caregiver is called at 2 minutes, all at 5, and the alert shows "unreached" at 10 if nobody acknowledges.

**Not built (future).** Android offline emergency detection, background listening, cellular SMS, photo-based medicine identification.

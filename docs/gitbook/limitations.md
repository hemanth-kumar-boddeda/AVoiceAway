# Limits and disclosures

1. **No real user test.** No elder has used AVoiceAway. All speech tests used a synthetic voice.
2. **Pending checks by people:** real microphone and playback, male and female voice listening, phone accessibility (TalkBack, text size), airplane-mode alert, and native Telugu and Hindi review of screen text and family messages. These are listed in `docs/phase-reports/phase-7-manual-checklist.md` and are not claimed as passed.
3. **SMS is not available.** Our phone provider account is a trial: free-text texts are refused, and sending to India also needs DLT registration. Family alerts today work by phone call (verified once). A paid account and DLT registration are post-hackathon decisions.
4. **Phone calls on a trial** play a trial announcement first, last at most 10 minutes, and use a voice without Telugu, so calls are in English or Hindi.
5. **Deployment.** Nothing is deployed. HTTPS microphone access is not verified on a public URL. Running it locally needs Docker.
6. **Speech credit.** Speech is paid per use and capped by a hard budget enforced in the database. A keyless clone starts and shows "key not set"; hearing AVoiceAway needs your own Sarvam and Gemini or Claude keys, or the demo video.
7. **Accuracy.** 85.7% intent accuracy on 35 synthetic cases is a small sample and under our own 90% pilot target.
8. **Open defects:** a one-word Hindi "yes" can be transcribed in the wrong script; "that tablet" with no name is guessed and then confirmed before anything is stored.
9. **Security gaps:** no content security policy; free-tier model privacy; the demo uses synthetic data only.
10. **Not a medical device.** AVoiceAway gives no diagnosis or dosing advice and does not replace emergency services.

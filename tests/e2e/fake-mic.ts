// tests/fixtures/fake-speech.wav loops every 7 s: 0.5 s quiet, 2 s speech, 4.5 s quiet. Chromium plays it from browser start, so the
// microphone opens at a random point in the loop and the first utterance can take up to one loop + 2 s speech + 1.6 s end of speech
// (DEFAULT_VAD.endSilenceMs). A wait for the first heard answer must cover that worst case; the 5 s default did not, and failed
// whenever the microphone opened just after the speech part. This is the derived bound (plus 3 s for the page and server), not padding.
export const FIRST_UTTERANCE_MS = 7_000 + 2_000 + 1_600 + 3_000;

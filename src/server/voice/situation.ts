/**
 * Whether the person's OWN WORDS suggest they are tired, low, lonely, worried, in discomfort or confused, so the reply can be shorter,
 * softer and a little slower. This reads the words they said, nothing else: it is not emotion detection from the voice, it is not a
 * clinical or diagnostic signal, nothing is stored from it, and it never changes what is recorded or what is told to the family.
 */
const LOW =
  /\b(tired|exhausted|weak|sad|low|lonely|alone|worried|worry|anxious|scared|afraid|upset|crying|unwell|pain|hurts?|aching|dizzy|confused|forgot|can'?t sleep|not feeling (well|good)|feeling down|miss (him|her|them|home)|thakaan|thak gaya|thak gayi|udaas|akela|akeli|chinta|ghabra\w*|bayam|oka?ntari|alasata|baadha|bhayam)\b|అలసట|అలసిపో\w*|నీరసం|బాధ|ఒంటరి\w*|భయం|ఆందోళన|దిగులు|నొప్పి|తల తిరుగు\w*|గందరగోళం|थका|थकान|कमज़ोर|उदास|अकेला|अकेली|घबरा\w*|चिंता|डर|दर्द|चक्कर|परेशान/iu;

export const soundsLow = (transcript: string): boolean => LOW.test(transcript.normalize("NFC"));

/** Slightly slower speech for a gentle reply. Applies on top of the elder's own chosen speed. */
export const GENTLE_PACE = 0.92;

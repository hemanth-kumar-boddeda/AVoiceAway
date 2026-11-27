# Language capability matrix

Status words: **verified** (tested in this project), **listened** (clips rated by a human, not a native speaker), **documented** (provider docs only), **not tested**, **none**. A language is called supported only when its row is verified end to end. Updated 28 Nov 2026.

## Round 2 scope
| Language | Speech recognition (Sarvam) | Understanding and reply (Gemini or Claude) | Speech output | Same female voice | Code-mixing | Native-speaker review |
|---|---|---|---|---|---|---|
| Telugu | verified (synthetic speech) | verified | listened, voice engine not chosen | not proven | Tenglish verified | none |
| Hindi | verified | verified | listened, voice engine not chosen | not proven | Hinglish verified | none |
| Tenglish | verified | verified | listened | not proven | n/a | none |
| Hinglish | verified | verified | listened | not proven | n/a | none |
| English (secondary) | verified | verified | listened | not proven | n/a | none |

"Verified" for recognition means synthetic speech only, not real older speakers. No row has a native-speaker review, so none is claimed as fully supported.

## Not in Round 2 (finale roadmap)
Marathi, Bengali, Tamil, Odia, Kannada, Malayalam, Gujarati, Punjabi and the other scheduled languages: **not validated**. Provider documents list several of them, but none has been tested here for recognition, replies or a consistent voice. Exploratory Marathi and Bengali clips exist; Tamil and Odia were never generated. None of this is a support claim.

## How a language is added later
Language is data: a language code, a speaker, prompt notes and fixed phrases. Steps per language: confirm recognition on real speech, write native-reviewed wording for the fixed emergency and greeting lines, check that the same voice identity holds, then add the row above as verified. No code change to the pipeline is expected.

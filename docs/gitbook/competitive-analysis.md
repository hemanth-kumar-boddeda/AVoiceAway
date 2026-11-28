# Competitive analysis

Method: the `competitive-intel` playbook, using only public pages found by search on 28 Nov 2026. Facts below are what those pages say about themselves. Nothing was tested by us, and a company's own description is not proof of its quality. Last checked: 28 Nov 2026.

## Who we looked at

| Name | What it says it is | Source | How Saathi differs |
|---|---|---|---|
| **Papa** (US) | "Grandkids on demand": a paid service that connects older adults with college students, called "Papa Pals", for in-person help and companionship. Y Combinator backed. | [TechCrunch, 2018](https://techcrunch.com/2018/06/25/y-combinator-backed-papa-is-grandkids-on-demand-for-seniors-who-need-some-extra-help), [Fortune, 2018](https://dc.fortune.com/2018/06/25/papa-grandkids-on-demand/) | Papa is a human service in the US. Saathi is software that works any hour, in Indian languages, and keeps a record the family can see. They are complements, not like for like. **Both sources are from 2018; Papa's current offering and any India presence are NOT verified.** |
| **Jivna** | **Not found.** Searches on 28 Nov returned no app or company by this name. | Searches only | Cannot compare. **Send me the link or the exact name and I will add it. I will not guess its features.** |
| **Saathi AI** | "India's first voice-first AI companion for elderly Indians aged 60 to 86+", focused on Hindi (the listing's own claim) | [Product Hunt listing](https://www.producthunt.com/products/saathi-ai) | **Same name.** Differences to confirm against their product: our Telugu, Tenglish and Hinglish focus, a family dashboard with reported-not-verified medicine records, and truthful alert states. Naming risk is real (see Q&A). |
| **JunoDost** | Voice-first companion for seniors in 11 languages including Hindi and Gujarati; daily check-ins, remembers stories, updates the family | [Product Hunt listing](https://www.producthunt.com/products/junodost) | Appears closest on "companion plus family updates". We differ on medicine safety rules, emergency handling and Telugu depth. Not independently tested. |
| **Elsy** | Daily companionship for an ageing parent in their own language, with a summary for family | [App Store listing](https://apps.apple.com/app/id6762581831) | US-facing per the listing. Not tested. |
| **CareGiver AI** | Voice-first mobile companion supporting English, Hindi, Tamil, Telugu | [Devpost entry](https://devpost.com/software/care-giver) | Appears to be a hackathon entry (it is on Devpost), so a peer rather than a market incumbent. Not verified further. |

## Where Saathi is different (claims we can show)

1. **It records what was said, never what was verified.** "Reported taken", "no report", and never "missed". Judges can check the dashboard and the tests.
2. **It asks before it writes**, and a spoken yes is required for a medicine record.
3. **Truthful alerts.** Separate states (pending, provider accepted, delivered, acknowledged, failed, escalated), a call that Twilio accepted is not called delivered, and answered is not called help.
4. **Telugu and Tenglish first**, a mix most English-first products handle poorly (our own measured result: 1.0% character error on synthetic Telugu and Hindi, small sample).
5. **Starts with no keys, runs in Docker, 789 tests.**

## Where others are likely stronger (honest)

- Papa has real humans, an operating business and funding history (as of 2018 sources).
- Several listed apps are already on stores. Saathi is a prototype with no store release.
- Nobody has measured Saathi with real elders yet.

## Positioning in one line
"Saathi is the voice a parent can talk to in her own language, and the quiet record her family can trust, because it never says more than what was said."

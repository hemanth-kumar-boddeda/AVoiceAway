# Judge Q&A

Answers use only verified results. Where the answer is "not yet", it says so.

**1. Who is it for, and how big is the need?**
Older adults living independently in India and the relatives who worry. India had about 149 million people aged 60 and over in 2022 (10.5% of the population), projected to reach about 347 million (20.8%) by 2050, per the India Ageing Report 2023 (UNFPA India and IIPS) as reported by [UNFPA India](https://india.unfpa.org/en/news/india-ageing-elderly-make-20-population-2050-unfpa-report) and [CNBC](https://www.cnbc.com/2023/10/02/indias-elderly-population-will-double-and-overtake-children-by-2050.html). That is the population, not our market share or revenue.

**2. What is the one thing to remember?**
One sentence in Telugu-English becomes two honest records, and the family sees them in seconds.

**3. Why not just ask a general chatbot?**
A chatbot has no persistent, scoped record, no consent model, no alert state machine, and may answer a dose question. AVoiceAway writes only after a spoken yes, reads history from the database, and refuses dose questions (4 of 4 in a labelled test).

**4. How accurate is it?**
85.7% intent accuracy on 35 labelled utterances, 1.0% character error in native script, on **synthetic** speech. That is below our 90% pilot target and optimistic for real elderly speech. We have not tested real elderly speech.

**5. How fast is it?**
Server-side median 1.43 s per turn, 90th percentile 2.34 s. This excludes recording, upload and playback, which we did not measure.

**6. What happens in an emergency?**
Call 112 is one tap. The alert button and spoken emergencies create an alert, tell the family, and escalate: one caregiver called at 2 minutes, all at 5, "unreached" at 10. We verified one real call and press-1 on a trial account. AVoiceAway never says help is coming, and acknowledged is not rescue.

**7. What if speech recognition garbles an emergency?**
A narrow second detector accepts one wrong letter in chest and breathing words. It gives the same fixed 112 guidance and an alert labelled "unclear, may be an emergency". It covers only those words; anything else reaches the model, which gives guidance but raises no alert.

**8. Does it send text messages?**
Not today. Our phone account is a trial that refuses free-text SMS, and India needs DLT registration. We built it; delivery over SMS is unverified.

**9. Can I try it?**
Yes, without keys: `docker compose up --build`. You will see the dashboards and the status page. To hear AVoiceAway you need your own Sarvam and Gemini (or Claude) keys; ours are out of credit.

**10. Privacy?**
Consent first, household isolation tested, no raw audio stored, secrets server-side, synthetic data only. Gemini's free tier can use prompts to improve Google products, so real data needs paid terms.

**11. Why is the name the same as an existing app?**
The tagline "Miles apart. Still together." and the product differ, but the name overlaps with a listed "AVoiceAway AI". It is a risk; changing it is the owner's decision.

**12. Papa and Jeevana?**
Both are human companionship services: Papa in the United States ("Papa Pals", for rides, errands, companionship; about 7,300 US cities per its homepage) and Jeevana in Mumbai ("Care Partners" for companionship and outings, about Rs 500 an hour plus GST). Neither page we read mentions AI or voice. AVoiceAway is a complementary voice-first digital care companion, there between visits. We have not contacted either company. See the competitive page for sources.

**13. What would you do next?**
Close the human checks (real microphone, native review), top up speech credit, deploy over HTTPS with a content security policy, register for India SMS, then run the 30-day pilot.

**14. What was hardest?**
Staying honest. We found and fixed real problems in testing: an offline alert that failed silently, Hindi dose questions slipping through, a garbled Telugu emergency word, and a phone provider that rejected our call format.

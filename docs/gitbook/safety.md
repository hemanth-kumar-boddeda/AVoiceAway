# Safety and privacy

- **Reported, not verified.** A medicine report is only what the person said. No report is never shown as "missed".
- **No dose advice.** AVoiceAway does not tell anyone what or how much to take. In a labelled test, 4 of 4 dose questions were declined and sent to a doctor or pharmacist.
- **Emergency.** Call 112 is always one tap. Spoken emergencies and the alert button create an auditable alert at once. A garbled but credible emergency (for example a misheard "chest pain") gives the same fixed 112 guidance and an alert **labelled uncertain**. Words written by the model, even "call 112", never raise an alert.
- **Truthful delivery.** States are pending, provider accepted, delivered (only with provider evidence), acknowledged, failed, escalated. Acknowledged does not mean help is on the way, and the text never says so.
- **Consent.** The family sees nothing until the elder agrees, and sharing can be withdrawn at any time. Alerts are recorded for the elder even without consent, but no one is notified.
- **Isolation.** Every query is scoped to one household. Tests check that another household sees nothing.
- **Data.** No raw audio is stored. Synthetic data only. Secrets stay on the server and out of Git. Demo households expire after 24 hours and are rate limited.
- **Known gaps.** No content security policy yet. Gemini's free tier may use prompts to improve Google products, so real elder data must not be used with it.

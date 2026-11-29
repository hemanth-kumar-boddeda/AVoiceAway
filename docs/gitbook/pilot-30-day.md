# 30-day pilot proposal (30 elders)

**This is a proposal. Nothing here has been run and none of the targets have been achieved.** It preserves the Round 1 plan.

## Who and where
30 older adults (60+) living independently, each paired with one family caregiver, recruited through partner community groups in Telugu- and Hindi-speaking households. Opt-in, written consent from the elder, consent for the family view recorded separately.

## Before day 1 (week 0)
- Privacy review and a plain-language consent form in Telugu and Hindi, checked by a native speaker.
- Managed PostgreSQL in an Indian region, HTTPS, content security policy, paid speech and model accounts with data-use terms that exclude training. Synthetic data stops; real data starts only after this is done.
- Phone provider: paid account and India DLT registration so family texts work (blocked on trial today). Voice calls are the fallback.
- Emergency drill with the family: AVoiceAway does not call 112 for them, and says so.

## Weeks 1 to 4
- Week 1: onboarding visit at home, voice and manner choice, 5 practice utterances, real microphone checks on the elder's own phone.
- Weeks 2 to 3: daily check-in and medicine reminders; weekly 15-minute call with each family caregiver.
- Week 4: exit interviews, anonymised export of counts only.

## Round 1 targets (targets, not results)
| Target | How we would measure it |
|---|---|
| 90% of tasks done independently | Observed first-week task list, no helper touching the screen |
| 90% intent accuracy | Staff-labelled sample of real utterances, per language |
| 30% fewer missed reports of medicine events | Compare reported events per week, week 1 vs weeks 3 to 4 (not "missed doses": absence is not a miss) |
| 85% check-in completion | Check-ins answered divided by check-ins sent |
| 95% controlled alert delivery | Test alerts to caregivers who agreed, counting "delivered" only with provider evidence |
| 80% report more confidence or reassurance | Short survey of elder and caregiver |

## Stop rules
Stop a participant's use at once if they ask, if consent is withdrawn, or if AVoiceAway is seen giving dose or diagnostic advice. Stop the pilot if any real alert is not delivered and the family was not told it failed.

## Cost and capacity
Per-turn cost is **not measured**. Before the pilot we measure it from provider invoices for one week of synthetic traffic and cap daily turns (the app already has a daily turn cap).

# Competitive analysis

Method: the `competitive-intel` playbook. **Primary sources only for Jeevana and Papa**, read on 29 Nov 2026 from the companies' own pages (listed below). Descriptions are what the companies say about themselves; we did not test or buy either service.

## The positioning in one paragraph

**Jeevana and Papa are human companionship services. Miles apart. Still together., is a voice-first digital care companion that complements them.** A human visit is warm, physical and scheduled. A voice companion is there between visits, at any hour, in the elder's own language, and leaves the family a calm, truthful record. Neither replaces the other. A family could book a Care Partner for outings and use AVoiceAway for the days in between.

## Primary-source comparison

| | **Jeevana** (Mumbai) | **Papa** (United States) | **AVoiceAway** (prototype) |
|---|---|---|---|
| What it is | "Everyday care for your parents, right at home". Run by Jeevana (India) Private Limited. | Companion care for older adults, from Papa Inc. | Voice-first digital care companion with a family view |
| Who delivers | Humans: "Care Partners" for companionship and outings (background-verified per the Terms); trained attendants and certified nurses for 12- or 24-hour care | Humans: "Papa Pals", background-checked | Software. Fixed safety rules decide what is written |
| Where | "All of Mumbai" (FAQ) | "7,300 cities across the U.S." (homepage) | Anywhere with a browser; Telugu, Hindi, English, Tenglish, Hinglish |
| When | Visits booked 24 hours to 90 days ahead; every visit ends by 8 pm (Terms) | Scheduled visits | Any time the elder speaks; scheduled reminders and check-ins |
| Price shown | Rs 500 per hour plus 18% GST, two-hour minimum (FAQ, Terms) | Self-pay hourly, or a health-plan or employer benefit; first hour free for new sign-ups (homepage) | Prototype. Cost per turn not measured |
| Medicines | Care Partner can pick up and remind; does not administer | "Not a nurse and not an aide", no medication management | Records only what the elder reports ("reported", never "verified"); never gives a dose |
| Emergency | Call 108 first; "not a medical or emergency service" | No emergency procedure on the pages we read | Call 112 one tap away; alert to family; never says help is coming; **not** an emergency service |
| AI or voice | Not on the pages we read | None claimed on the pages we read; "Papa Pal app" is for Pals | Core of the product |
| Family sees | A note after each visit (FAQ) | In-app check-in and location sharing for accountability (FAQ) | Live timeline, alerts, who acknowledged |

Sources: [Jeevana home](https://www.jeevana.com/), [FAQ](https://www.jeevana.com/faq), [Terms](https://www.jeevana.com/terms) (last updated 19 Nov 2026); [Papa home](https://www.papa.com/), [Papa product](https://www.papa.com/product). Papa's product page is aimed at health plans and employers and describes technology used to deliver human companion care.

## Why AVoiceAway complements rather than competes

- **Different job.** Jeevana and Papa put a person in the room. AVoiceAway gives the elder something to talk to and gives the family a record between visits.
- **Different cost shape.** Their price is per human hour. AVoiceAway's per-turn cost is not yet measured, so we make no price claim.
- **Shared limits.** None of the three is a medical or emergency service. All point to emergency numbers rather than replacing them.
- **Possible partnership** (a hypothesis, not an agreement): a care partner could use the AVoiceAway family timeline to see what was reported since the last visit. Nobody at either company has been contacted.

## Where AVoiceAway is different (claims you can check)

1. It records only what was said ("reported taken", "no report", never "missed") and asks before it writes.
2. Alerts use separate truthful states; accepted is not delivered, acknowledged is not rescue.
3. Telugu and Tenglish first (measured 1.0% character error on synthetic Telugu and Hindi speech, small sample).
4. Starts with no keys, runs in Docker, 1,033 automated checks (30 Nov 2026).

## Where the others are stronger (honest)

- They have people, operations, background checks, bookings and, for Papa, millions of visits (its own homepage claim, not verified by us).
- AVoiceAway is a prototype tested on synthetic speech. No real elder has used it.

## Digital peers, read from their own pages on 29 Nov 2026
We read each product's own page or repository. Descriptions are what they say about themselves; we did not use or test them. Two pages could not be read (Devpost and Amazon returned HTTP 403), so CareGiver AI and Alexa Emergency Assist are not compared here.

| | **ElliQ** (Intuition Robotics, US) | **AVoiceAway AI** (same name as ours; HackByte project) | **JunoDost** | **AVoiceAway** (ours) |
|---|---|---|---|---|
| What it is | Voice-activated tabletop device with a touchscreen, plus a caregiver app | Hindi-first voice calls over a normal phone; web family dashboard (repository README and Product Hunt listing, April 2026) | Voice-first companion app, free on iOS, Android and web (Product Hunt listing) | Voice-first web app with a family view |
| Languages stated | None on the pages we read | Hindi and English | "11 languages, including Gujarati and Hindi" | Telugu, Hindi, English, Tenglish, Hinglish |
| Medicines | "Medication reminders, health and pain tracking"; no verification claim | Not mentioned; reminders can be scheduled | Not mentioned | Records only what was reported; "reported", never "verified"; asks before writing |
| Emergency | "Not a medical device"; encourages contacting caregivers; no SOS or acknowledgement claim | "Risk detection and escalation"; no detail on who is told or whether anyone acknowledges | Not mentioned | Call 112 one tap; alert to family; a real call with press-1 acknowledgement observed once; not an emergency service |
| Family sees | Caregiver app notifications about well-being and activity | Dashboard: updates and alerts | "Keeps the family updated" | Timeline, alerts and who acknowledged, each state labelled truthfully |
| Price shown | None readable | None | Free | Prototype; cost per turn not measured |

**What the pages do not show (not the same as "they do not have it"):** none of the three describes a closed loop from a spoken report, to a confirmed record, to a family call that someone answers and acknowledges, or separate truthful delivery states. We say "not visible on the pages we read", not "nobody does this".

**Honest limits of this comparison.** Company pages are marketing. AVoiceAway AI is a small hackathon repository. Our own claims rest on tests, a small sample of synthetic speech and one real call.

**Positioning.** AVoiceAway is not generic AI companionship. It is conversation to action: what an older person says becomes an accountable family record, in her own language, with safety states that tell the truth.

# Competitive analysis

Method: the `competitive-intel` playbook. **Primary sources only for Jeevana and Papa**, read on 29 Nov 2026 from the companies' own pages (listed below). Descriptions are what the companies say about themselves; we did not test or buy either service.

## The positioning in one paragraph

**Jeevana and Papa are human companionship services. Saathi, a voice away, is a voice-first digital care companion that complements them.** A human visit is warm, physical and scheduled. A voice companion is there between visits, at any hour, in the elder's own language, and leaves the family a calm, truthful record. Neither replaces the other. A family could book a Care Partner for outings and use Saathi for the days in between.

## Primary-source comparison

| | **Jeevana** (Mumbai) | **Papa** (United States) | **Saathi** (prototype) |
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

## Why Saathi complements rather than competes

- **Different job.** Jeevana and Papa put a person in the room. Saathi gives the elder something to talk to and gives the family a record between visits.
- **Different cost shape.** Their price is per human hour. Saathi's per-turn cost is not yet measured, so we make no price claim.
- **Shared limits.** None of the three is a medical or emergency service. All point to emergency numbers rather than replacing them.
- **Possible partnership** (a hypothesis, not an agreement): a care partner could use the Saathi family timeline to see what was reported since the last visit. Nobody at either company has been contacted.

## Where Saathi is different (claims you can check)

1. It records only what was said ("reported taken", "no report", never "missed") and asks before it writes.
2. Alerts use separate truthful states; accepted is not delivered, acknowledged is not rescue.
3. Telugu and Tenglish first (measured 1.0% character error on synthetic Telugu and Hindi speech, small sample).
4. Starts with no keys, runs in Docker, 789 automated tests.

## Where the others are stronger (honest)

- They have people, operations, background checks, bookings and, for Papa, millions of visits (its own homepage claim, not verified by us).
- Saathi is a prototype tested on synthetic speech. No real elder has used it.

## Other voice companions seen in search (company listings only, not tested)
Saathi AI (Product Hunt; **same name as ours**), JunoDost, Elsy, CareGiver AI (Devpost). These are digital peers. We did not use primary company sites for them, so treat the list as a lead, not an analysis.

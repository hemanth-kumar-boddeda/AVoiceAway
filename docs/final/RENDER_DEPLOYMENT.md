# Render: identify, make safe, deploy, roll back (nothing here is executed without the owner's approval)

Facts established today (read-only GETs, no POSTs): `https://avoiceaway.onrender.com` is up, `/api/health` ok (21 s cold start = free plan), Sarvam and Gemini configured, `/presenter` and `/api/presenter/proxy-check` return 404 (old code, no presenter gate). Docs record the hosted code as submitted Round 2 `a70939e`. **This Mac's git repo is a fresh local history with no remote and no `a70939e`**, so the Render source repo is a different repository that only you can name.

## Step 0: stop the exposure NOW (2 minutes, dashboard, free, reversible)
Reported risk: submitted code lets any visitor's synthetic household ring the authorised phone if synthetic calling is enabled.
1. Render dashboard > service **avoiceaway** > **Environment**.
2. Check these NAMES (never open or copy values): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TELEPHONY_AUTHORIZED_NUMBERS`, `TELEPHONY_ALLOW_SYNTHETIC`.
3. **Delete** the first four and set `TELEPHONY_ALLOW_SYNTHETIC` = `0` (or delete it). Save (the service redeploys).
4. Safest of all until the new release is live: service > **Settings > Suspend Service**. Nothing is public, no provider credit can be spent. Resume later.
5. Do not print the QR code or share the link with more people until Step 3 is done.

## Step 1: identify what is deployed (you read, I never see secrets)
Dashboard > avoiceaway > Settings / Events / Deploys. Send me only these facts:
| Fact | Where |
|---|---|
| Repository (owner/name) and **branch** | Settings > Build & Deploy |
| Deployed **commit** (short SHA) and deploy time | Events / Deploys list, top "Live" entry |
| Plan of web service, plan of Postgres | service header; database page |
| **Database expiry date** (free Postgres lasts 30 days from creation; must be after 13 Dec) | avoiceaway-db page |
| Env var **names** only | Environment |
| Auto-deploy on or off | Settings > Build & Deploy |
Expected from `render.yaml`: PUBLIC_DEMO, PORT, DATABASE_URL, SARVAM_*, TTS_*, GEMINI_API_KEY, TELEPHONY_*, REAL_HOUSEHOLDS_ENABLED, PUBLIC_BASE_URL, PRESENTER_TOKEN and the speech caps/reserves. Anything not in that list is a surprise: tell me its name.

## Step 2: choose the release and prepare (no push yet)
Release = branch `release-candidate-nh` @ `b01d3ed` (or later, frozen). Rules in this code (all verified in tests, mocked providers):
- Public judge mode (`PUBLIC_DEMO=1`): `/api/internal`, `/api/providers`, `/api/telephony/*` return 404 (Twilio callbacks excepted, they self-authenticate).
- Calls: only a household started by the signed-in presenter AND `TELEPHONY_ALLOW_SYNTHETIC=1` can ring. Public households can never ring or text. Leave Twilio unset for the finale: "not sent: not set up".
- Judges get independent synthetic households (24 h expiry), isolation tested (e2e acceptance: two households).
- Budget: global speech caps in Postgres + presenter reserve. Per-visitor limits are per-network buckets.
Proposed env (names; set values in the dashboard yourself): `PUBLIC_DEMO=1`, `REAL_HOUSEHOLDS_ENABLED=0`, `TELEPHONY_ALLOW_SYNTHETIC=0`, no Twilio vars, `PRESENTER_TOKEN` (random 32+ chars, kept in your password manager), caps sized to the **approved remaining Sarvam balance** (see budget doc; render.yaml defaults 4,500 TTS/day and 8,500/30 days allow only about 1-3 full voice demos), `PRESENTER_*_RESERVE` kept, `DAILY_VOICE_TURN_CAP` set to the Gemini allowance, `CLIENT_IP_SOURCE` **unset** until Step 4.
Honest limit: with caps this small, "every judge gets full voice" is not possible. Plan: voice for the first sessions, then the app says plainly that voice is resting and shows text (tested failure state). Judges beyond the cap still see text, the dashboard and sync.

## Step 3: deploy (needs your explicit "deploy" approval)
1. Push the frozen release as a NEW branch of the repo found in Step 1 (not over the live branch): `git push <render-repo-url> release-candidate-nh:release-nh`. (Local history is unrelated to the hosted history, so do not merge or force the old branch.) You run it or approve me to.
2. Render: Settings > Build & Deploy > Branch = `release-nh`; disable auto-deploy; **Manual Deploy > Deploy latest commit**. First deploy runs migrations (15 SQL files, additive).
3. Public-access acceptance from a phone **off Wi-Fi** (mobile data): HTTPS padlock; `/api/health` ok; `/presenter` loads (not 404); start a sample family; pair a second device; one voice turn; mic prompt; sync within 3 s; `/api/telephony/audio` and `/api/providers` return 404 anonymously; speech counter moves by the expected amount; second visitor cannot see first visitor's data.
4. Only after 3 passes: generate the QR for the HTTPS URL, scan it with an Android phone and an iPhone camera, confirm it opens the same page.

## Step 4: trusted-proxy check before CLIENT_IP_SOURCE (never guess xff:1)
1. Sign in at `/presenter` with the token, then in the same browser GET `/api/presenter/proxy-check`.
2. Note your public IP (from a "what is my IP" site). Read `xForwardedFor` (list) and `resolvedClientIp` (will be "unknown" while `none`).
3. Spoof test: `curl -H 'X-Forwarded-For: 1.2.3.4' <url>/api/presenter/proxy-check` with the presenter cookie. If `1.2.3.4` appears as the **leftmost** entry and your real IP is the **rightmost**, the platform appends the true client to the right: then `xff:1` is correct. If your real IP is second from the right (an extra edge/CDN hop), use `xff:2`. If your real IP never appears, keep `none`.
4. Set the value, redeploy, re-run the spoof test: the spoofed value must NOT change `resolvedClientIp`.
Leaving `none` is safe: all visitors share one bucket per route group, so a crowded room may hit "too many requests" together. That is the cost of safety; raise the group limits only if it occurs in rehearsal.

## Rollback
- Fast (about 1 min): service > Deploys > pick the previous good deploy > **Rollback**, or set Branch back to the original and redeploy.
- Emergency: **Suspend Service**.
- Data: migrations are additive; old code ignores new tables/columns. Never drop the DB. Households are synthetic and expire.
- Keep: the original branch/commit untouched; this release on `release-nh`; local `release-candidate-nh` and frozen `v8-baseline`.
- Provider credit emergency: remove `SARVAM_API_KEY` (voice degrades to text, no spend).

## Plan and traffic
Free web plan sleeps after 15 min idle (about 20-60 s first load, bad for a QR in a judging room): wake it with one visit 10 min before, or upgrade to Starter for the day (needs your billing approval). The free Postgres has connection and size limits and an expiry date: confirm in Step 1. A few dozen judges browsing is fine; voice is limited by the budget, not CPU.

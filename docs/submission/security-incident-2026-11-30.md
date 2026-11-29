# Security incident record, 30 Nov 2026

## What happened
1. Earlier (29 Nov): the access key for the temporary tunnel appeared in a chat message. It was rotated; the old key was confirmed to return 401.
2. About 01:10 to 01:21 IST on 30 Nov: the Docker app was rebuilt with `docker compose up -d --build app` while ngrok was still running. The rebuild recreated the container **without** `ACCESS_GATE_TOKEN`, so the temporary public URL answered HTTP 200 without a key for roughly 10 minutes. The same recreate left the Twilio credentials and `TELEPHONY_ALLOW_SYNTHETIC` set in the container, because they had earlier been forced empty only for one container instance.
3. It was noticed during a post-rebuild check. ngrok was killed immediately; the public URL then returned 404.

## Cause
The gate and the telephony switches depended on manual shell overrides at container creation. Nothing stopped a rebuild or restart from silently dropping them while the tunnel stayed open.

## What was changed
`scripts/tunnel.mjs` now owns the tunnel lifecycle: it creates a new random key, recreates the app with the gate on and Twilio variables and real households forced empty, verifies locally that no key gives 401 and that telephony is off, starts ngrok only then, verifies through the public URL (no key 401, right key accepted), and writes links only after that. A watchdog re-checks every 5 seconds and closes the tunnel on any other answer. On stop it kills ngrok first, confirms it is gone, then turns the gate off.

Verified from outside after the fix (30 Nov): public URL without key 401; API without key 401; the old leaked key 401; new key accepted; inside the container Twilio variables, synthetic-calling switch and real-households switch all empty; speech caps 4,500 TTS characters and 1,800 STT seconds per day.

## Limits of the exposure investigation (what we cannot show)
- **No access logs.** The Next.js server logs almost nothing and does not log requests; ngrok's local request history (port 4040) was lost when the process was killed. So we cannot list who requested what during the window.
- **Database evidence is partial.** After the rebuild there were no new households, users or conversation turns (latest turn 23:29 IST on 29 Nov, before the window), and the speech counters match the owner's earlier phone test. This shows no writes that created records. It does **not** show that nobody loaded a page: page views and anonymous GETs leave no row.
- **Without a session cookie** an outside visitor could not read household data, but the public pages and API routes that need no session were reachable. All data in the app is synthetic.
- **Telephony.** While the Twilio variables were set, a call could only have been triggered by an authenticated synthetic elder session pressing an alert; no session existed from outside. **Twilio logs checked (30 Nov 2026, owner-authorized, read-only).** A one-off script read the credentials from the local environment in memory (nothing printed, copied or committed) and sent two GET requests to Twilio's REST API: Calls since 2026-11-29 and Messages since 2026-11-29. Both returned HTTP 200 with **0 records**. So no call or message was made from the account during or around the exposure window. Limits: the filter is by date for the whole account, not the 10-minute window alone; it relies on Twilio's API being complete; it does not prove that nobody loaded a page. **Status: DONE, no telephony activity found.**

## Fail-closed behaviour and its limit
- The gate and the supervisor are designed so that any non-401 answer without the key closes the tunnel. A container **restart** (same container) keeps its environment, so the gate stays on; ngrok answers 502 while the app restarts, which is closed, not open.
- A **recreate without the gate** (the incident case) is caught by the watchdog, now after at most about 5 seconds (it was 15; changed 1 Dec 2026 in `scripts/tunnel.mjs`).
- **Tested locally on 1 Dec 2026 about 02:00 IST, tunnel closed, throwaway token (no public exposure):** with the gate on, a request without the key returned 401; after `docker compose restart app` it returned 401 during and after the restart and the right key was accepted; after recreating the container with the gate empty, the same request returned **200** (this is exactly the case the watchdog must catch). Limit: the public-URL half (ngrok plus watchdog killing it) was **not exercised** in this test, because the tunnel was closed on purpose. It was exercised once on 30 Nov at start-up only. **Status: restart behaviour verified locally; watchdog reaction to a live recreate verified by reasoning, not by a run.**

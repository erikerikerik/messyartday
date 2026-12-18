# 12 Board demo at mad.silicalayer.ai

The goal is to show the ECPC board and president a working demo before the real app goes live on ECPC's DreamHost.

## What's already true (checked Dec 17, 2026)

- `silicalayer.ai` is an active zone in Erik's Cloudflare account.
- The apex and `www` are served by the Worker `silicalayer-site`. **Don't touch that Worker.**
- No DNS record or Worker route exists for `mad.silicalayer.ai` yet.

## Recommended approach: a front-end demo first, the same code later

Build the real front end (`06-ux-screens.md`) against a small **API adapter**, `api.js`, with two implementations:

| Adapter | Used for | Backing store |
| --- | --- | --- |
| `api.mock.js` | The board demo at mad.silicalayer.ai | Browser `localStorage`, seeded on first load |
| `api.http.js` | The real app on DreamHost | The PHP endpoints in `05-api.md` |

The UI code is identical in both cases, so nothing built for the demo is thrown away. The mock adapter runs the same rules as `02-business-rules.md`: placement checks, the swap check, the trade states and the draft. Port them to JavaScript once and use them for the mock and for instant feedback in the real app. The server stays the final authority in production.

### What the demo needs to show the board (about 10 minutes of clicking)

1. **"View as" switcher** in the header: the Coordinator (admin), plus any of 60 pretend families. Use names like "Otter family (demo)"; **no real ECPC names or emails**.
2. **A demo clock** with three presets:
   - Mar 15, board open: everything movable.
   - Apr 15, 9 pm: Friday through Sunday shifts locked.
   - Apr 18, 11:15 am: event day, with the Now marker live.
3. **A seeded board:**
   - the 2027 layout from `11-seed-2027-layout.md`;
   - cards placed by the draft algorithm, with the seed shown;
   - about 10 cards open to trade, with notes;
   - one incoming trade request waiting for the default viewer.
4. **The flows to walk through:**
   - move to an open slot;
   - drop on a locked card;
   - drop on an open card, which sends a request;
   - switch "View as" to the other family and accept, or choose "move mine instead";
   - the timeline scrubber: All day, then a snapshot, then Now;
   - the admin: re-run the draft, import preview with a CSV or XLSX file, and the activity log.
5. **A Reset demo button** and a persistent banner: "Demo with pretend families. Nothing here is real."
6. A `noindex` meta tag and `robots.txt` disallowing all. Optionally, put Cloudflare Access (free for small teams) in front so only the board's emails can open it.

### Hosting the demo on Cloudflare (static, no server code)

1. Create a **new** Worker with static assets (or a Pages project), named for example `mad-demo`. The build output is plain HTML, CSS and JS plus a vendored `xlsx.mini.min.js` (about 250 KB, CSV and XLSX parsing only), lazy-loaded on the import screen.
2. Attach the custom domain `mad.silicalayer.ai` to `mad-demo` (Workers > `mad-demo` > Settings > Domains & Routes > Add > Custom domain). Cloudflare creates the DNS record and certificate itself.
3. Deploy with `wrangler deploy` from Strata's machine. No secrets are needed, since there's no backend.

## Alternative: the real PHP app, pointed at DreamHost

Use this once M0 to M5 exist:

1. In the DreamHost panel, add `mad.silicalayer.ai` as a hosted (sub)domain on the DreamHost account. Note the server IP the panel shows.
2. In Cloudflare DNS for `silicalayer.ai`, add an `A` record: `mad` pointing to that DreamHost IP.
   - Start DNS-only (grey cloud) so DreamHost can issue its Let's Encrypt certificate.
   - Then switch to proxied, with SSL mode **Full (strict)**.
3. Run it as the staging copy from `04-architecture-dreamhost.md`, with the demo seed (`php bin/seed_demo.php --trades`) and email sending disabled.

This needs a working backend, so it comes later than the static demo. Its advantage is that the board sees the real thing, including two people trading from two phones at once, which the `localStorage` demo can't do.

## When the real app launches

The production app lives on ECPC's domain, for example `shifts.ecpckids.com`, not on silicalayer.ai, so ownership hands cleanly to Aiya and ECPC. After the board decision, remove the `mad.silicalayer.ai` custom domain or redirect it to the ECPC URL.

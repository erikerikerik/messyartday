# MAD Shift Board

Volunteer shift board for Messy Art Day (ECPC). Spec: `docs/blueprint/` (start with `00-README.md`).

## Before doing anything
1. Read `BUILD-LOG.md`: Now/Next, Open questions, and the newest Done entries. Two agents share this repo (Claude cloud and Claude on Strata); the log is how you know where the other one stopped.
2. Pull first (`git pull`). Log your start in **In progress** with a Pacific timestamp, and your finish in **Done**.

## Ground rules
- Audience is tired parents and artists on phones and an iPad, not admins. Visual first: big cards, icons, color plus text, one gesture plus one confirmation, every refusal explained in one sentence.
- No build step. Plain ES modules, hand-written CSS, vendored libs in `public/vendor/`.
- UI talks only to `api.js`; backends are adapters (`api.mock.js` now, `api.http.js` for DreamHost later).
- Demo data: pretend animal families only. Never real ECPC names, emails or phones.
- `admin@ecpckids.com` is the hard-coded root account (owner), above the MAD admin and above the developer. No backdoors.
- Production domain is mad.ecpckids.com (the blueprint says `shifts.`; `mad.` wins).
- Never commit photos of real children.
- Cloudflare: Erik allows creating ONLY mad.silicalayer.ai (Worker `mad-demo` + its custom domain). Touch nothing else on silicalayer.ai: not the apex, `www`, the `silicalayer-site` Worker, other DNS records or zone settings.
- New ideas go to **Parked** in the log, not into the build.

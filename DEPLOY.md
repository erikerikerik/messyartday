# Deploying the demo to mad.silicalayer.ai

For a separate installation, use [INSTALL.md](INSTALL.md). The steps below are specific to the original demo.

**Preserve the live gallery before deploying.** Git contains placeholder CSS. Restore the approved deployment-only `public/css/photos.css` and `public/img/event/` in a staging copy before uploading. Keep these photos out of Git. Deploying a clean checkout replaces the gallery with placeholders.

The demo is static files in `public/` served by a **new** Cloudflare Worker named `mad-demo` (`wrangler.jsonc`).
No secrets, no backend. Data lives in each visitor's browser (localStorage).

**Scope rule (Erik, 2026-12-18):** create only the `mad-demo` Worker and the `mad.silicalayer.ai` custom domain.
Never touch anything else on silicalayer.ai: not the apex, `www`, the `silicalayer-site` Worker, other DNS records or zone settings.

## First deploy (on Strata, Windows; PowerShell or Git Bash)
1. Get the code, or update it:
   ```
   git clone https://github.com/erikerikerik/messyartday
   cd messyartday
   git pull
   ```
2. Sign in to Cloudflare. A Brave window opens; approve it:
   ```
   npx wrangler@4 login
   ```
3. Check the right account is signed in:
   ```
   npx wrangler@4 whoami
   ```
4. Upload:
   ```
   npx wrangler@4 deploy
   ```
   It prints a URL like `https://mad-demo.<your-subdomain>.workers.dev`. Open it and check the board loads.
5. Attach the domain in the Cloudflare dashboard, which is the only step that touches the silicalayer.ai zone, and it only adds `mad`:
   Workers & Pages → **mad-demo** → Settings → Domains & Routes → **+ Add** → **Custom domain** → type `mad.silicalayer.ai` → Add domain.
   Cloudflare creates the `mad` DNS record and certificate itself. It can take a few minutes.
6. Open https://mad.silicalayer.ai. Check the event page and gallery, then sign in to see the demo board.

## Every later deploy
```
git pull
npx wrangler@4 deploy
```
Then hard-refresh the page (Ctrl+Shift+R). Visitors keep their own demo state; the **↺ Reset demo** button gives them a fresh board.
**When the seed changes** (`js/seed-demo.js`), bump the `KEY` in `js/api.mock.js` (`mad-demo-v1` → `v2`), so returning visitors get the new board instead of their old saved state.

## Optional: only the board can open it
Cloudflare Zero Trust → Access → Applications → Add → Self-hosted → domain `mad.silicalayer.ai` → policy "Emails" listing the board members. That's free for up to 50 users. Doing it on that one hostname doesn't change anything else on the zone.

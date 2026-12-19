# Messy Art Day

An event home page and a volunteer shift board for El Cerrito Preschool Cooperative. [Try the demo](https://mad.silicalayer.ai/) or [check hosting requirements](INSTALL.md).

**This is a browser-local demo.** A parent who picks a shift changes only their own browser’s copy. Sign-in is simulated. Use fictional details only, including in spreadsheet imports.

## Put a copy on your website

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/erikerikerik/messyartday)

1. Click the button, sign in to Cloudflare and connect your own Git account.
2. Choose a new repository and a unique Worker name, then review and approve deployment. Use the generated address to try your copy.
3. Link to it from your website or attach an unused custom domain under **Settings → Domains & Routes**. You can keep your existing home page.

Already have hosting? [Download the ZIP](https://github.com/erikerikerik/messyartday/archive/refs/heads/main.zip), unzip it and upload **the contents of `public/`** to an empty folder such as `events/art/`. [Installation, customization and checks](INSTALL.md) cover both options.

To try the coordinator view, sign in with `coordinator@example.com` and `123456`. Playful is the initial look. Use the header switch to remember Calm on this browser.

For maintainers of the original demo, see [DEPLOY.md](DEPLOY.md). The [production blueprint](docs/blueprint/) describes future work.

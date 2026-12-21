# Hosting and installation

## What to ask your host for

Ask for static HTTPS hosting with directory indexes. The site has two entry points, `index.html` and `board/index.html`. Both must be served from the same origin.

| Component | What this version needs |
| --- | --- |
| Web server | Serve ordinary files via GET. Map each directory to its own index.html and redirect folder URLs to the trailing slash. Preserve filenames, case and subfolders. |
| Content types | HTML as text/html, CSS as text/css and JavaScript modules as text/javascript or application/javascript. Return missing assets as errors. |
| Runtime | No PHP, Node.js, Python, database, SMTP, API keys, build command, cron or server-side writes. Cloudflare is optional. Publish directory is `public`. |
| Browser | Current browser with JavaScript modules, localStorage enabled for this origin, and JavaScript and CSS allowed from the site itself. Compressed XLSX imports use DecompressionStream with deflate-raw. CSV is an alternative. |
| Capacity | Allow space for the contents of `public/` plus any custom media and bandwidth for visitors. There is no dedicated application process or fixed RAM requirement. |

## Pick an address

| Desired address | Where the contents of public/ go |
| --- | --- |
| https://example.org/ | The empty document root of a dedicated site |
| https://art.example.org/ | The separate web root assigned to the subdomain |
| https://example.org/events/art/ | The events/art/ folder under the existing web root |

No hostname setting is needed. The browser resolves relative links from the current directory. The board uses hash links such as `board/#/mine`. Exclude this folder from CMS redirects and catch-all rewrites that might return the home page for the board or a script.

The browser separates different origins automatically. The boot script uses its own URL to scope saved themes, sign-ins and mock shifts by folder. Root installs keep their old keys. Moving to a different address starts a fresh copy. Older subfolder demos using root keys also start fresh. Folders are not a privacy boundary. Scripts on the same origin can read the same storage.

## Install

- **Cloudflare** — Use the [deploy button](https://deploy.workers.cloudflare.com/?url=https://github.com/erikerikerik/messyartday) with your own accounts. The [Wrangler configuration](wrangler.jsonc) publishes static assets. Choose a new Worker name. No custom domain is attached by this repository. Test the generated URL before connecting an unused hostname. [Cloudflare button documentation](https://developers.cloudflare.com/workers/platform/deploy-buttons/).
- **Existing hosting** — Extract the [repository ZIP](https://github.com/erikerikerik/messyartday/archive/refs/heads/main.zip). Copy everything inside `public/` together into the chosen directory using your host’s file manager or SFTP. Keep project notes, tests and Git files outside the web root. Back up an existing installation before replacing files.
- **Website builder** — If the builder cannot serve folders of HTML and JavaScript, host the copy separately and add a link or button on the existing page. For example, use `<a href="https://art.example.org/">Explore Messy Art Day</a>`. A direct link avoids embedded browser storage restrictions.
- **Local preview** — With Python 3 installed, run `python3 -m http.server 8765 --bind 127.0.0.1 --directory public` from the repository root and visit http://127.0.0.1:8765/. Opening HTML files directly skips the web server and can block modules.

## Test before sharing

1. Open the chosen URL in a fresh browser profile. Look for Playful. Switch to Calm and reload. Reduced motion should still suppress effects in Playful.
2. Use Sign in with `coordinator@example.com` and `123456`. Check that the URL stays under your chosen directory and the board keeps Calm.
3. Refresh the board and sign out. You should return to the same site's event page. If the board shows the home page, check its directory index. If the page looks unstyled, check the upload structure and content types.
4. Try another browser. It should have its own board. Clearing site data removes local changes. No real invitation, PIN or reset email is sent.

## Adapt the event

Hosting is portable. Event content still reflects ECPC. Review these files in your copy before advertising your own event.

- `public/index.html` and `public/js/landing.js` contain the location, copy, links, contact and demo sign-in behavior.
- `public/css/photos.css` is intentionally a placeholder. Supply your own approved images or keep the painted tiles.
- `public/js/layout-2027.js`, `committee-seed.js` and `seed-demo.js` define the sample season, tasks and fictional roster. Review date references in `app.js`, Pacific time formatting in `util.js` and owner references before adapting. Reset the demo in a test browser to see new seed data.

## Before real families sign up

The current sign-in accepts simulated credentials. Anyone can access demo roles. Never import real contact lists or use this copy to allocate actual shifts. The planned PHP and MySQL backend is separate work. It needs server-side authentication and permissions, shared durable data, conflict checks for simultaneous claims, email delivery and backups. The integration point is `public/js/api.js`, currently wired to `api.mock.js`. Installing PHP and MySQL alone will not activate those features.


For the proposed production deployment, follow the [live server plan](docs/blueprint/15-live-server.md). It covers staging, first-owner verification, database migrations, volunteer permissions, simultaneous claims, mail delivery and restore testing. The static installation above cannot provide those controls.

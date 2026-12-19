# MAD Shift Board: build log

**Read this first, every session.** This project moves between two agents:
- **Claude (cloud)**: Claude Code on claude.ai/code. Architecture calls, reviews, urgent fixes.
- **Claude (Strata)**: Claude Code on Erik's Strata machine. Bulk implementation, `wrangler deploy`.

## Rules for this file
1. At the start of a session, read **Now / Next** and the latest **Done** entries before touching code.
2. When you start an item, move it to **In progress** with your agent name and a timestamp.
3. When you finish, move it to **Done** with a timestamp and one line on what changed and where.
4. Timestamps are Pacific: `YYYY-MM-DD HH:MM PT`. Get them with `TZ=America/Los_Angeles date '+%Y-%m-%d %H:%M PT'`.
5. Newest entries go at the top of each section. Don't delete history; strike through if something is cancelled.
6. Anything that tries to creep into scope goes to **Parked**, not **Todo**.

The spec lives in `docs/blueprint/` (00 to 12). Section numbers below refer to those files.

## Targets
| # | Where | What | When |
| --- | --- | --- | --- |
| 1 | mad.silicalayer.ai | Static front-end demo, mock adapter, localStorage (`12`) | TBD (see Open questions) |
| 2 | mad.ecpckids.com | Real PHP + MySQL app on ECPC's DreamHost (`04`) | TBD |
| 3 | iPad | Event-day use (timeline at check-in) | Event: Sun 2027-04-18 |

## Open questions (waiting on Erik)
- 2026-12-18 09:00 PT · Claude (cloud): asked kickoff questions. **Answered so far:**
  - Repo: github.com/erikerikerik/messyartday (Erik created it).
  - Fallback if the real app never reaches mad.ecpckids.com: a version parents can look at and move cards on, on an iPad. Erik also asked about Google Sheets / free Google sites as a backend. See Claude's answer in chat 2026-12-18; decision pending.
- 2026-12-18 10:10 PT · Erik answered 3–7:
  - **Present only a full build** to the MAD director; partial looks like failure. Building in chunks internally is fine.
  - **Reusable every year**: nothing hard-coded to 2027; season archive/reset and copy-forward of the layout.
  - **`admin@ecpckids.com` is the hard-baked root ("owner")**: above every account, including Erik's. It recovers access and assigns or removes the yearly MAD admin. No developer backdoor.
  - **Printable schedules with a hand-signature column**: parents sign in at their slot.
  - **Domain: mad.ecpckids.com** (replaces `shifts.` everywhere). Login idea: a PIN tied to the email, sent by email.
  - **Look: the MAD website mockup** (`docs/design/mad-style.md`). Interaction model: **air traffic control flight strips**, picking up cards and slotting them into time bays.
  - **Card shows**: parent name(s), child first name, AM / PM / AM-PM session, phone, email. Little random icons.
  - Strata = Erik's machine/agent (confirmed).
- 2026-12-18 10:20 PT · Erik decided: **every signed-in parent sees phone and email on cards** (overrides spec `09` privacy rule for contact info; children's full names, notes and preferences stay private). Consequence: sign-in must be strong enough to protect a contact list. Never show contact info signed-out or on the demo with real data.
- 2026-12-18 10:25 PT · Erik decided: **6-digit PIN**, one fixed PIN per email, sent once in the invite (no per-login emails, to stay under DreamHost's email cap). Lockout per `09` rate limits; the admin can re-send or reset a PIN. Owner account (`admin@ecpckids.com`) signs in with a one-time emailed code instead (Claude's recommendation; Erik hasn't objected).
- 2026-12-18 10:30 PT · Erik confirmed: **AM / PM / AM-PM is the child's preschool class session** (school runs AM and PM; some kids attend both). Add `families.session ENUM('AM','PM','AM/PM')` to the data model and an import column (`Session`, `AM/PM`, `Class`). Shown on every card as a badge.
- 2026-12-18 10:35 PT · Erik decided: **Feb 15 preferences date can move.** Order is: full demo → director approval → real app → preferences → draft → board. New dates TBD with the director.
- 2026-12-18 11:05 PT · **Erik's Cloudflare permission:** Claude may sign in to Cloudflare to create **mad.silicalayer.ai** only: a new Worker `mad-demo` plus its custom domain. Do NOT touch anything else on silicalayer.ai (apex, `www`, the `silicalayer-site` Worker, other DNS records, zone settings). Do it at T1.12, not before.
- ~~2026-12-19 10:51 PT · event photos?~~ **Answered 11:30 PT:** families signed release forms, photos OK on the live demo. Still unanswered: OK to show the ECPC logo (it stays as text for now).
- 2026-12-19 10:51 PT · Claude cloud asks: **Playful/Calm switch:** see the open questions at the bottom of `docs/scope-calm-mode.md`.
- **Still open (non-blocking):** iPad's exact role on event day; DreamHost plan type.
- ~~Still open (asked 2026-12-18 10:10 PT):** what AM/PM means; demo deadline vs. the Feb 15 preferences date; iPad's role on event day; DreamHost plan type.
- ~~Still open: demo deadline vs. the Feb 15 preferences date; demo scope split (T1.1–T1.9 first, admin extras after); iPad's exact role on event day; subdomain `mad.` vs `shifts.`; DreamHost plan type; MAD brand assets; who builds what (Strata vs cloud).

## In progress
- (nothing)

## Next (pick up here)
0. **Check the live demo** at https://mad.silicalayer.ai on a phone and the iPad, then go on with item 1. To redeploy after changes: `DEPLOY.md` (Wrangler on Strata), or the Cloudflare connector as in the Done entry of 2026-12-18 16:59.
   - 2026-12-18 13:15 PT · Erik chose to sign in the Cloudflare connector (claude.ai/customize/connectors). Connectors load when a session starts, so **a new cloud session** does the deploy: read `DEPLOY.md` for scope, create only Worker `mad-demo` (static assets from `public/`) and custom domain `mad.silicalayer.ai`. Strata steps stay as the fallback.
0c. FYI: the silicalayer.ai zone injects Cloudflare's bot-challenge script and the Web Analytics beacon into HTML. Our CSP blocks both (two console errors), and the app is unaffected. These are zone-wide settings, so we leave them alone (scope rule).
1. **T1.8 + T1.11 phone/iPad polish:** the demo bar and header take half a phone screen; collapse the demo bar into one "Demo ▾" button and shrink the header on narrow screens. Try the long-press drag on a real iPad.
2. **T1.9 timeline scrubber** (`06` §6): All day → snapshot ("2 of 2" per station, red when short), Now marker on Apr 18, Follow now.
3. **T1.15 printables** with Signature + Time-in columns (Erik's hand-sign requirement).
4. Flag for Aiya (unchanged): 31 cleanup slots vs. 36 families owing 2+ in the demo.
5. Add `GET /api/cards/{id}/targets?day=&trade=` to `05-api.md` (the mock's `dropTargets`), and `adminWarning` → part of `check-drop` for the admin.

## Todo: Target 1, the demo at mad.silicalayer.ai
Order matters. Each line is one shippable chunk.
- [x] T1.1 Repo skeleton: `public/` (html, css, js modules), `api.js` adapter interface, `api.mock.js`, `robots.txt`, `noindex`
- [x] T1.2 Visual system: palette, type, card states, station icons, the "messy art" look (`06` card anatomy)
- [x] T1.3 Seed: the 2027 layout (`11`), 60 pretend animal families, draft-placed cards, ~10 open-to-trade, 1 pending request
- [x] T1.4 Rules in JS: placement check P1–P7, swap check, trade state machine (`02`)
- [x] T1.5 Board day view, All day mode, area/station columns, tap-to-move (`06` §3)
- [x] T1.6 Drop outcomes: move + undo toast, locked modal, trade prompt (`06` §4)
- [x] T1.7 My shifts + trade inbox: accept, move mine instead, decline, cancel (`06` §2, §5)
- [ ] T1.8 "View as" switcher, demo clock presets, Reset demo, demo banner (`12`)
- [ ] T1.9 Timeline scrubber: snapshot, staffed-of-needed, Now marker, Follow now (`06` §6)
- [ ] T1.10 Admin: draft re-run with seed, import preview (CSV/XLSX), activity log (`12` flow list). Import preview + activity log done 2026-12-18; draft re-run still to do
- [ ] T1.11 Mobile/iPad pass: 360 px, 44 px targets, no drag-on-scroll (`06` mobile)
- [x] T1.13 Owner role: `admin@ecpckids.com` above admin; assigns/revokes the MAD admin; recovery path (demo simulates it in "View as")
- [ ] T1.14 PIN sign-in screen (mocked in the demo), emailed-PIN wording
- [ ] T1.15 Printables: per-station and per-shift sign-in sheets with Signature + Time-in columns (`07`)
- [ ] T1.16 Season tools: archive, wipe, copy layout forward to next year
- [x] T1.12 Deploy: new Worker `mad-demo` with static assets, custom domain mad.silicalayer.ai. **Don't touch `silicalayer-site`.**

## Todo: Target 2, the real app (later; see `10` milestones M0–M7)
- [ ] M0–M7 per `10-build-plan-and-tests.md`, reusing the Target 1 front end with `api.http.js`

## Done
- 2026-12-19 11:32 PT · Claude cloud · **Event photos on the live front page.** The 10 photos from the mockup (families signed releases) are served on mad.silicalayer.ai only, as 640px AVIF in `/img/event/`, through a deploy-only `css/photos.css`. Git keeps a stub `public/css/photos.css` and the tiles fall back to the painted placeholders; `public/img/event/` is gitignored. **Never commit these photos.** Deploy copies live in the cloud scratchpad (`dep/css/photos.css`, `dep/img/event/`); Strata needs the originals from Erik's mockup file to redeploy them. Image labels now use the mockup's descriptions.
- 2026-12-19 10:51 PT · Claude cloud: **Public front page + sign-in.** Erik's MAD mockup (mk2) is now `public/index.html` (`css/landing.css`, `js/landing.js`, `js/landing-fx.js`; inline CSS/JS moved out for the CSP). A 🔑 Sign in button at the top (plus the announcement bar and footer) opens a pop-up: email + 6-digit PIN, show/hide PIN, Forgot PIN (re-send screen that doesn't reveal whether the email is on the list), wrong-PIN alert with tries left, 60 s lockout after 5, and the root account asks for an emailed one-time code. Demo rule: any email + any 6 digits signs in; a pretend account's email (e.g. coordinator@example.com) signs in as that person. The board moved to `/board/` and sends signed-out visitors to the front page, then back to where they were headed; old `/#/...` links still work. Sign out button on the board. **Photos and the ECPC logo were left out** (repo rule: no photos of real children); painted placeholders stand in. Tests: `frontdoor.cjs` (new) and all others pass via `signed-in.cjs`. Scope for the Playful/Calm switch: `docs/scope-calm-mode.md` (not built).
- 2026-12-19 10:30 PT · Claude cloud: "+" add boxes on the rest of the coordinator screens (Erik: "Add to those too"). Team page (root only): a slim box under Admin ("Pick a new admin", form opens on Admin) and under Co-admins (form opens on Co-admin). Committee board: a box ends every job group, preset to that month or role ("New job in August", "New job for Budgeter / Purchaser"), and each roles grid ends with "New committee role" / "New floater or family job". Only for people who can add. Hidden when printing. `addBox()` is exported from `admin.js` with a `slim` option; `jobDialog`/`roleDialog` take a preset. `tests/e2e/addbox.cjs` covers all of it. Deployed to mad.silicalayer.ai.
- 2026-12-19 10:11 PT · Claude cloud: coordinator "+" add boxes (Erik's request). A big dashed + tile ends every area on Stations (opens Add a station with that area already picked) and the Families grid (opens Add a family). Turns yellow on hover/focus. `addBox()` in `public/js/admin.js`, `.add-box` in `mad.css`. New test `tests/e2e/addbox.cjs`; `admin.cjs` locators narrowed to the top action bar. Deployed to mad.silicalayer.ai.
- 2026-12-19 09:55 PT · Claude cloud: Parent guide (`public/help/parents.html`) now explains the wiggle: a tip in step 2 (what wiggles, point or tap to calm it), the orange outline and "🧭 Moved by the coordinator" tag in step 3, and a FAQ "Why is a box wiggling?" (includes reduce-motion). Checked at 390 and 1280, no overflow. Redeployed to mad.silicalayer.ai.
- 2026-12-19 09:36 PT · Claude cloud: parent attention wiggle (Erik's idea). On My shifts, three things wiggle briefly every few seconds: the yellow “I’ve seen our shifts” box until checked off, incoming swap requests until answered, and any card the coordinator or ECPC admin moved (new `adminMovedAt` on the card, set by adminMove) until that parent checks off again; moved cards also get a “🧭 Moved by the coordinator” tag and orange outline so the words say it, not just the motion. Hover, tap or keyboard focus stops a box for that visit. No wiggle with reduced motion. Test: tests/e2e/attention.cjs; ackreset, accept, flows, admin, committee still pass. The real back end needs the same `adminMovedAt` field. Deployed to mad.silicalayer.ai (file hashes match; attention + admin tests pass live).
- 2026-12-19 08:04 PT · Claude cloud: deployed the help pages to https://mad.silicalayer.ai/help/parents and /help/coordinator. The deployed HTML points its screenshots at GitHub raw (commit d5f99ac) because the 5 MB of JPGs can't be pasted through the Cloudflare tool; the repo copy keeps relative `img/` paths. A real deploy (Wrangler on Strata, or DreamHost) should ship `help/img/` and use the repo files as-is. Checked: css/js hashes match, HTML differs only by Cloudflare's injected bot script, all images load at 390px and 1280px, committee e2e passes live.
- 2026-12-19 07:46 PT · Claude cloud: added HTML manuals in `public/help/` (coordinator.html, parents.html, shared help.css/help.js, screenshots in img/ from the practice version, pretend families only). They describe the finished app; PIN emails, auto-placement, printables and archive are flagged as still being built. Also drafted a 14-slide board proposal deck (claude.ai artifact, private to Erik) comparing the Shift Board with the Google Sheet, honest about where the sheet wins. Help pages not yet deployed to mad.silicalayer.ai.
- 2026-12-19 07:29 PT · Claude cloud: deployed the Committee board (commit 49b212b) to mad.silicalayer.ai. Live file hashes match the repo; committee.cjs and admin.cjs pass against the live site.

- **2026-12-18 23:36 PT · Claude cloud: Committee board** (Erik's ask), `#/committee`. The coordinator's task list as cards, calmer than the shift board. Top tiles for catching up: past their date, due in 2 weeks, nobody on it, stuck, empty roles, done. Filters (all open / mine / everything / one role / search), grouped by month or by role. Each job: what, who (a role from the contact sheet and/or named families), to-dos with a progress bar, current state, next step, a date (HARD badge when it can't slip), status, outcome, and its own "who did what" history. Access: root and admin manage everything (add, edit, delete jobs and roles, invite viewers); co-admin adds and edits; invited viewers look only; families who hold a role or are named on a job get a Committee link and a "Your MAD jobs" panel on their home page with one-tap status and an Update form (status, state, next, to-dos, outcome only); everyone else sees nothing. Every change goes to the audit log (Activity page words it). Seed: 18 roles from Erik's "Contact Sheet - MAD 2027" and 114 rows from "Task List - MAD 2027" (generated into `public/js/committee-seed.js`, real names, phones, emails and links scrubbed; pretend animal families stand in; the sheet's Logins tab was never read into the repo), plus 10 grant jobs from the coordinator's December email. Task-list "Who" mapped: Coordinator→MAD Creative Coordinator, Marketing→Fundraiser/Marketer, Budget→Budgeter, Builder→Builder/Crafter, Guest Services→Guest Services/Recorder, All/Multiple→Whole committee, blank→nobody (a gap). Month headers became soft month-end dates. New clock preset "Dec 19 · committee planning". Code: `mock-committee.js`, `committee.js`. Test: `tests/e2e/committee.cjs` (no-job family refused, admin add/assign/delete, member update and limits, role holder, viewer read-only, history and Activity, phone width). `admin.cjs` now picks the clock by value, not position.
- **2026-12-18 22:09 PT · Claude cloud: deployed check-off reset** to mad.silicalayer.ai (5 changed files; live bytes match; `ackreset.cjs` and `admin.cjs` pass against the live site).
- **2026-12-18 21:57 PT · Claude cloud: check-offs reset when a family's spot changes** (Erik's ask). Whenever any of a family's cards changes time or station (their own move, a trade, a coordinator move, a swap, an import), every parent's "I've seen our shifts" check-off is cleared, so nobody can say they never saw the new spot. Moves that land back on the same time and station don't count. Parent banner turns pink: "your shifts changed, please look again". Coordinator's sign-in pill shows 🔁 "Shifts changed · needs to check off again", and Activity logs a 🔁 line per parent. Undo restores the check-off. Code: `resetAcksOnMoves` in `api.mock.js` runs inside `commit()`, comparing per-family placement signatures (`state.placeSigs`). Test: `tests/e2e/ackreset.cjs`. The HTTP backend must do the same server-side (note for T2).
- 2026-12-18 21:38 PT · Claude (cloud): admin side **deployed** to https://mad.silicalayer.ai (Cloudflare connector; 16-file manifest, 9 changed files uploaded incl. new `js/admin.js`, `js/mock-admin.js`, `js/xlsx.js`). Live JS/CSS match local byte for byte; `tests/e2e/admin.cjs` passes against the live site with no page errors.
- 2026-12-18 21:25 PT · Claude (cloud): **admin side** (Erik's list, 8:55 pm). New "🧭 Admin" area (`js/admin.js` UI, `js/mock-admin.js` backend, `js/xlsx.js` spreadsheet) with Overview, Sign-ins, Stations, Families, Spreadsheet, Team and Activity pages.
  - **Lock override:** admins can pick any card, 🔒 ones too; "Override the lock?" confirm, then a "Remember to tell the X family" card with call/text/email links. Each override adds a line to "Families to tell" (Overview + count dot on the Admin tab) until ticked off.
  - **Sign-in log, per email:** every parent signs in and checks off ("I've seen our shifts") with their own email, so one parent can't sign off for both. Sign-ins page: meters, filter chips (never signed in / not checked off …), per-parent ✅/⬜ pills, "Copy these emails" button, recent sign-ins/page views.
  - **Stations:** add/edit form asks name, location, icon, and per time row day, from–to, families needed (stepper), kind; quick-pick chips copy times other stations use. Delete with a confirm that says how many families get bumped to their tray (and tells them). Templates: save, apply (add or replace, dates shift with MAD day), delete.
  - **Families:** search, add/edit (two parents with separate emails, child, AM/PM/both, shifts owed, notes), delete with confirm, templates.
  - **Spreadsheet:** one .xlsx (Read me, Families, Stations, Board with a Signature column, Sign-ins). Each download gets a serial like `MAD-7KQ4-X9P2`; the site keeps a snapshot per serial, so on upload it says "the site has changed N times since", and previews a 3-way diff: new / changed in the sheet / changed in both (pick per field; default keeps the site) / gone. CSV works too. Every admin change has Undo.
  - **Roles:** `admin@ecpckids.com` (root, hard-baked, can't be changed) assigns/revokes one **admin** and any number of **co-admins** (Team page). Co-admin = board moves + overrides, add/edit stations and families, download; not delete, upload or templates. Every refusal is one sentence.
  - **Deviations:** blueprint 07 names SheetJS; npm's 0.18.5 has known CVEs and fixed builds are CDN-only, so we wrote a small .xlsx writer/reader instead (no deps). Demo storage key is now `mad-demo-v2` (old demo state resets once). `rules.js` gained `forCoordinator` (admin warnings skip phase/P1/P2/P5).
  - Tests: `npm test` 4/4; e2e `flows`, `accept`, and new `tests/e2e/admin.cjs` (whole admin walk-through incl. export → re-upload → edited-sheet conflict, co-admin refusals, root role change, lock override) pass with no page errors; checked desktop and 390 px phone.
- 2026-12-18 20:40 PT · Claude (cloud): snake columns **deployed** to https://mad.silicalayer.ai (Cloudflare connector; uploaded mad.css and app.js, snake.js). Live files match commit 585af58 byte for byte. Live check: Setup crew 3 legs, Cleanup crew 4; the ↗ button brings the next leg to the top. Only console errors are the two zone-injected Cloudflare scripts (Next 0c).
- 2026-12-18 21:10 PT · Claude (cloud): **snake columns** (Erik's sketch, 8:20 pm). A tall station column now wraps into side-by-side legs no taller than the screen (`public/js/snake.js`, called from `renderBoard`). Each leg is tinted by time of day (sunrise yellow → peach → pink → lavender → dusk blue); a leg's bottom color is the next leg's top color. A hand-drawn arrow swoops from each leg's bottom up to the next leg's top; it and the "↗ More 10 am–1 pm" button scroll you up to the next leg (with an orange pulse on arrival). Split shifts say "…, continued". No one-card last legs. Re-snakes on window resize. Print hides the arrows. Tests: unit 4/4, e2e flows + accept, no errors; checked desktop, iPad landscape, Fri/Sun/Mon. Erik said more usability notes are coming.
- 2026-12-18 17:20 PT · Claude (cloud): fixed the floating "✕ No thanks" button. Cause: the drag clone and the button both used the class `ghost` (`position: fixed`, `pointer-events: none`), so the button was pinned top-left and couldn't be clicked. The drag clone class is now `drag-ghost` (css, app.js, e2e test). Tests pass (unit 4/4, e2e flows, no errors); button checked in card on desktop and phone. Redeployed.
- 2026-12-18 16:59 PT · Claude (cloud): **demo deployed (T1.12).** Via the Cloudflare connector: Worker `mad-demo` (static assets, SPA fallback, 12 files, commit fb69326), workers.dev on at https://mad-demo.erikerikerik.workers.dev, custom domain **https://mad.silicalayer.ai** attached (cert issued by Cloudflare). Domain list afterwards: silicalayer.ai and www.silicalayer.ai → `silicalayer-site` untouched; only mad.silicalayer.ai → `mad-demo` added. Not yet checked from a browser here (this cloud session's network can't reach the sites).
- 2026-12-18 13:05 PT · Claude (cloud): deploy prep. `DEPLOY.md` added (Strata steps, scope rule, custom-domain clicks, optional Cloudflare Access). Wrangler dry run OK. Created a personal cloud environment "messyartday" for this repo. Deploy itself blocked here (see Next 0).
- 2026-12-18 12:45 PT · Claude (cloud): **T1.5–T1.7 done: moves and trades.** Tap your card (or **Move** on My shifts) → it's held: green spots say "Put it here", dashed orange cards say "Ask to swap", others dim with the reason; a yellow bar at the bottom says what you're holding, with Cancel. Long-press (touch) or drag (mouse) works too, with edge auto-scroll. Drop outcomes per `06` §4: move + 10 s Undo, blocked → shake + reason, locked → dialog, open card → trade prompt with note → request. Incoming requests: Accept, **Move mine to an open spot…** (relocate mode shows only spots that work for both families), No thanks with an optional reply; outgoing: Cancel. Warning before a move closes trade requests on that card. Admin (Coordinator or root): pick any card, rule breaks shown as "Do it anyway", filled spot → Swap or Send theirs to tray. All prompts are `<dialog>`s (`js/ui.js`), paint-splat on success. Contact on cards: only the 📞/✉️ icons are links, so tapping a card never dials. Browser tests in `tests/e2e/` all pass with no page errors; `npm test` passes.
- 2026-12-18 11:40 PT · Claude (cloud): **T1.1–T1.4 done, T1.5 half done.** `public/` app (no build step): `index.html` (CSP, noindex), `css/mad.css` (MAD look: ink outlines, hard shadows, area colors, strip cards with icon, child, AM/PM badge, parents, phone, email), `js/layout-2027.js` (layout as data, reusable yearly), `js/rules.js` (P1–P7, swap check, check-drop), `js/draft.js` (snake draft + station placement), `js/seed-demo.js` (60 animal families, Tie-Dye pre-placed, ~10 open to trade, 1 pending request for Otter), `js/api.mock.js` (localStorage backend: move, open, propose/accept/relocate/decline/cancel, expiry, supersede, notifications, demo controls), `js/app.js` (My shifts page, board day view with filters/compact/print, view-as, demo clock, reset). `tests/draft.test.js` via `npm test`: draft properties over 100 seeds pass, 75% Prefer (prototype 73%). `wrangler.jsonc` for Worker `mad-demo` (not deployed). Run locally: `cd public && python3 -m http.server`.
- 2026-12-18 10:30 PT · Claude (cloud): logged the AM/PM session decision.
- 2026-12-18 10:25 PT · Claude (cloud): logged the 6-digit PIN decision.
- 2026-12-18 10:20 PT · Claude (cloud): logged the contact-visibility decision.
- 2026-12-18 10:10 PT · Claude (cloud): logged Erik's answers 3–7; added `docs/design/mad-style.md` and the photo-free mockup as the style reference; added owner/PIN/print/yearly-reuse todos.
- 2026-12-18 09:25 PT · Claude (cloud): first commit to github.com/erikerikerik/messyartday: blueprint, this log, `CLAUDE.md` (session rules for both agents), `.gitignore`.
- 2026-12-18 09:00 PT · Claude (cloud): read the full blueprint (00–12); copied it into `docs/blueprint/`; created this log.

## Parked (not in scope unless Erik promotes it)
- 2026-12-18 23:36 PT · From Erik's Dec 18 uploads, not built yet: (1) the 2026 site map image could become a "map view" of stations (where each station sits: inside the school vs. Ashbury Ave); (2) the overview deck lists a Monday Apr 19, 10 am–1 pm cleanup shift and Fri 5–9 pm setup; check the seed's shifts match; (3) prep/setup-cleanup, donate list, budget, sponsor letter and volunteer-food sheets could feed station checklists and a donations board. The task list's "Status" says "In Progress" on nearly every row, even April and May ones, so the board shows many late jobs at Mar 15; the coordinators may want to reset those to "Not started".
- 2026-12-18 09:25 PT · Plan B backend: Google Apps Script web app with a Google Sheet as the database, as a third adapter (`api.gas.js`). Only if DreamHost falls through. Same UI.
- 2026-12-18 09:25 PT · Single-iPad mode: the mock adapter on one iPad, added to the Home Screen, with Export/Import backup buttons. Works with zero backend.
- 2026-12-18 21:25 PT · Coordinator ideas (answer to Erik's "what else?"), not built:
  - Event-day check-in on the iPad: tap a card when the family arrives; no-shows go red with a "find a sub" button.
  - Sub finder / message a shift: one tap emails or texts everyone on a shift or station ("we're short at Dino Splash").
  - Shortage alerts: Overview flags stations under their minimum a week out.
  - Lock or unlock a whole day by hand (rain day, moved event).
  - Station leads: mark one family per station as lead; their name prints on the sheet.
  - PIN reset and "resend invite" for a parent.
  - Hours export for families who need volunteer-hour proof.
  - Waitlist / extra helpers beyond shifts owed.
  - Season archive and "copy this year forward" (is T1.16).

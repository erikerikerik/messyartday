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

## Spreadsheet recovery and committee review

In the demo, sign in as `coordinator@example.com` with `123456`. Open **Spreadsheet** in the admin area to preview an XLSX workbook or CSV family roster. Convert older XLS files to XLSX first.

- Applying changes saves a dated recovery point with the new board in a single browser storage write. If the save fails, the import is discarded.
- **Upload history** lists the last 20 applied files and their counts. An admin or owner can undo up to three consecutive imports, newest first, even after a refresh. A later board edit locks recovery. Downloading another copy is fine.
- The records and recovery points are local to this browser and installation. A demo reset or clearing site data removes them. Keep separate copies of important files.

Coordinators can also download the full workbook from **Committee**. Filter **Committee jobs** by follow-up or due date, use **Committee families** to find the people to contact, and check **Committee roles** for vacant positions. These are review tabs. Only **Families** and **Stations** are imported. Changes in Google Sheets do not sync automatically.

See the [Google Sheets sync plan](docs/blueprint/13-google-sheets-sync.md) for the proposed production workflow, examples of conflicting edits, recovery steps and pilot checklist. The database remains the official record.

## Live server (planned)

See the [production server plan](docs/blueprint/15-live-server.md) for the PHP and MySQL deployment, verified invitations, account lockouts across devices, private volunteer access, shared scheduling and recovery tests. This is a design for a future release. The hosted demo still uses local storage.

## Volunteer access (proposed)

The [volunteer access plan](docs/blueprint/14-volunteers.md) covers invite-only helpers, eligible openings, private schedules and tests to keep family and child information off volunteer devices. The current demo is for fictional data only.

## Practice sign-in

Use `sam@example.com` (alias for `demo01@example.com`) or an email from the demo roster with PIN `123456`. Four wrong PINs lock that account for 5 minutes. Four more after it reopens lock it for 1 hour. Each further group of four locks it for 24 hours. Attempts during a lock don’t extend a lock. A successful sign-in resets the count. It also resets after 24 hours without failures while unlocked.

This simulates sign-in locally. Browser storage and the device clock control the timer. Never use real records here. See the [live authentication requirements](docs/blueprint/05-api.md#auth).

# 10 Build plan, tests and handoff

## Dates the app has to hit

MAD is **Sunday, April 18, 2027**. Working back from the 2027 plan:

| Date | Milestone in the MAD season | The app must be able to... |
| --- | --- | --- |
| Feb 15 | Families start rating shifts | import families, send invites, collect preferences (M1 to M3 done and tested on staging) |
| About Mar 1 | Preferences close; Aiya runs the draft | run the draft, preview, edit, publish (M4) |
| Early March to Apr 15 | Board open: moves and trades | do everything in M5 |
| Apr 16 to 19 | MAD weekend | timeline, Now marker, printables (M6) |

## Milestones

The estimates are rough developer-days for one experienced PHP developer. They're for planning only; Strat should re-estimate.

| # | Milestone | Includes | Est. days |
| --- | --- | --- | --- |
| M0 | Skeleton on DreamHost | Subdomain and HTTPS, PHP version, database, `index.php` router, migrations, `config.php`, cron wired, staging subdomain | 1 |
| M1 | Accounts and import | Users and families, invite, set and reset password, login rate limit, sessions and CSRF, CSV/XLSX import with mapping and preview, email queue plus cron sender (PHPMailer) | 3 |
| M2 | Layout and board (read-only) | Admin layout editor (areas, stations, shifts, slot grid), load the 2027 seed (`11`), board day view with All day mode, polling on `board_version` | 2.5 |
| M3 | Preferences | Parent rating page, admin status page and reminders | 1 |
| M4 | Draft | Port the algorithm (`02`), ghost-card preview, admin drag in preview, re-run with seed, publish, "your shifts" emails | 2.5 |
| M5 | Moves and trades | The placement check, the move endpoint with row locks, check-drop, trade propose, accept, relocate, decline, cancel and expire, notifications, admin override and bump, audit log and undo, SortableJS plus tap-to-move | 4 |
| M6 | Timeline and event tools | Scrubber snapshot mode, the Now marker and Follow now, filters, printables, CSV exports, community-service hours export | 2 |
| M7 | Hardening and handoff | Security pass (`09`), backups, the admin guide, a test day with real parents on staging | 1.5 |

The total is about 17 developer-days.

## Must-pass tests (automated where possible)

Rules and concurrency, run against a real MySQL instance:

1. **No double booking:** fire 20 parallel `move` requests at one empty slot from 20 families. Exactly one succeeds; 19 get the "Someone just took that spot" error (P7).
2. **Swap integrity:** accept a trade while the recipient simultaneously tries to move the same card. One wins, the other gets a clean error, and no card is lost or duplicated. `COUNT(cards)` is unchanged and `uq_card_slot` is never violated.
3. **Locked card:** dropping on a locked card returns `kind: "locked"` and changes nothing.
4. **Trade rules:** a proposed swap that would overlap either family's other shift (P3), or leave a family with no cleanup card (P4), is refused before it's created, and refused again at accept time if things changed.
5. **Relocate:** the recipient chooses "move mine instead" to an empty slot. Their card lands there and the proposer's card fills the freed slot, in one transaction.
6. **Supersede:** while a request is pending, the admin moves the recipient's card. The request becomes `superseded` and both families are notified.
7. **Expiry:** a request whose shift enters the 72-hour lock window is expired by cron, and the proposer is told.
8. **Lock window:** a parent move inside the lock window is refused (P1); the admin can do it with a warning.
9. **Draft properties,** over 100 random seeds with 55 synthetic families:
   - no `cant` assignments;
   - no overlaps (unless `can_double`);
   - no family above its owed count;
   - every family owing 2 or more has a cleanup shift when cleanup capacity allows;
   - capacity is never exceeded;
   - the same seed gives the same result.

   The prototype's numbers to match or beat: 0 violations, 73% of assignments rated Prefer.
10. **Import:**
    - The real 2027 contact sheet layout (title row above the headers, two parents in one cell) imports correctly.
    - Duplicate emails are flagged.
    - Re-importing the same file changes nothing.
11. **Email throttle:** queue 200 emails. No more than `email_per_hour` are sent in any rolling hour. A simulated quota error pauses sending for 65 minutes.
12. **Privacy:** as a parent, no API response contains another family's email or phone. Write an automated check that scans every parent endpoint's JSON.
13. **Mobile:** on a 360 px wide phone, tap-to-move works without dragging, and scrolling the board doesn't start a drag.

## Demo seed (`php bin/seed_demo.php`, staging only)

These match the Google Sheets prototype, so results are comparable:

- 20 families: 3 owe 5 shifts, 9 owe 2, 8 owe 1. Names like "Otter family (demo)," emails `demoNN@example.com`, and all passwords `demo-password-NN`. Email sending is disabled on staging; the queue is visible in admin.
- The 2027 layout from `11`, with slot counts shrunk to about 43 to fit 20 families.
- 18 of the 20 families have random preferences; 2 have none.
- A `--trades` flag publishes a draft, then creates two completed trades, one relocate, one declined, and two pending requests, so every screen has data.

## Handoff to Aiya

- [ ] An admin guide (one page, with screenshots): phases, import, invite, draft, publish, the board, the activity log and undo, printing, and the email queue.
- [ ] A parent quick-start (half a page, linked from the login page): "Your cards," "Move," "Open to trade," "Trade requests," "Why can't I move this?"
- [ ] Credentials stored where ECPC keeps board-level secrets (not in the shared task-list spreadsheet): the DreamHost panel login, SSH user, database user and SMTP mailbox.
- [ ] Aiya's admin account created with `bin/set-admin.php`, and her first sign-in done with Strat watching.
- [ ] A dry run on staging: Aiya imports the real contact sheet, sends invites to 2 or 3 committee families, and they test moves and trades on their phones.
- [ ] Production cut-over: re-import into production, Aiya sends real invites, and staging is wiped.

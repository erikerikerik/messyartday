# Browser flow tests (Playwright)

Serve the demo, then run the scripts. Screenshots land in `tests/e2e/out/` (git-ignored).

```bash
cd public && python3 -m http.server 8765 &
mkdir -p tests/e2e/out
node tests/e2e/flows.cjs    # move, undo, requests warning, locked, blocked, propose, relocate, drag, lock window, admin, phone
node tests/e2e/accept.cjs   # accept a trade, then check the proposer's alert
node tests/e2e/frontdoor.cjs # front page, sign-in pop-up, wrong PIN, forgot PIN, lockout, the board's gate
```
Each prints what happened and `errors: []` when the page threw nothing. Needs Playwright (`npm i -g playwright` and `npx playwright install chromium` on a new machine).

The board lives at `/board/` behind the sign-in. Tests load Playwright through `signed-in.cjs`, which starts every page signed in. `frontdoor.cjs` uses plain Playwright to test the front door itself.
- `theme.cjs`: the Playful/Calm switch on both pages, remembered across reloads; reduced motion keeps Playful and suppresses animations; in Calm every screen stays within the 18 colors, has no animations and passes text contrast.
- `today.cjs`: the event-day phone card (T1.17) at 390 px: NOW and NEXT with time left, "Ending soon" and "Starting soon", I'm here (refused too early), We're short here (asks first), All done, a day with no shift, and See all my shifts with a link back.
- `rightnow.cjs`: the coordinator's Right now screen (T1.18) at 390 px: parents can't open it, the 10-minute grace, three cards and the open-spots line at 10:45, They're here, No-show (asks first, keeps who was there, family told), Who's free (on site first), Help sent, Activity entries, all clear in the evening.
- `printables.cjs`: Admin → Print (T1.15): parents can't see it; station sheets and shift rosters match the board (sheets, rows, open spots); Signature and Time in columns; on paper only the sheets show, one per page (writes `out/print-*.pdf`); extra days; a move shows on the next print.
- `rootlog.cjs`: T1.19/T1.20. Root team changes need a reason (server and form); Revoke asks why; root actions are marked for admin@ and president@, and the demo outbox records but never sends; admin moves aren't marked; Activity shows reasons; Who and What kind filters, counts, clearing, and filters kept between tabs.
- `season.cjs`: T1.16 End-of-year housekeeping, root only. Checks the archive gate (same visit, server-checked serial), typed phrases, the reason, what Start fresh keeps and clears, date moves, anonymous totals, Full Wipe, and every page opening on an empty year.
- `draft.cjs`: T1.10 draft re-run. Checks co-admins are refused, the live seed reproduces the board, preview changes nothing, publish confirms, coordinator-only cards stay, nobody loses cards, trades close, families are told and lose their check-off, Undo works, the Activity wording, and the lock refusal.
- `phone.cjs`: T1.8/T1.11 phone pass at 360 px. Checks the folded demo bar and Demo ▾, the header height, the open page's menu link in view, no page wider than the screen, 44 px touch buttons, and the full bar on desktop.

# Browser flow tests (Playwright)

Serve the demo, then run the scripts. Screenshots land in `tests/e2e/out/` (git-ignored).

```bash
cd public && python3 -m http.server 8765 &
mkdir -p tests/e2e/out
node tests/e2e/flows.cjs    # move, undo, requests warning, locked, blocked, propose, relocate, drag, lock window, admin, phone
node tests/e2e/accept.cjs   # accept a trade, then check the proposer's alert
```
Each prints what happened and `errors: []` when the page threw nothing. Needs Playwright (`npm i -g playwright` and `npx playwright install chromium` on a new machine).

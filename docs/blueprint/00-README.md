# MAD Shift Board: blueprint

A web app for Messy Art Day (MAD) volunteer shifts at El Cerrito Preschool Cooperative (ECPC). Every family's shifts are **cards** on a board of **slots**: one slot per station, per shift, per person. Parents sign in to see where they are, and they can move their own cards to open slots or trade with other families. A **timeline scrubber** shows who should be where at any moment of the weekend.

The app replaces the 2026 process, in which every schedule change went through the MAD coordinator. The 2026 retrospective says the coordinator got "absolutely smashed" by last-minute "I can't make it" messages.

**Who builds it:** Strat. **Who runs it:** Aiya (the 2027 Creative Coordinator), who is the only admin. **Where it runs:** DreamHost shared hosting (PHP and MySQL).

## Read in this order

| File | What it covers |
| --- | --- |
| `01-product-spec.md` | Roles, phases of the season, user stories, and the exact prompt wording |
| `02-business-rules.md` | Move and trade rules, the trade state machine, the fair-draft algorithm, locks, edge cases |
| `03-data-model.md` | MySQL schema (DDL) |
| `04-architecture-dreamhost.md` | What DreamHost shared hosting allows, the stack, folder layout, cron, email, deploys, backups |
| `05-api.md` | JSON endpoints |
| `06-ux-screens.md` | Screens, the card board, the timeline scrubber, mobile and accessibility |
| `07-import-export.md` | CSV and XLSX family import, exports, printables |
| `08-notifications.md` | Emails, in-app alerts, the throttled email queue |
| `09-security-privacy.md` | Accounts, passwords, sessions, privacy of children's names |
| `10-build-plan-and-tests.md` | Milestones, acceptance tests, demo seed, handoff to Aiya |
| `11-seed-2027-layout.md` | Starting shifts, stations and slot counts, taken from the real 2026 schedule |
| `12-board-demo-on-silicalayer.md` | A board demo at mad.silicalayer.ai: a front-end demo on Cloudflare first, the same UI code as the real app |
| [13-google-sheets-sync.md](13-google-sheets-sync.md) | Proposed optional coordinator workbook, sync rules, conflict review, recovery and rollout |

## The decisions in one place

1. **Stack:** PHP 8.2+ and MySQL, with plain JavaScript in the browser and no build step. DreamHost shared hosting runs only PHP and MySQL (no Node.js, Passenger, websockets or Redis), so the app has to fit that. See `04`.
2. **"Live" updates come from polling.** The board asks the server "anything new since version N?" every 10 seconds while it's open. That's plenty for about 60 families.
3. **Database rules make double-booking impossible.** Each slot can hold at most one card (a `UNIQUE` index), and every move or trade runs inside a transaction that locks the rows it touches.
4. **Cards can't knock other cards off.** Dropping a card onto a filled slot either shows "locked" or proposes a trade. A trade happens only when both families agree.
5. **Shifts are handed out by a fair draft first, then families fine-tune.** Families rate each shift Prefer, OK or Can't. Aiya runs a snake draft (round by round, random order, reversing each round), so it doesn't matter who sees the email first. After that the board opens for moves and trades. A first-come mode (self-placement in rounds) is an admin setting for years that want it.
6. **Changes close before each shift.** Moves and trades close 72 hours before a shift starts (a setting). After that, only the admin can change it.
7. **Cleanup is shared fairly.** A family that owes two or more shifts must keep at least one cleanup card. This came from the 2026 retrospective.
8. **Email is queued and throttled.** DreamHost caps how many people a mailbox can email per hour, so emails are queued and sent by cron at no more than 90 an hour. The app shows every alert in-app too, so nothing depends on email.

## Open questions for ECPC before Strat starts

- [ ] Which DreamHost plan hosts ecpckids.com: Shared, DreamPress or a VPS? The blueprint assumes Shared, the most limited. On DreamPress, cron needs a shell user. On a VPS, every limit here relaxes.
- [ ] Which subdomain? The blueprint assumes `shifts.ecpckids.com`.
- [ ] Which DreamHost mailbox sends the email, for example `shifts@ecpckids.com`? Some shared plans don't include email. See `08`.
- [ ] Do parents with two adults each get their own login? The blueprint says yes: each parent's email is a login tied to the same family.
- [ ] Shifts owed per family (for example 1 standard, 2 for all-day families, 5 for floaters) are a board decision; the import takes whatever number is given.
- [ ] Should "buy a sub" exist? It's off in v1 and listed as a future option in `02`.

## Glossary

- **Shift:** a time block, for example Sunday 9:30 am to 12:30 pm. It has a type: Setup, Event, Cleanup or Extra.
- **Station:** a place or job, for example Volcano Zone or Check-in Table. Each station belongs to an area: Front Yard, Backyard, Ashbury or General.
- **Slot:** one person-sized spot, defined by a shift, a station and a position. Volcano Zone in the Sunday morning shift with 2 people has 2 slots.
- **Card:** one owed shift belonging to one family. A family owing 2 shifts has 2 cards. A card sits in one slot, or in the family's tray before it's placed.
- **Locked card:** the default. Other families can't propose trades for it.
- **Open to trade:** the owner has flagged the card, so others can propose a swap.
- **Lock window:** the period before a shift (72 hours by default) when only the admin can change that shift.
- **Tray:** the unplaced cards a family holds.

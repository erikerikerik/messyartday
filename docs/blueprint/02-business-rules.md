# 02 Business rules

Every rule below is enforced on the **server**, inside the same database transaction that makes the change. The browser can check rules early to show a friendly message, but the server's answer is final.

## Settings (stored in the `settings` table, editable by the admin)

| Key | Default | Meaning |
| --- | --- | --- |
| `phase` | `setup` | One of `setup`, `preferences`, `draft`, `board_open`, `archive`. Event week behavior comes from the lock window, not from a phase. |
| `assignment_mode` | `draft` | `draft`, or `self_rounds` for first-come in rounds |
| `lock_hours` | `72` | Parents can't change a shift that starts within this many hours |
| `trade_expiry_hours` | `72` | A pending trade expires after this long, or when either shift enters its lock window, whichever comes first |
| `require_cleanup_card` | `true` | A family owing at least `cleanup_min_owed` shifts must always keep at least one card in a Cleanup shift |
| `cleanup_min_owed` | `2` | |
| `timezone` | `America/Los_Angeles` | All times are stored in UTC and shown in this zone |
| `board_version` | `0` | Goes up by one on every change; browsers poll it |
| `email_per_hour` | `90` | Throttle for the email queue (DreamHost allows 100 an hour per mailbox) |
| `self_round` | `0` | Only used in `self_rounds` mode: the round number in force (each family may place up to this many cards) |

## Who can move what

- A parent may move a card only if `card.family_id` is their family.
- The admin may move any card.
- Parent moves are allowed only in phase `board_open`, or `preferences` with `assignment_mode = self_rounds`.

## Rule set for a parent placing card C into slot S

Called the **placement check**. It returns OK or the first failing rule, with the message shown to the parent.

| # | Rule | Message to the parent |
| --- | --- | --- |
| P1 | S's shift isn't inside the lock window, and C's current shift (if it's placed) isn't either | "This shift starts soon, so changes now go through the coordinator. Find a sub and let the Site Coordinator know." |
| P2 | S's station isn't `admin_only` (for example Tie-Dye, which belongs to the Tie-Dye family job) | "Only the coordinator assigns people to Tie-Dye." |
| P3 | The family has no other card in a shift that overlaps S's shift in time, unless `families.can_double = 1` (two parents who both work at once) | "You already have a shift then: Sun 10:00–1:00, Quest for Mess." |
| P4 | If `require_cleanup_card` is on and the family owes at least `cleanup_min_owed` shifts: after the move, the family still has at least one card in a Cleanup shift | "Every family with 2 or more shifts keeps one cleanup shift. Trade it for another cleanup shift instead." |
| P5 | In `self_rounds` mode, placing a card from the tray doesn't take the family past `self_round` placed cards | "Round 2 opens on Saturday. You can place 1 card for now." |
| P6 | C has no pending outgoing trade | "This card has a trade request waiting. Cancel it first." |
| P7 | S is empty, checked with a row lock in the transaction | "Someone just took that spot. The board has been refreshed." |

## Dropping onto a filled slot

Card C (yours) is dropped onto slot S, which holds card D (another family's).

1. If D is locked (`open_to_trade = 0`), show the locked message and change nothing.
2. If D is open to trade:
   - Run the **swap check**: the placement check for C into S, plus the placement check for D into C's current slot, as if both happened at once. For P3 and P4, each family's card set is evaluated after the swap.
   - If C is in the tray (not placed), a swap isn't possible. Show "Place this card first, then you can trade it."
   - If the check fails, show the first failing message from either side, worded for the proposer, for example "They already have a shift then."
   - If it passes, show the trade prompt (`01`) and create a `trade_requests` row with status `pending` on confirm.

## Trade state machine

```
              propose (swap check passes)
   (none) ─────────────────────────────────▶ PENDING
                                               │
         ┌──────────────┬───────────────┬──────┼───────────────┬───────────────┐
         │accept        │move-instead   │decline│cancel(proposer)│expire (cron) │
         ▼              ▼               ▼       ▼                ▼              │
     ACCEPTED       RELOCATED       DECLINED CANCELLED        EXPIRED           │
  (cards swap)  (D moves to an    (no change) (no change)   (no change)         │
                empty slot E; C                                                 │
                moves into S)                                                   │
                                                                                │
   Any card in a PENDING request moves for another reason ───────────▶ SUPERSEDED
```

- **Accept:** re-run the swap check in the transaction. If it now fails (for example because something changed), set the request to `SUPERSEDED` and tell both families why. Otherwise swap the cards:
  1. Set C's slot to NULL.
  2. Set D's slot to C's old slot.
  3. Set C's slot to S.

  Because of the unique slot index, this order matters. Write the audit log, increment `board_version`, and email both families.
- **Move instead (relocate):** the recipient picks an empty slot E. Run the placement check for D into E and for C into S, with S treated as empty and the family card sets evaluated after both moves. If both pass, move D to E, then C to S, in one transaction.
- **Decline:** set status `DECLINED` and notify the proposer.
- **Cancel:** only the proposer, only while pending.
- **Expire:** cron sets `EXPIRED` when `expires_at` passes, or when either shift enters its lock window, and notifies the proposer.
- **Supersede:** any accepted trade, move or admin action that moves C or D automatically closes every other pending request involving either card.
- **Limits:**
  - A card can have only **one outgoing pending request**.
  - A card can have **many incoming requests**. Accepting one supersedes the rest.
  - While C has an outgoing pending request, C can't be moved (rule P6), so the proposer's side can't change under the recipient.

## Admin moves

- The admin can drop any card on any slot. Rules P1 to P7 are shown as **warnings**, not blocks, with a "Do it anyway" button.
- On a filled slot, the admin chooses **Swap** or **Send the other card to its tray**. Sending a card to the tray empties that family's spot and emails them: "The coordinator moved your Sun 9:30 Volcano Zone shift. Please pick a new spot."
- Every admin action is logged with before and after values, so it can be undone.

## The fair draft (phase 3)

The draft assigns cards to **shifts** first, then to **stations** within each shift. This is the algorithm from the tested Google Sheets prototype, kept as is.

### Inputs

- Families with `shifts_owed > 0`.
- Each family's preferences: one rating per shift (`prefer`, `ok` or `cant`). Families with no ratings are **non-responders**.
- Shifts with `type != 'extra'`, and each shift's capacity (the number of slots in it).
- A random **seed**. It's recorded, so a preview can be reproduced exactly.

### Algorithm

```
rng = seeded random (mulberry32 or similar)
cap[shift] = number of slots in that shift
held[family] = []    need[family] = shifts_owed

score(family, shift):
    prefer = 2, ok = 1, cant or blank = 0 (never assign)
    (for non-responders every shift counts as ok)

fits(family, shift):
    cap[shift] > 0
    and the family doesn't already hold this shift
    and (family.can_double or no overlap with the shifts it holds)

pick(family, hard_only):
    candidates = shifts where fits() and score > 0 (and type = cleanup if hard_only)
    key = (score, minus 1.5 if this is a cleanup shift and the family already has one and not hard_only,
           cap[shift] / total[shift],   -- prefer emptier shifts
           rng())                        -- random tie-break
    return the candidate with the highest key

run_group(families, source):
    order = shuffle(families, rng)
    # Phase A: one cleanup each for families owing >= cleanup_min_owed
    for f in order: if need[f] > 0 and owed[f] >= cleanup_min_owed:
        s = pick(f, hard_only = true); if s: give(f, s) else note "no cleanup available"
    # Phase B: snake rounds
    active = [f in order with need[f] > 0]; forward = true
    while active not empty:
        for f in (active if forward else reversed(active)):
            s = pick(f, hard_only = false)
            if s: give(f, s) else drop f from future rounds (short)
        active = [f in order with need[f] > 0 and not dropped]; forward = not forward

run_group(responders, 'draft')
run_group(non_responders, 'draft (no form)')   -- after everyone who answered
```

### Output

The output is a preview list of (family, shift) pairs, plus a summary:
- families short of their owed shifts;
- families that couldn't get a cleanup shift;
- unfilled slots per shift.

Tested results with 55 synthetic families:
- No family was given a shift it marked "Can't," the same shift twice, or two shifts that overlap.
- Every family owing 2 or more shifts got exactly one cleanup shift.
- 73% of assigned shifts were rated Prefer.

### Station placement inside each shift

1. The admin pre-places `admin_only` stations, for example Tie-Dye goes to the Tie-Dye family.
2. For each shift, list the stations with empty slots. Fill stations with `min_people >= 2` first; these are the ones the retrospective says were dangerously short (Volcano Zone, Swing and Spin Art, Slide Painting, Quest for Mess, MAD Kitchen).
3. For each family drafted into the shift, in draft order: put them at a station named in their station interests if it has a slot, otherwise the station with the most empty slots. Ties break by the seeded random.
4. Setup and cleanup shifts have one "crew" station each, so placement there is trivial.

### Preview and publish

- The preview shows the board with **ghost cards** (dashed outlines). The admin can drag ghost cards around, re-run with a new seed, or publish.
- **Publish** writes the cards, sets the phase to `board_open`, queues a "Your shifts" email to every family, and increments `board_version`.

## Self-placement rounds (alternative mode)

- All cards start in the tray. The admin sets `self_round = 1` and opens the board; each family can place 1 card (rule P5).
- Later the admin raises `self_round`, and so on. Round timing is a manual admin choice, and the app shows "Round 2 opens Saturday" from a settings field.
- After the last round, the admin places any cards still in trays, or emails those families.

## Edge cases

- **Two parents in one family move cards at the same moment.** Row locks make one wait; the second gets a fresh check against the new state.
- **A family's owed count is lowered after cards exist.** The admin sees "Spencer family has 3 cards but owes 2" and removes a card by hand. The app never deletes cards automatically.
- **A shift's time changes after publishing.** Re-validate overlaps for every family in that shift and list conflicts for the admin. Never auto-move.
- **A slot is deleted when it has a card.** Block it, and ask the admin to move the card first.
- **The board is changed by someone else while a parent is dragging.** The drop request carries the `board_version` the browser saw. If the server's version is newer, the server still decides on current data, and the browser refreshes after the response.

## Future options (not in v1)

- **Buy a sub:** a family pays a set amount (the board would set the rate; the regular program's sub is $70) to post a card as "Needs cover," and whoever takes it gets community-service credit.
- **"Needs cover" without a trade:** a card is offered to anyone with a free card. That needs the "tray card" concept or extra shifts, which v1 avoids.
- **Read-only viewer role** for the Site Coordinator and teachers.

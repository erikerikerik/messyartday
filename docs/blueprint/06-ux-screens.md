# 06 UX and screens

Design for a tired parent on a phone at 10 pm. Every action should be one gesture plus one confirmation, and every refusal should say why in one sentence.

## Card anatomy

```
┌──────────────────────────────┐
│ Spencer family (Jordan)   🔒 │  🔒 = locked (default) · ⇄ = open to trade · ⏳ = trade pending
│ Volcano Zone · Front Yard    │
│ Sun 9:30–12:30               │
│ "Can only do mornings"       │  trade note (only when open to trade)
└──────────────────────────────┘
```

| State | Look |
| --- | --- |
| Mine | Solid accent border, a "You" tag |
| Someone else's, locked | Neutral fill with a small padlock icon |
| Someone else's, open to trade | A dashed accent border and the ⇄ icon |
| Trade pending (mine, either side) | An hourglass and a link "1 request" |
| Inside the lock window | Greyed, with "Changes closed" on hover or tap |
| Empty slot | A dotted outline with the word "Open", which turns green while a valid card is dragged over it |
| Understaffed station (snapshot mode) | Column header count in red, e.g. "1 of 2" |

Color is never the only signal: each state also has an icon or text.

## Screens

### 1. Sign in, invite and reset

Email and password, with a "Forgot password?" link. The invite link opens "Set your password" with the family name shown: "You're joining as the Spencer family."

### 2. My shifts (the home page after sign-in)

```
┌─ MAD 2027 ─────────────────────────────── 🔔2  Spencer family ▾ ┐
│ Your shifts (2 of 2 placed)                                     │
│ ┌ Sun 9:30–12:30 · Volcano Zone ┐ [Open to trade ○] [Move]      │
│ ┌ Mon 10:00–1:00 · Cleanup crew ┐ [Open to trade ○] [Move]      │
│                                                                 │
│ Waiting for you                                                 │
│  • Heron family wants to swap their Sun 12:30 Slide Painting    │
│    for your Sun 9:30 Volcano Zone   [Accept] [Move mine…] [No]  │
│                                                                 │
│ [Open the board]   [Timeline]                                   │
└─────────────────────────────────────────────────────────────────┘
```

**Move** opens the board in a "placing card X" mode. Valid empty slots are highlighted, and invalid ones are dimmed with their reason on tap. This is the main path on phones; dragging is a bonus.

### 3. Board (day view)

```
[Fri 4/16] [Sat 4/17] [Sun 4/18] [Mon 4/19] [Extras]      Filters: ☐ Mine ☐ Open slots ☐ Open to trade
─────────────────────────────────────────────────────────────────────────────────────────────
⏱ All day |=====●==================================| 7:00a ─────────────── 6:30p   [Follow now]
─────────────────────────────────────────────────────────────────────────────────────────────
 FRONT YARD                                   BACKYARD                     ASHBURY
 Volcano Zone   Slide Painting  Check-in      Crave the Shave  MAD Kitchen Quest for Mess   Info Table
 ── 9:30–12:30 ──────────────────────────     ── 9:30–12:30 ────────────   ── 10:00–1:00 ───────────
 [Spencer 🔒]   [Heron ⇄]       [Otter 🔒]    [Open]           [Wren 🔒]   [Lynx 🔒]        [Open]
 [Open]                         [Newt 🔒]                      [Open]      [Badger ⇄]
 ── 12:30–3:30 ──────────────────────────     ── 12:30–3:30 ────────────   ── 1:00–4:00 ────────────
 ...
```

- Columns are stations grouped under area headers. Columns scroll sideways on phones, and the area and station names stick to the top.
- In **All day** mode, each column stacks its slots by shift, with the shift time as a divider. In **snapshot** mode, each column shows only slots active at the chosen time, and the header shows "staffed of needed."
- Setup and cleanup crews appear under **General** as one tall column per shift.

### 4. Drop and tap outcomes

| Drop target | What happens |
| --- | --- |
| A valid empty slot | The card moves at once, and a toast says "Moved to Sun 12:30 Slide Painting" with an **Undo** button for 10 seconds (Undo makes the reverse move if it's still valid) |
| An invalid empty slot | The card snaps back and the toast shows the rule message |
| A locked card | A modal shows the locked message, with one button: **OK** |
| An open-to-trade card | A modal shows the trade prompt (wording in `01`), with **Send trade request** and **Cancel** |
| A card or slot inside the lock window | The card snaps back and the lock-window message shows |

The front end calls `check-drop` while hovering (debounced to 150 ms) to color the target, then `move` or `trades` on drop.

### 5. Trade inbox

Incoming and outgoing requests, each showing both cards side by side and its expiry ("expires Thu 9 pm"). Incoming requests have three buttons: **Accept**, **Move mine to an open spot…** (which opens the board in placing mode, limited to valid empty slots), and **Decline**. Outgoing requests have **Cancel**.

### 6. Timeline (also reachable from the board header)

- This is the same component as the board's scrubber, but full screen and read-only. It's meant for the day of the event, on a phone or a tablet at the check-in table.
- The scrubber has a thumb plus tick marks at every shift boundary. Dragging snaps to 15 minutes. Arrow keys step 15 minutes, and Shift + arrow jumps to the next shift boundary.
- **Now** is a red vertical line on the track. With **Follow now** on, the thumb tracks the clock and the view refreshes every minute.
- All the way left is **All day**, which lists every station top to bottom with its stacked slots, full or empty.
- A **Print** button prints the current view.

### 7. Preferences form (phase 2)

One row per shift, with three large toggle buttons: **Prefer**, **OK** and **Can't**. Then an optional "Stations you'd love or skills we should know" text box, the deadline text, and a note: "It doesn't matter when you answer before the deadline; shifts are handed out fairly afterward."

### 8. Admin screens

- **Dashboard:** phase switcher, counts (families, invited, signed in, preferences received, cards placed, open slots, pending trades), and the email queue status.
- **Layout editor:** areas, stations (name, area, `admin_only`, `min_people`, description), shifts (code, label, type, start and end), and a slots grid where each shift-by-station cell takes a number: the slot count.
- **Families:** a table with search, an Import button, an Invite button, per-family cards, and a login-as-viewer preview (read-only, for support).
- **Draft:** a Run button showing the seed, a summary panel, the ghost-card board (drag to edit), Re-run, and Publish.
- **Activity log:** a filterable list, with Undo on admin actions.
- **Print and export.**

## Mobile and accessibility

- Every action works without dragging: the tap → **Move** → tap slot flow, or the keyboard flow of focusing a card, pressing Enter, using arrow keys to pick a slot, and pressing Enter.
- SortableJS needs `delay` and `delayOnTouchOnly` set, so that scrolling the board doesn't start drags.
- Touch targets are at least 44 px. The board stays usable at 360 px wide, with station columns at least 140 px and horizontal scroll.
- Prompts are real `<dialog>` elements with focus trapping. Toasts use an `aria-live="polite"` region.
- No hover-only information: the same text appears on tap.

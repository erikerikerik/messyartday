# 01 Product spec

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| Admin | Aiya only (one account with `role = admin`). She is also a parent in a family. | Everything: set up shifts, stations and slots; import families; run and publish the draft; move any card anywhere; lock and unlock; send invites; export and print. She also uses her own family's cards like any parent. |
| Parent | Every adult email imported for a family. Two parents in a family are two logins that share the same cards. | See the whole board and timeline. Move only their own family's cards. Open or close their cards for trades. Propose, accept or decline trades. Fill in the preference form. |
| Viewer (future, not v1) | Site Coordinator, teachers | Read-only board and timeline. The schema leaves room for it. |

Parents never see other families' emails or phone numbers, only each family's **display name**, for example "Spencer family (Jordan)".

## Phases of the season

The admin moves the app from one phase to the next on a Settings page. Each phase changes what parents can do.

| Phase | What parents see and do | Admin |
| --- | --- | --- |
| 1. Setup | Nothing; the login page says "Shift sign-up opens soon" | Builds shifts, stations and slots; imports families; tests |
| 2. Preferences | Sign in and rate each shift Prefer, OK or Can't, and add station interests and notes. They can change answers until the window closes. Answering first gives no advantage. | Sends invites; watches the response count |
| 3. Draft (closed to parents) | "Shifts are being assigned" | Runs the draft preview, edits by hand, publishes |
| 4. Board open | The card board: see their cards, move to open slots, trade | Can override anything; every change is logged |
| 5. Event week | Same as board open, except shifts inside the lock window show a padlock. The timeline's "Now" marker turns on during event days. | Last-minute moves (only the admin can change locked shifts) |
| 6. Archive | Read-only | Exports, then wipes or archives for next year |

An alternative to phases 2 and 3 is **self-placement rounds**, an admin setting. All cards start in the tray, and the board opens in rounds with caps: round 1 lets each family place one card, round 2 a second, and so on. That's simpler, but the first parents online get the best times. The draft is the default because the coordinator specifically wants to avoid penalizing families who see the email late.

## User stories

### Parent

1. I get an invite email, set my password, and land on **My shifts**: my cards, where they are, times, and any requests waiting for me.
2. On the board I see every station as a column with its slots for each shift. My cards are highlighted. Empty slots are clearly empty.
3. I drag my card, or tap it and then tap **Move**, to an **empty slot**. If the rules allow it, it moves immediately and I see a confirmation. If not, I see why in plain words.
4. I drop my card on a **filled slot**:
   - If that card is **locked**, I see:
     > "That spot belongs to the Spencer family and isn't open to trade. Try an empty spot, or check the board for cards marked Open to trade."
   - If that card is **open to trade**, I see:
     > "The Spencer family is open to trading this spot.
     > You'd give: **Sun 9:30–12:30, Volcano Zone**
     > You'd get: **Sun 12:30–3:30, Slide Painting**
     > They have to accept. Until then, both cards stay where they are.
     > [Send trade request] [Cancel]"
5. I mark one of my cards **Open to trade**, with an optional note like "Can only do mornings." Other families can then propose swaps.
6. When someone proposes a trade for my card, I get an email and an in-app badge. I choose one of:
   - **Accept:** the two cards swap.
   - **Move my card to an open spot instead:** I pick an empty slot, my card goes there, and the other family's card fills the spot I left. They already agreed to that when they sent the request.
   - **Decline:** nothing changes.
7. I can cancel a trade request I sent while it's still pending.
8. Inside the lock window, my card shows a padlock and the text:
   > "This shift starts soon, so changes now go through the coordinator. Find a sub and let the Site Coordinator know."
9. On the **Timeline**, I drag the scrubber to any time and see who should be at each station then. All the way left shows the whole day.

### Admin (Aiya)

1. I import families from the 2027 contact sheet (CSV or XLSX). I map the columns, preview, fix errors and save. See `07`.
2. I set up shifts, stations and slots, or load the 2027 starting layout. See `11`.
3. I send invites in batches. Invites go out through the email queue, and I can see which went out.
4. During the preference window I see who has answered and who hasn't, and I can send reminders.
5. I run the draft preview. I see a summary (shortfalls, families without a cleanup shift, unfilled slots) and a full grid. I can drag cards around in the preview, re-run it with a new random order, or publish.
6. With the board open, I can drag any card anywhere. If I drop onto a filled slot, I choose **Swap** or **Send the other card to its tray**, which notifies that family.
7. I can lock or unlock a shift, a station or the whole board.
8. I see an activity log of every move, trade and admin action, and I can undo admin moves.
9. I print station sign-in sheets and per-shift rosters, and export CSV for the board.

## Timeline scrubber (both roles)

- **Day tabs:** Fri 4/16, Sat 4/17, Sun 4/18, Mon 4/19, plus a tab for **Extras** (test day, at-home jobs).
- **Scrubber:** a horizontal slider from the day's first shift start to its last shift end, in 15-minute steps.
  - **All the way left = "All day":** every station column shows all of its slots for the day, stacked top to bottom by shift. Each slot is either a card (family name) or "Open."
  - **Any other position = a snapshot at that time:** each station column shows only the slots active at that moment, with a header count such as "2 of 2" or "1 of 2" (understaffed shows in red).
  - A **"Now"** marker appears on event days and moves with the clock. A **Follow now** toggle keeps the snapshot on the current time.
- **Station columns** are grouped by area: Front Yard, Backyard, Ashbury, General (setup and cleanup crews).
- **Filters:** "Only my family," "Only open slots," "Only open-to-trade cards."
- **Print this view** gives the station roster for the selected time or the whole day.

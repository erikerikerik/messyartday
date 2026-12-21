# 05 API

JSON over HTTPS. Sessions use a cookie. Every non-GET request needs the `X-CSRF-Token` header, which matches the token in the session. Errors return `{ "error": { "code": "P3_OVERLAP", "message": "You already have a shift then: Sun 10:00–1:00, Quest for Mess." } }` with HTTP 409 for rule failures, 403 for permission errors, and 422 for bad input. The `message` is written for parents and shown as is.

## Auth

The [live server plan](15-live-server.md) specifies the proposed emailed code flow, staff MFA and [restricted volunteer endpoints](15-live-server.md#4-server-routes-and-access-checks). The family board and trade routes below are unavailable to volunteers.

| Method and path | Body | Notes |
| --- | --- | --- |
| POST `/api/auth/request-code` | `{email}` | Generic response. Deliver a short-lived code only to eligible accounts. Bind the challenge to the requesting session. |
| POST `/api/auth/login` | `{email, pin}` | Apply account lockouts before issuing a session |
| POST `/api/auth/logout` | | |
| POST `/api/auth/accept-invite` | `{token}` | Accept a single-use invitation and require sign-in |
| POST `/api/auth/forgot` | `{email}` | Same public response and limits as request-code. Never clears lockouts. |
| GET `/api/me` | | `{user, family, role, phase, csrf}` |

### Account lockouts for live sign-in

Four wrong PINs lock that account for 5 minutes. Four more after it reopens lock it for 1 hour. Each further group of four locks it for 24 hours. Attempts during a lock don’t extend a lock. A successful sign-in resets the count. It also resets after 24 hours without failures while unlocked.

The server must serialize attempts by account ID across devices, use server time and persist the failure count, tier and lock expiry. Check expiry before verifying any PIN, including the correct one. Ignore empty submissions. Unknown addresses must never change another account’s counter. Use generic authentication failures and separate request throttling to limit enumeration and lockout abuse. Record lock events without logging PINs. A resend alone never clears a lock. Use verified recovery for lost access. Existing sessions stay signed in.

The static demo uses a public practice PIN and browser storage. Replace both with server-side verification and unique credentials before live use.

## Board (parents and admin)

| Method and path | Returns or does |
| --- | --- |
| GET `/api/board/version` | `{v}` |
| GET `/api/board?day=2027-04-18` | `{v, day, areas[], stations[], shifts[], slots[], cards[]}`. Cards include `family_display_name`, `open_to_trade`, `trade_note`, `is_mine`, `locked_reason` (if inside the lock window). There are no emails or phones. |
| GET `/api/days` | The days that have shifts, plus `extras` |
| GET `/api/me/cards` | My family's cards (placed and tray), with any pending requests in and out |
| POST `/api/cards/{id}/move` | `{slot_id, seen_v}`: move to an empty slot (rule set P1 to P7) |
| POST `/api/cards/{id}/open` | `{open: true, note}`: open or close it for trades |
| POST `/api/cards/{id}/check-drop` | `{slot_id}`: a dry run for the drop prompt. Returns `{kind: "empty"|"locked"|"tradeable"|"blocked", message, preview}`. It changes nothing. |

## Trades

| Method and path | Body | Does |
| --- | --- | --- |
| POST `/api/trades` | `{from_card_id, to_card_id, message}` | Proposes (swap check, then `pending`), emails the recipient, adds an in-app notification |
| POST `/api/trades/{id}/accept` | | Re-checks, then swaps |
| POST `/api/trades/{id}/relocate` | `{slot_id}` | The recipient moves their card to the empty `slot_id`, and the proposer's card fills the freed slot |
| POST `/api/trades/{id}/decline` | `{message?}` | |
| POST `/api/trades/{id}/cancel` | | Proposer only |
| GET `/api/trades?box=in|out|history` | | |

## Preferences (phase `preferences`)

| Method and path | Body |
| --- | --- |
| GET `/api/preferences` | Shifts to rate, my current ratings, and the deadline text |
| PUT `/api/preferences` | `{ratings: {shift_id: "prefer"|"ok"|"cant"}, station_interest}`. Every non-extra shift needs a rating. |

## Notifications

`GET /api/notifications`, then `POST /api/notifications/read` with `{ids}`.

## Admin only (`role = admin`)

| Area | Endpoints |
| --- | --- |
| Settings and phase | GET/PUT `/api/admin/settings` |
| Layout | CRUD `/api/admin/areas`, `/stations`, `/shifts`, `/slots`; POST `/api/admin/slots/bulk` `{shift_id, station_id, count}` |
| Families and users | CRUD `/api/admin/families`, `/users`; POST `/api/admin/invites` `{user_ids \| "all_pending"}` |
| Import | POST `/api/admin/import/preview` `{rows: [...], mapping}` returns validation; POST `/api/admin/import/commit` `{rows, mapping, mode: "upsert"}` (see `07`) |
| Draft | POST `/api/admin/draft/run` `{seed?}` returns `{draft_run_id, summary}`; GET `/api/admin/draft/{id}`; POST `/api/admin/draft/{id}/move` `{family_id, from_slot_id, to_slot_id}`; POST `/api/admin/draft/{id}/publish` |
| Cards | POST `/api/admin/cards/{id}/move` `{slot_id, on_conflict: "swap" \| "bump", force: true}`; POST `/api/admin/cards` `{family_id}` (add a card to a family's tray); DELETE `/api/admin/cards/{id}` (tray cards only) |
| Locks | POST `/api/admin/shifts/{id}/lock` `{locked}` |
| Audit | GET `/api/admin/audit?since=...`; POST `/api/admin/audit/{id}/undo` |
| Email | GET `/api/admin/email-queue?status=...`; POST `/api/admin/email-queue/{id}/retry` |
| Export | GET `/api/admin/export/board.csv`, `/families.csv`, `/print/station/{id}?day=...`, `/print/shift/{id}` (printable HTML) |
| Preferences status | GET `/api/admin/preferences/status`: who has and hasn't answered |

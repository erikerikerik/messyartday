# 15. Live server plan for volunteer scheduling

**Implementation proposal · December 20, 2026 · No production deployment yet**

Use the [volunteer policy](14-volunteers.md) with a PHP application and one shared MySQL database. Launch the first pilot with a single event on a separate HTTPS host. The public demo stays on mad.silicalayer.ai with fictional records. No production sign-in, import or recovery operation reads demo storage.

## What happens when two people take the last spot?

A volunteer on a phone and a parent on a laptop both see one opening at the welcome table. Each submits a claim. The server checks the current schedule and commits one assignment. The other person gets “That spot just filled. Choose another time.” Their previous shift stays intact. The coordinator sees one occupied spot. The parent sees **Covered** if the volunteer got it. The volunteer never receives the parent’s name or contact details.

## 1. Deployable architecture

| Component | Responsibility |
| --- | --- |
| Browser | Render the signed-in person's permitted data, send requests to the same origin, refresh after a change and on tab focus. Store appearance preferences locally. Keep schedules in memory only. |
| HTTPS web server | Serve public files and route /api/* to a PHP front controller. Expose only the release’s public directory. Disable shared caching and SPA fallback for API and authenticated pages. |
| PHP application | Authenticate, authorize, validate input, run scheduling transactions and return role-specific responses. Use PDO with prepared statements. |
| MySQL 8.4 with InnoDB | Hold accounts, permissions, sessions, lockouts, events, slots, assignments, audit history, notifications and recovery records. Use UTC internally and display the event timezone. |
| Scheduled PHP command | Deliver queued individual mail via authenticated SMTP, retry temporary errors, expire invitations and sessions, and report failed jobs. Run once per minute with a job lease. |
| Backup destination | Store encrypted database backups separately from the web host. Restrict restore access and test restoration on an isolated server. |

**Hosting decision.** Target a supported PHP 8.4 runtime with PDO MySQL, OpenSSL, mbstring, ZIP, XML and CLI access. Require HTTPS, a private configuration directory, scheduled jobs, outbound mail, database transactions and recoverable backups. Check the actual hosting plan against these requirements on staging. If shared hosting lacks a required capability, use managed PHP hosting and a managed MySQL instance. The current static deployment remains independent.

Both a database and a server are required for this live design. Excel and [optional Google Sheets sync](13-google-sheets-sync.md) use the same server rules. Neither is required for sign-in or a claim.

### Release layout

- `public/api/index.php` routes requests. Keep application code, configuration, migrations, logs, recovery data and mail credentials outside the web root.
- `src/Auth` handles invitations, login challenges, sessions and authorization. `src/Scheduling` owns all writes. `src/Volunteer` builds restricted responses. `bin/` contains migration, queue and recovery commands. These are proposed paths.
- Build a separate live release. Replace the export in [api.js](../../public/js/api.js) with a same-origin HTTP client. Replace the direct mock import in [landing.js](../../public/js/landing.js) and the local session logic in [session.js](../../public/js/session.js). Fetch the session from GET /api/me. Derive roles from that response for navigation only.
- Give volunteers a separate entry page and bundle. Exclude the demo roster, mock services, role picker, test clock, reset tools and shared PIN from every live bundle. CI must fail if the live build imports demo code. On API failure, show a retry message and disable writes. Never fall back to a local roster.
- Keep the first deployment on a private staging hostname. Use a separate database, credentials and mail capture service for tests. Set the approved live origin explicitly for invitation links. Never infer it from arbitrary request headers.

## 2. First installation and accounts

1. An operator provisions the database and runs migrations. The installer checks database writes, HTTPS and mail. Generate a short-lived, single-use setup secret from the host console. Require it to start setup so a visitor cannot claim the first account.
2. The installer enters the owner email twice. Require a match after trimming and normalizing. Send a single-use verification link to that mailbox. The confirmation page requires an explicit POST. Only after verification and MFA enrollment does one transaction activate the owner and permanently close setup. Serialize setup with a singleton install row. Never hard-code an owner address.
3. The owner sets the event timezone, dates and coordinator access. Only specifically authorized coordinators can invite volunteers, change eligibility, access contacts or revoke a membership. Require MFA for staff and reauthentication for role changes and restores.
4. Invite one volunteer per email and event. Store a hash of a random invitation token, its purpose, expiry (proposed 48 hours) and use time. Bind it to the intended account, event and role. Reissuing invalidates the prior token. An invite opens a review screen. A POST consumes it once. If a family or privileged membership already exists for that person in this event, pause for owner review. Never silently combine permissions.
5. For parents and volunteers, use an **individual six-digit code emailed on demand**, valid for 10 minutes and usable once. This replaces the public demo PIN. Give the same response to a code request whether the address exists or not. Mail only eligible accounts. Limit requests by account and source, including resend frequency. Store a keyed verifier bound to the challenge and account, with its secret outside the database. Never store raw codes or invite tokens in logs or ordinary mail history. Use an encrypted, expiring mail payload and purge it after delivery or expiry.
6. On success, issue a fresh server session using an opaque Secure, HttpOnly, SameSite cookie. Store only the token digest server-side. Require CSRF protection for writes, rotate sessions after privilege changes and revoke on logout. Proposed session limits are 30 minutes idle and 12 hours absolute. Check active account, membership, event and expiry on every request. Invalidate sessions on removal and at event closure. On shared devices, clear the view on logout and recheck the session before restoring a cached page.

### Account lockouts across devices

Use database time and one pre-created `login_state` row per user. Every code submission locks that row inside a transaction before checking the challenge. This applies to all browsers and IP addresses for that account. A browser countdown is informational.

| Consecutive wrong submissions | Server response |
| --- | --- |
| 1–3 | Record a failure. Keep the current tier. |
| 4 | Lock for 5 minutes and reset the current group count. |
| Next 4 after expiry | Lock for 1 hour. |
| Each subsequent group of 4 | Lock for 24 hours. Cap the duration here. |

Check an existing lock first. During a lock, reject even the correct code without moving the deadline. Invalidate outstanding challenges on lock. A resend, refresh or device change never resets the counter. After expiry, request a fresh code. Empty forms, expired challenges and unknown addresses do not consume another person's attempts. Apply independent request throttles to those cases. A successful login clears the tier and count. Otherwise reset after 24 hours with no failures while unlocked, measured from the later of the last failure and lock expiry.

Commit failed-attempt updates before returning an error. Do not roll them back with the rejected login. Keep existing signed-in sessions active during a login lock. Show the lock deadline only through a verified channel. Public responses must avoid disclosing which addresses exist. Log lock events without secrets and alert staff on repeated long locks. Document a verified recovery process for lost mailbox access.

## 3. Database changes

Extend [03 Data model](03-data-model.md) with numbered migrations. For the first release, use **one school and one active event per installation**. Before opening another season, archive the current event, revoke its memberships and create a fresh event. Never roll permissions forward with a station template.

| Change | Required behavior |
| --- | --- |
| `events` and `event_memberships` | Store event status, timezone, close time and revision. Membership links event, user, role, optional family, status and expiry. Unique (event_id, user_id). Volunteer membership requires a null family. Parent membership requires a family in the same event. |
| `users` | Keep unique normalized email. Move family association and event permissions into memberships. Migrate existing parents and admins before retiring mandatory users.family_id and the two-role enum. Store installation owner separately. A volunteer never needs a fake family. |
| `invites`, `login_challenges`, `login_state`, `sessions` | Persist purpose, expiry, consumption, revocation and account access state. login_state has user_id as primary key, failures, tier, last_failure_at and locked_until. Keep attempt logs separate from the enforcement row. |
| `volunteer_openings` and `slots` | An opening groups explicitly approved slots at one station and shift. Store an opaque public key, reviewed label, area and directions, plus publication state. A slot belongs to at most one opening. Eligible slots remain available to families until claimed. Count actual free slots. Default every new slot to closed for volunteers. |
| `cards` | Keep the existing unique slot constraint. Allow a card to belong to exactly one family or one volunteer membership. Add public assignment key, status, version and acknowledgment revision. A volunteer claim creates a card with no trade flag or family credit. Release clears the slot and closes the card. |
| `assignment_events`, `attendance`, `volunteer_notices` | Record assignment changes, acknowledgments and attendance separately. Address volunteer messages by membership. The existing family notification table requires a family ID. Never put volunteer contacts in family notifications. |
| `request_results`, `audit_log`, `mail_outbox` | Deduplicate writes by membership and request key, record actor, operation, before/after revisions and time, and enqueue delivery within the same transaction. Recheck authorization before returning any stored result. |

Use event-scoped foreign keys on families, stations, shifts, slots, cards, openings and memberships. Reject cross-event references. Add an event-scoped unique key for each public identifier. Enforce the following card constraints in the migration and validate pre-existing rows before changing writers.

```sql
-- Invariants for the revised cards table, not a standalone migration
CHECK ((family_id IS NULL) <> (volunteer_membership_id IS NULL)),
CHECK (volunteer_membership_id IS NULL OR
       (open_to_trade = 0 AND trade_note IS NULL)),
UNIQUE KEY uq_card_slot (slot_id)
```

Retain the existing unique key once. A separate volunteer booking table with its own unique slot key would allow one family and one volunteer to take the same place. Check the referenced membership role in the scheduling service. Update every query that assumes a card has a family, including the draft, swaps, printouts, reports and restore logic.

## 4. Server routes and access checks

The server derives identity and the active event from the session. Accept no client-supplied ownership or role fields. Explicitly allow these volunteer operations and deny all others by default.

| Method and route | Contract |
| --- | --- |
| GET /api/volunteer/openings | Return only eligible, published openings with capacity. Include a public key, reviewed station label, general area, start, end, timezone, available count and revision. |
| GET /api/volunteer/me | Return only the signed-in volunteer’s own contact details, current assignments, check-in instructions, acknowledgment status and private notices. |
| POST /api/volunteer/claims | Accept opening key, expected revision and a unique request key. Return the new personal assignment. |
| POST /api/volunteer/assignments/{key}/move | Require ownership, expected assignment version and a destination opening. Keep the old assignment on failure. |
| POST /api/volunteer/assignments/{key}/release or /ack | Enforce ownership and version on either action. Release is subject to the cutoff. Acknowledgment records the current version only. |
| POST /api/volunteer/contact | Send a private request to the assigned coordinator. Allow an optional owned assignment key. No directory, recipient selection or mass delivery. |

Example response for a single available position, using fictional data.

```json
{
  "opening": "op_7Gm42",
  "label": "Welcome table",
  "area": "Front entrance",
  "startsAt": "2027-04-18T09:30:00-07:00",
  "endsAt": "2027-04-18T12:30:00-07:00",
  "timeZone": "America/Los_Angeles",
  "available": 1,
  "revision": 17
}
```

Build these responses from explicit SQL columns and reviewed text. Never serialize general family objects. Exclude names of other people, child details, class times, contact links, notes, trade history and internal IDs. Deny access to the ordinary board and version feed, committee, search, admin, print rosters, workbook, Sheets, recovery and audit APIs. A personal print view uses only the volunteer response. Families see volunteer positions as **Covered** with no profile or trade action.

Add staff-only routes under `/api/admin/volunteers` for invitations, approval, revocation and private follow-up. Add `/api/admin/volunteer-openings` for selecting eligible positions and reviewing labels. Revocation must invalidate access immediately and flag active assignments for reassignment. Keep them covered until a coordinator resolves them. Never add contact details to the general workbook or Sheets feed.

## 5. Atomic scheduling

For this small event, favor correctness over parallel writes. Use a single InnoDB event row as the write lock. All scheduling writers, including family and staff actions, drafts, imports, membership revocations and recovery, must follow this order.

1. Begin a transaction. Lock the event row using `SELECT ... FOR UPDATE`. Re-read membership and permissions under lock. Check the request key. Return a prior result only for the same actor and identical operation. Reject key reuse with a different payload.
2. Lock affected assignment and slot rows in ascending ID order. Read current values after acquiring locks. Check versions, publication, remaining capacity, active membership, eligibility, manual locks, the 72-hour cutoff and overlapping assignments. For moves, exclude the original card from the overlap check. Check both source and destination cutoffs.
3. Pick a free eligible slot deterministically. Insert the volunteer card or update its slot in place. A successful move clears acknowledgment. A release reopens the spot. Family trades and draft placement must skip occupied volunteer spots. Keep family credits unchanged.
4. Increment affected revisions and the board version. Insert the audit event, request result and pending notices. Commit. Deliver email outside the transaction. Refresh open views on focus and by periodic polling of their permitted endpoints.
5. Roll back on failure. For stale or unavailable positions, return HTTP 409 with a neutral message and refresh openings. Retry transient deadlocks a bounded number of times with the same key. Never reveal who took a position.

Proposed database outage behavior is to pause sign-ups, preserve the last committed schedule and show a retry message. Do not accept offline changes into local storage. If email fails, keep committed assignments, display a delivery warning to staff and retry queued notices. If a station closes, show affected commitments to the coordinator before applying the change.

## 6. Rollout and proof

| Milestone | Required demonstration |
| --- | --- |
| 1. Hosting and identity | Provision staging, run migrations, verify the first owner, activate an invited volunteer, and confirm a lock on a phone blocks a laptop. Reboots and resends preserve the deadline. |
| 2. Read-only volunteer view | Publish two fictional openings. Inspect the volunteer response, HTML, browser storage, print view and notices for unique test contact and child details. None may appear. Confirm revoked and expired sessions lose access. |
| 3. Shared scheduling | Submit simultaneous claims from separate sessions for the last spot. Prove one winner, one conflict, safe retries, preserved old assignments after failed moves and correct cutoff behavior. Test concurrent claims for overlapping shifts by one user. |
| 4. Coordinator operations | Exercise station changes, attendance, reminders, volunteer removal, draft publishing, spreadsheet import and undo. Confirm protected assignments survive and family credits stay unchanged. |
| 5. Recovery rehearsal | Restore an encrypted backup to an isolated database, disable outbound mail, invalidate restored sessions and tokens, reconcile newer commits and compare slot counts before reopening. |
| 6. Pilot | Use one approved station with a coordinator and a few invited helpers. Review results with ECPC before expanding. |

**Proposed operating targets.** Take daily backups and maintain point-in-time recovery with a target of at most 15 minutes of lost changes and a two-hour restore. Confirm the host supports these targets during staging. Retain 30 days of encrypted backups subject to ECPC approval. Keep upload snapshots and undo history in the database. Undo through a new audited transaction that refuses to overwrite later edits. Monitor failed jobs, delivery errors, repeated lockouts and backup age.

**Rollback.** Disable new volunteer claims with a server feature flag. Keep existing commitments visible to authorized staff. Roll back application code only to a schema-compatible release. Keep the live database authoritative and never redirect live users to the demo. Before launch, assign an owner for support, approve how long to retain volunteer records and agree on a day-of-event fallback using a private coordinator roster.

## References

- [Existing API](05-api.md), [volunteer access policy](14-volunteers.md) and [Google Sheets sync](13-google-sheets-sync.md)
- [MySQL locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)
- OWASP guidance on [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) and [recovery](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

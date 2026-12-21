# Volunteer access for Messy Art Day

See the [live server implementation plan](15-live-server.md) for database changes, request handling, hosting and the rollout checklist.

**Proposed scope · December 20, 2026 · No live volunteer access yet**

Invite alumni, relatives and community helpers to fill specific openings without giving them access to the family directory. Use **Volunteer** in the interface. Internally, treat this as a restricted, low-trust role for one event.

## What a volunteer sees

For example, an invited volunteer opens the event link on their phone and sees **Welcome table · Sunday, April 18 · 9:30 am to 12:30 pm · 1 opening**. They tap **Take this shift**, review the time and confirm. The card moves to **My shifts**. It shows their check-in location and a **Contact coordinator** action. Nobody else's identity appears.

Keep the same Playful and Calm options. Give volunteers a short guide of their own. The only navigation they need is My shifts, Open shifts, Help and Sign out.

| Volunteer task | Proposed behavior |
| --- | --- |
| Find a shift | Show only open, published positions the coordinator has approved for volunteers. Filter by day and time. Hide filled and restricted positions. |
| Claim a spot | Confirm one opening at a time. Check availability and overlapping shifts again when saving. If someone took it, show “That spot just filled. Choose another time.” |
| Review an assignment | Show their own station, time, approved directions, status and changes. Track “I’ve seen my shifts” separately from attendance. Ask again after a move. |
| Change plans | Before the existing 72-hour cutoff, move to an eligible opening or release a shift after confirmation. Save a move in one transaction so a failed move keeps the original spot. Notify the coordinator of a release. |
| Get help | Inside the cutoff, send a change request to the coordinator and keep coverage in place until resolved. No direct swaps, family messages or contact searches. |

## Coordinator workflow

1. **Choose eligible positions.** All stations start closed to outside volunteers. Enable selected shifts and specify how many spots volunteers may fill. Start with setup or a welcome table. Keep duties involving children, records, money or keys restricted unless ECPC explicitly approves them. An invitation grants scheduling access only.
2. **Invite one person.** Enter a display name and email. Require a verified, single-use, expiring invitation bound to that address and event. Offer a separate request form later if ECPC wants public recruiting. A request alone grants no access.
3. **Track coverage.** Show volunteer counts alongside family staffing in Admin. Distinguish invited, signed in, acknowledged, changed since acknowledgment and checked in. Give the coordinator a list of open spots and outstanding change requests. Keep contact and reminder controls restricted to authorized coordinators.
4. **Handle a change.** If a station closes, warn about existing assignments before saving. Notify affected volunteers privately and flag them for reassignment. If access is revoked, end sessions immediately and flag any remaining commitments for coordinator review.
5. **Close the event.** Expire access after the last cleanup shift. Never copy people, permissions or invitations into next year’s template. Agree on a retention period with ECPC before collecting real information.

## Privacy boundary

| Information or action | Volunteer access |
| --- | --- |
| Own name, email, assignments, acknowledgment and notices | Own records only |
| Other volunteers or families | No roster, names, initials, avatars, family IDs, phone numbers, email addresses or profile links |
| Children | No names, classroom or AM/PM membership, relationships, photos or notes from family records |
| Staffing | Available opening count only. No list of who is working, attendance, swap offers, notes or sign-in history |
| Committee and admin | No jobs, role holders, viewers, activity, audit history, imports, backups, exports, roster printouts or Google Sheets |
| Personal schedule | Allow printing only their own sanitized schedule. Send individual reminders with no other recipients visible. |

In the family view, show a volunteer-filled place as **Covered** with no contact details or trade action. Only authorized coordinators see the volunteer roster. A volunteer never becomes a family member, committee viewer or admin through an email match, shared link, import or role switch. If an invited email already belongs to a parent, pause for coordinator review. Keep the two permission sets separate.

## Implementation boundaries

The [demo API](../../public/js/api.mock.js) currently builds board cards with a nested family object containing child, session and parent data. The [board UI](../../public/js/app.js) renders phone and email links. The demo also stores data locally and offers **View as**. These are useful for fictional walkthroughs. They cannot protect real records.

- **Server first.** Require real authentication, the [account lockout rules](05-api.md#account-lockouts-for-live-sign-in) and server-side authorization for every request. Use the authenticated account and event to determine access. Deny access by default. Remove demo controls, shared PINs and seed data from live builds. Follow the [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- **Separate responses.** Provide volunteer endpoints below. Build responses from explicitly permitted fields. Never send the family board and hide parts of it with CSS. Restrict the existing board, version feed, trades, family, committee, print and admin endpoints to their existing authorized audiences. Serve personal responses with private, no-store caching and clear account-specific state on sign-out.
- **Prevent accidental disclosure.** Use coordinator-reviewed volunteer labels and directions, separate from internal titles, free-text notes, attachments and links. Apply the same limits to search, notifications, calendars, error messages, page source, browser storage and accessibility labels. No private data in URLs or analytics. Allow contact through the site or a designated event mailbox.
- **Shared capacity.** Store event membership and volunteer assignments independently of family cards. Use a single occupancy constraint for each physical spot across both types. The family draft, manual moves, trades, imports and recovery must respect volunteer occupancy. A volunteer contributes to staffing without earning or changing family shift credits. Reject changes that would silently displace someone.
- **Spreadsheets.** Keep volunteer contacts out of the existing workbook and [Google Sheets sync](13-google-sheets-sync.md). Display only anonymous coverage where needed. Imports cannot create volunteer access or change eligibility. Consider a separate coordinator-only export later.

### Proposed volunteer API

| Route | Allowed data or action |
| --- | --- |
| GET /api/volunteer/openings | Public opening key, approved station label, start and end with timezone, area and available count |
| GET /api/volunteer/me | Own profile and shifts, approved check-in details, current acknowledgment and private notifications |
| POST /api/volunteer/claims | Claim an eligible opening for the signed-in volunteer. Recheck capacity, overlap, cutoff and event membership atomically. Make retries safe. |
| POST /api/volunteer/assignments/{id}/move, /release, /ack | Own assignment only. Check current assignment version and relevant cutoff before committing. |
| POST /api/volunteer/contact | Route a question or late change request to a coordinator. No recipient lookup or arbitrary destination. |

## Delivery and acceptance

**First, a fictional walkthrough.** Show invitation, open spots, claim, move, release and acknowledgment. Use a separate fixture containing no family records. Label the walkthrough as practice. Keep the current public demo free of real data.

**Then, a private pilot.** Use verified invitations and server-side permissions. Have a coordinator test one approved station with a few invited helpers. Keep public registration, direct trading and spreadsheet editing outside the pilot.

Before using real records, verify all of the following with synthetic data.

- [ ] Place distinctive test names, email addresses, phone numbers and child details in family records and notes. Confirm none appear in volunteer responses, HTML, client storage, logs visible to volunteers, printed output or messages.
- [ ] Check that a second volunteer cannot read or change the first volunteer’s assignments. Verify that direct links to family, committee, export and admin screens disclose nothing.
- [ ] Race a family and a volunteer for the final opening. Exactly one succeeds. Retrying a claim creates no duplicate. A failed move preserves the original assignment.
- [ ] Confirm that an overlap, a locked shift, a station closure and a spreadsheet restore each preserve valid coverage and notify only the appropriate people.
- [ ] Revoke access during a session, then test refresh, back navigation and a shared device. Confirm an expired invitation cannot be reused and that next year starts with no volunteer permissions.
- [ ] Confirm that neither a volunteer assignment nor its release changes any family’s required or completed shift count. Test both themes on a phone.

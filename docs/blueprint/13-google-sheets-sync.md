# Google Sheets sync for Messy Art Day

**Proposed for the production site · December 19, 2026 · Not enabled in the demo**

The coordinator should be able to open one private Google Sheet, filter for overdue jobs, see who owns them and update the next steps. Families should see approved changes on the website without needing a Google account.

**MySQL holds the official record.** Google Sheets is an optional way to review and submit changes. If Google is unavailable, the website still accepts sign-ups and trades. The existing Excel download and preview-based import remain available.

## A coordinator's first morning

1. Open **Admin → Google Sheets**. Check the last successful sync and any rows that need attention.
2. In **Committee jobs**, filter **Follow up** to **Overdue**, **Stuck** or **Unassigned**. Find the family and contact details in **Committee families** if contact sharing is enabled.
3. Enter a new value in a shaded **Proposed** column. For example, change the next step for “Pick up paint” to “Confirm pickup with the store.” The adjacent **Current** column shows what families can see on the site.
4. Choose **Submit** for the edited rows. Wait for the next scheduled check or click **Sync now** on the site. The target is a check every five minutes under normal conditions. The page shows when the last run actually finished.
5. A valid, routine change updates the site and the Current column. Changes that need a decision appear in **Review changes**. Filter **Sync status** to see the exceptions.

**Example conflict.** A coordinator proposes Friday for pickup while another organizer moves the same deadline to Saturday on the site. The job keeps Saturday until a reviewer sees the previous date and both alternatives. The reviewer can keep Saturday, accept Friday or choose a third date. Other jobs continue syncing.

## What the Sheet can change

Start with the eight familiar [workbook tabs](../../README.md#spreadsheet-recovery-and-committee-review). The connected workbook gets extra controls. Uploading an ordinary Excel file still uses the existing Families and Stations preview.

| Tab | What coordinators see | Proposed editing rules |
| --- | --- | --- |
| Read me | Season, last successful sync, counts, instructions and link to review | Site-managed |
| Committee jobs | Job, role, owners, status, deadline, current state, next step, checklist and outcome | First enable status, current state, next step and outcome. Review deadline, assignment, dropped-job and bulk changes on the site. |
| Committee families | One row per family and job, follow-up flags, optional parent contacts | Derived from jobs and roles. Edit the assignment once on the job or role. |
| Committee roles | Role holders and vacancies | Review proposed changes to role holders. A committee role never grants admin access. |
| Families | Family ID, display name, session, shifts owed and approved contact fields | Review roster changes, including a before-and-after view of any displaced shifts. |
| Stations | Station, location, times, staffing and capacity | Review changes with a list of affected families and existing bookings. |
| Board | Current placements and openings | View only. Claim, move, lock and trade on the site. |
| Sign-ins | Aggregate progress by default | View only. Keep individual login history on the site. |

Use dropdowns for status, dates and assignments. Show a readable family label alongside its stable ID. Store dates as YYYY-MM-DD in the event's time zone. Highlight overdue work with text as well as color. Provide filter views for **Needs a call**, **Due soon**, **Vacant roles** and **Sync problems**. No email or text is sent merely because someone filters or edits a sheet.

### What the status means

| Sync status | What to do |
| --- | --- |
| Synced | The site accepted the change and the Sheet reflects it. |
| Pending | A proposal is waiting for processing or confirmation. |
| Review | Open the site to approve a sensitive change or batch. |
| Conflict | Compare the original, website and proposed values. |
| Invalid | Correct the highlighted value. Show the reason in plain language. |
| Paused | Check the connection or ask the owner to reconnect. Continue using the website. |

Show status, last processed time and a short explanation beside each row. The website is the reliable place to check connection health when Google cannot be reached.

## One-time setup and annual handoff

1. The verified site owner enables the integration. The installer checks for a working database, HTTPS, scheduled jobs, outbound Google API access and secure credential storage. Skipping this step leaves the site fully usable.
2. An authorized school account connects through Google OAuth. Use a server-side callback, validate the OAuth state and request offline access with the narrow `drive.file` scope. Create a **new private workbook for this season**. Leave existing ECPC files and the historical task list untouched.
3. Show the account, event, destination file, viewer/editor list and exact fields that will leave the site. Start with fictional data and a read-only preview. The owner checks totals and approves the first real publication.
4. Grant editing only to designated coordinators. The owner chooses which routine fields can sync automatically. Require site approval for everything else. Keep the connection off if access cannot be verified.
5. At handoff, pause writes, resolve pending items, export a final copy and review outgoing volunteers' access. Reconnect under the incoming authorized account if necessary. Create a fresh season file. Carry forward templates only, with no prior roster or credentials.

**Privacy boundary.** Everyone who can open a workbook must be allowed to see every included field. Protected ranges reduce accidental edits. They do not hide information. Default to family display names. Put parent contact details in a separate restricted file if the audience differs, and require explicit owner approval before exporting them. Exclude child names, private notes, login codes, passwords, tokens and raw sign-in logs. Disable public links. Pause outbound data and incoming edits on unexpected sharing changes or unverifiable access.

## How synchronization works

```mermaid
flowchart TD
    A[Family website] --> B[PHP application]
    B <--> C[(MySQL)]
    C --> D[Pending site updates]
    D --> E[Scheduled sync]
    E --> F[Private Google Sheet]
    F --> G[Read proposals]
    G --> H{Safe to apply?}
    H -->|Yes| B
    H -->|Review| I[Coordinator approval]
    I --> B
    H -->|Invalid| J[Explain on row]
    C --> K[Recovery points]
```

Build on [the hosting plan](04-architecture-dreamhost.md), [the database schema](03-data-model.md), [the API](05-api.md) and [the import workflow](07-import-export.md). Keep Google credentials and all Google API calls on the server. The browser continues using the application API.

### Keep edits separate from published values

- Give every editable entity an immutable ID and increasing revision. Bind each connection to a site, season, spreadsheet ID, numeric tab IDs and schema version. A row number, email or family name is never an identity.
- Protect IDs, Current values and result columns. Only write to site-managed columns. Never rewrite a full tab over editable cells. Keep proposed values intact after processing and record the accepted input fingerprint so the same value does not replay. Each proposal carries the revision the coordinator reviewed. Use a protected baseline reference and an explicit **Submit** action to capture that revision with the proposal. If the revision cannot be established, send the proposal to review. A blank proposal means no change. Clearing a field requires an explicit **Clear** action.
- Use a Submit checkbox per row in the pilot. Freeze the published baseline for any row with draft values. If publishing and a user edit overlap, treat ambiguous edits as conflicts and show the current site value for confirmation. Keep a baseline for each editable field. Check for pending proposals before publishing newer site values. If a newer website value conflicts, preserve the proposal and its original baseline for review. Re-read affected IDs and proposal values before applying. If they changed during the run, retry from a fresh read.
- Disallow structural sorting on managed ranges. Provide filter views instead. A missing row means **missing from Sheet**, never **delete from website**. Rebuild it from the site after review. Duplicate IDs, unexpected tabs, missing columns or a mismatched season pause the affected import. Require a deliberate site action for deletion.
- Expose an **Add job request** area for new items in a later release. An approved request receives its ID from the site. Pasting a row with a blank ID never creates a family or assignment automatically.

### Run a bounded job every five minutes

1. Have `bin/cron.php` run a bounded sync task independently of email and trade expiry. **Sync now** queues the same work. Take one expiring lock per connection. Skip overlapping runs and resume from the last confirmed checkpoint.
2. Verify the file, permissions, schema and season. Read ranges in batches. Check formulas, field types, lengths, allowed statuses, dates and referenced IDs before accepting proposals. Reject formulas in editable cells. Write user-entered text as literal values with the Sheets API's `RAW` option.
3. Compare the last accepted baseline, current database value and proposed value. If only the site changed, publish it. If only the Sheet changed, validate and apply or queue review. If both agree, acknowledge once. If different fields changed, merge independently. If the same field diverged, hold it for review.
4. Route every accepted change through the same PHP business rules as the website. Recheck permissions and the expected database revision inside the transaction. Group dependent edits together. If any item in a dependent group fails, reject that group without blocking unrelated work.
5. Commit the recovery record, validated changes, audit entries and a queue of outbound updates in one database transaction. A failed backup or write cancels that transaction. Never hold a database lock while calling Google.
6. Publish confirmed values and statuses in batches. Verify the affected rows before marking them synced. If Google times out after a successful write, compare the current value and operation ID before retrying. A retry must not duplicate a job, assignment or notification.
7. Record the run summary and surface unresolved items in Admin. Use scheduled reconciliation even if an optional Apps Script trigger is added later. Sheet edits made through the API do not fire Apps Script edit triggers.

**Who made the change?** A scheduled read does not prove which person typed a cell. Record the source workbook, row ID, timestamp, connection and authenticated site approver. Never attribute a spreadsheet edit to the OAuth account owner by default. If individual attribution is required, require signed-in site approval.

### Minimum production additions

| Component | Responsibility |
| --- | --- |
| Committee data | Persist jobs, roles, role holders, named families and checklist items with stable IDs. The demo currently stores them in browser data. |
| `sync_connections` | Season, file and tab IDs, credential reference, allowed fields, sharing policy, enabled state and last success |
| `sync_baselines` | Record ID, published revision, comparable prior values and acknowledged proposal fingerprints |
| `sync_runs` and `sync_changes` | Run counts, unique operation keys, source, expected revision, proposed changes, decisions and errors |
| `sync_outbox` | Committed changes waiting for Google, retry time and delivery confirmation |
| Recovery records | Before and after values for each affected record, linked to the run and audit log |

Use unique keys for the connection, entity type, entity ID, base revision and normalized proposal. Store secrets encrypted outside the public web root, with the encryption key separate from the database. Keep raw contact values out of operational logs. Protect review and recovery records like the underlying roster. Apply existing session and CSRF checks to every administrative action.

## Recovery and failure handling

**Proposed defaults for the pilot.** Require review for any paste affecting more than ten records, every assignment or roster change, every deletion request and anything affecting a booked shift. Show the affected families, dates and counts before approval. Review batches must still match the latest revisions when approved.

| Situation | Expected behavior |
| --- | --- |
| A coordinator deletes 50 rows | Keep all 50 records on the site. Pause affected rows, explain the mismatch and offer to restore the Sheet. |
| A deadline changes in both places | Show both versions plus the original. Offer **Keep site**, **Use Sheet** or **Edit value**. |
| Google is unavailable or rate-limited | Keep site operations running. Queue writes, retry with exponential backoff and jitter, and show a stale-data warning after two missed checks. |
| Permission is revoked or the file disappears | Pause the connection, alert the owner and require verification before reconnecting. Never silently create a replacement file. |
| An approved import was wrong | Preview a reversal. Restore unchanged records and send later edits to conflict review. Write the reversal as a new audited change and sync it back. |
| The same bad proposal is still in the Sheet | Mark it handled during reversal. Do not reapply it until a coordinator explicitly submits a new proposal. |

In **Admin → Sync history**, show real date and time, source, reviewer, affected records, changes, skips, failures and recovery availability. Offer **Pause**, **Preview undo**, **Retry failed rows** and **Disconnect**. Pausing stops both directions without discarding pending changes. Disconnecting revokes stored authorization and stops scheduled work. Explain separately what happens to the Google file and its copies.

Use the [backup plan](09-security-privacy.md) for disaster recovery. Keep encrypted run-level recovery data for a proposed 14 days, test restoration and keep a separate off-server backup. Season wipe must also clear sync queues, baselines, sensitive history and connected-file data under the school's retention policy. Warn that downloaded copies require separate handling.

## Rollout and acceptance

| Stage | Deliverable | Ready to advance when |
| --- | --- | --- |
| 0. Production foundation | Authenticated PHP API, MySQL, committee persistence, version checks and backups | Two browsers see the same changes. Simultaneous claims cannot take one slot twice. A restore drill passes. |
| 1. Read-only pilot | Private Sheet with fictional data and status dashboard | All job IDs, family links and vacancies match the site, including shared roles. No restricted fields appear. |
| 2. Limited two-way pilot | Routine job updates, review queue and undo | Two coordinators test an edit, a conflict, a repeat delivery, a 50-row deletion, lost access and recovery. No silent data loss or duplicate notifications. |
| 3. Reviewed administration | Deadlines, roles, family and station proposals | The coordinator can preview the effect on families, approve a batch and reverse it without losing later edits. |
| 4. Event readiness | Outage drill, handoff guide and fallback workbook | The school can pause sync, operate the event, reconnect and reconcile safely. |

**Recommended first release:** publish committee information one way, then enable only status, current state, next step and outcome after the pilot passes. Keep shift claims and trades on the website. Default to review-only during event weekend until the coordinator explicitly opts in.

## Google implementation references

- [Sheets API scopes](https://developers.google.com/workspace/sheets/api/scopes) and [server-side OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Read and write values](https://developers.google.com/workspace/sheets/api/guides/values), [literal input mode](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption) and [usage limits](https://developers.google.com/workspace/sheets/api/limits)
- [Apps Script trigger restrictions](https://developers.google.com/apps-script/guides/triggers/installable) and [protected sheet limitations](https://support.google.com/docs/answer/1218656?hl=en)

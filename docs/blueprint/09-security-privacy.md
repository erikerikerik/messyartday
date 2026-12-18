# 09 Security and privacy

This app holds preschool families' names, children's first names, emails and phone numbers, so treat it accordingly.

## Accounts

- There's **no self-registration**. Only emails the admin imported can get an account.
- **Invites:**
  - The token is 32 random bytes (`random_bytes`), shown only in the email link. Only its SHA-256 hash is stored.
  - It expires after 14 days, is single use, and can be re-sent by the admin.
- **Passwords:**
  - Stored with `password_hash(PASSWORD_DEFAULT)` and checked with `password_verify`; rehash when needed.
  - Minimum length 10. No other complexity rules, and passkeys aren't needed for v1.
  - Check against a small list of very common passwords bundled with the app.
- **Reset:** same token pattern as invites, expiring after 1 hour. `forgot` always answers 200, so it never reveals which emails exist.
- **Login rate limit:** after 5 failed attempts per email in 15 minutes, or 20 per IP in 15 minutes, answer "Too many tries, wait 15 minutes." Record every attempt in `login_attempts`; cron purges rows older than 30 days.
- **Admin:** exactly one user with `role = admin` (Aiya). Changing the admin needs a CLI script run over SSH (`php bin/set-admin.php email@...`), not a web form, so a stolen parent session can never escalate.

## Sessions and requests

- PHP sessions stored on disk in `storage/sessions/`, outside the web root.
- Cookies: `Secure`, `HttpOnly` and `SameSite=Lax`. Regenerate the session ID at login. Sessions time out after 30 days idle, or 12 hours for the admin.
- CSRF: a per-session token, checked on every POST, PUT and DELETE.
- Every query uses PDO prepared statements, with no string-built SQL.
- Output is escaped everywhere. Family names are user-supplied, so the front end renders them with `textContent`, never `innerHTML`.
- Content Security Policy: `default-src 'self'`, with no inline scripts. Libraries are served from the app, not a CDN.
- HTTPS only, through DreamHost's free Let's Encrypt certificate, with HSTS once the certificate is confirmed working.

## Privacy

- **Parents see:** display names and shifts for all families, plus their own family's full details.
- **Parents never see:** other families' emails, phone numbers, children's full names, notes, preferences or login activity.
- **Display names:** default to "<Last name> family (<child first name>)", which matches how the 2026 schedule named families. The admin can edit any display name, for example to drop the child's name if a family asks.
- **Exports with contact details:** admin only.
- **Retention:** after the event (phase `archive`), the admin can export, then run "Wipe season." That deletes users, families, preferences, trades, notifications and the email queue, keeping only anonymous counts.
- The 2027 task-list spreadsheet in Drive holds shared logins in plain text. Don't put any of those passwords into this app or its config. Give the app its own credentials (database user, SMTP mailbox) and store them only in `config/config.php` on the server.

## Backups and recovery

- Nightly gzip `mysqldump` to `storage/backups/`, keeping 14 days. Weekly, the admin downloads one, or Strat sets up an off-server copy.
- DreamHost's own backups are a second layer, not the plan.
- `bin/restore.php file.sql.gz` restores to staging first.

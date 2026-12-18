# 04 Architecture on DreamHost

## What DreamHost shared hosting allows, and what that means here

Checked against DreamHost's help pages in December 2026. Confirm the plan type with ECPC: a VPS relaxes every limit below.

| Constraint | Source | Design consequence |
| --- | --- | --- |
| PHP and any PHP framework installable without sudo; `exec` available | help.dreamhost.com/hc/en-us/articles/217141627 | Server code is PHP 8.2+. Pick the newest PHP 8.x in the panel. |
| Passenger is "not supported on DreamHost servers"; Node.js only on Managed VPS and Dedicated | same article | No Node or Python app server. Front-end libraries are plain files with **no build step on the server**. If Strat wants a bundler, it runs on Strat's machine, and only the built files are uploaded. |
| Websockets: only on Managed VPS or Dedicated | same article | No push. The browser **polls** `GET /api/board/version` every 10 seconds while the tab is visible, and every 60 seconds when hidden. |
| Redis and memcached need VPS, Dedicated or DreamCompute | same article | No cache server. Use PHP sessions on disk (the default) and MySQL for everything else. |
| MySQL runs on a separate shared database server, 3 GB cap per database | help.dreamhost.com/hc/en-us/articles/34357904873108, dreamhost.com/legal/unlimited-policy-legacy | Connect to the panel's MySQL hostname, not `localhost`. Size is a non-issue. Use InnoDB. |
| Cron and SSH are available on shared hosting (DreamPress users need a shell user for cron) | dreamhost.com/hosting/shared, help.dreamhost.com/hc/en-us/articles/214581728 | One cron entry every 5 minutes runs `bin/cron.php`: the email queue, trade expiry, reminders and a nightly backup. |
| Email from a mailbox via authenticated SMTP: 100 recipients an hour; PHP scripts: 200 an hour per server; going over blocks the address for at least an hour, and repeats can block it permanently | help.dreamhost.com/hc/en-us/articles/215730437 | All email goes through `email_queue`. Cron sends at most **90 recipients an hour** (a setting) through authenticated SMTP with PHPMailer. Trade and password emails get priority. Everything also appears in-app. |
| Memory-heavy apps aren't recommended on shared hosting | help.dreamhost.com/hc/en-us/articles/217141627 | XLSX import is parsed **in the browser** (SheetJS), not with PhpSpreadsheet on the server. Keep every request small. |
| Free Let's Encrypt SSL | DreamHost panel | HTTPS only; HSTS after launch. |

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Server | PHP 8.2+, no framework, with a small router (one `index.php` front controller and a route table) and PDO. Or Slim 4 if Strat prefers a micro-framework; both run fine on shared hosting. | Fewest moving parts for a volunteer-run app; easy to hand off |
| Database | MySQL (InnoDB) through PDO with prepared statements | DreamHost's shared MySQL |
| Mail | PHPMailer over SMTP (port 587, STARTTLS) using a DreamHost mailbox | Authenticated SMTP gets the clearest limits |
| Front end | Plain JavaScript ES modules and hand-written CSS. **SortableJS** for drag and drop (touch-friendly). **SheetJS** (xlsx) for CSV and XLSX parsing in the browser. Both are vendored into `public/vendor/`, with no CDN dependency at the event. | No build step, works on phones |
| Dependencies | Composer, run locally or through `php composer.phar` over SSH. Commit `vendor/` if Composer isn't available on the server. | Shared hosting has no root access, so everything installs as the site user |

## Folder layout on the server

```
/home/<user>/
  madshifts/                      # app code, OUTSIDE the web root
    src/                          # PHP classes: Db, Auth, Rules, Trades, Draft, Mailer, Import, ...
    routes.php
    config/config.php             # DB, SMTP and app secrets (chmod 600; never in git)
    migrations/001_init.sql ...
    bin/migrate.php  bin/cron.php  bin/backup.php  bin/seed_demo.php
    storage/sessions/ storage/backups/ storage/logs/
    vendor/                       # PHPMailer (Composer)
  shifts.ecpckids.com/            # the domain's web directory, set in the panel ("Web directory")
    index.php                     # requires ../madshifts/bootstrap.php, then dispatches
    .htaccess                     # rewrite everything that isn't a file to index.php; deny dotfiles
    assets/ (css, js, icons)
    vendor/ (sortable.min.js, xlsx.full.min.js)
```

In the DreamHost panel, set the domain's web directory to `shifts.ecpckids.com`, or point it at a `public/` folder if Strat prefers that layout. Apache with `.htaccess` is what shared hosting runs.

## How a move works

```
Browser                          PHP (POST /api/cards/{id}/move)            MySQL
  drag card C onto slot S  ──▶  check session + CSRF
                                BEGIN
                                SELECT card C ... FOR UPDATE ─────────────▶ row lock
                                SELECT slot S, its card ... FOR UPDATE ───▶ row lock
                                load family's other cards + shift times
                                Rules::placement(C, S) ── fail ─▶ ROLLBACK, 409 {code, message}
                                UPDATE cards SET slot_id = S, version = version + 1
                                close pending trades touching C (superseded)
                                INSERT audit_log; UPDATE settings board_version + 1
                                COMMIT
  ◀── 200 {board_version, changed cards} ─┘
  other browsers' next poll sees the new board_version and re-fetch that day
```

Always lock rows in the same order (cards by id ascending, then slots by id) to avoid deadlocks. On a deadlock error (MySQL 1213), retry the transaction once.

## Polling

- `GET /api/board/version` returns `{ "v": 1234 }`. It's tiny and cheap: one indexed row.
- When `v` changes, the client calls `GET /api/board?day=YYYY-MM-DD` and re-renders that day.
- Pause polling when `document.hidden`. Back off to 60 seconds after 10 minutes of no interaction.
- With about 60 families and maybe 20 browsers open at peak, that's about 2 requests a second. That's fine for shared hosting.

## Cron (`bin/cron.php`, every 5 minutes)

1. **Email queue:** send up to `floor(email_per_hour / 12)` queued emails (default 7 every 5 minutes, about 84 an hour), highest priority first. Record each send. On an SMTP quota error, stop and set `email_paused_until = now + 65 minutes`.
2. **Trade expiry:** pending requests past `expires_at`, or whose shift has entered the lock window, become `expired`; notify the proposer.
3. **Reminders (optional):** 7 days and 2 days before each shift, queue "You're on Volcano Zone, Sun 9:30" to that family (low priority).
4. **Nightly at 3:00 am:** `bin/backup.php` writes a gzip `mysqldump` (through `exec`) to `storage/backups/`, keeping 14 copies, and also writes a CSV export of the board.

Each run is protected by a lock file, so two runs never overlap.

## Deploys

- Code lives in a private Git repo. Deploy with `git pull` over SSH, or SFTP for people who prefer it. After deploy, run `php bin/migrate.php`.
- Keep `config/config.php` out of Git; there's a `config.example.php` template.
- Use a **staging copy** on a second subdomain (for example `shifts-test.ecpckids.com`) with its own database for the demo seed and testing.

## Upgrade path

If polling or the email cap becomes a problem, moving to a DreamHost Managed VPS gives unlimited PHP mail sending and websocket support, with the same code. Websockets would be an enhancement, not a rewrite.

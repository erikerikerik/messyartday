# 03 Data model (MySQL, InnoDB, utf8mb4)

The proposed [live server migration](15-live-server.md#3-database-changes) extends this baseline for event memberships and volunteer cards. Preserve one occupancy constraint across family and volunteer assignments.

Every table uses InnoDB, which is required for transactions and row locks. Times are stored as UTC `DATETIME` and converted for display using the `timezone` setting. Migrations are numbered SQL files in `migrations/` and are applied by `bin/migrate.php` (see `04`).

```sql
CREATE TABLE settings (
  `key`        VARCHAR(64) PRIMARY KEY,
  `value`      TEXT NOT NULL,
  updated_at   DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE families (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  display_name  VARCHAR(120) NOT NULL,          -- shown to everyone, e.g. "Spencer family (Jordan)"
  child_names   VARCHAR(200) NULL,              -- admin-only field
  shifts_owed   TINYINT UNSIGNED NOT NULL DEFAULT 1,
  can_double    TINYINT(1) NOT NULL DEFAULT 0,  -- two adults may work overlapping shifts
  is_alumni     TINYINT(1) NOT NULL DEFAULT 0,
  notes         TEXT NULL,                      -- admin-only
  station_interest VARCHAR(400) NULL,           -- from the preference form
  active        TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME NOT NULL,
  updated_at    DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE users (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  family_id          INT NOT NULL,
  email              VARCHAR(190) NOT NULL UNIQUE,   -- stored lower-case
  name               VARCHAR(120) NULL,
  phone              VARCHAR(40) NULL,               -- admin-only
  role               ENUM('parent','admin') NOT NULL DEFAULT 'parent',
  password_hash      VARCHAR(255) NULL,              -- NULL until the invite is accepted
  invite_token_hash  CHAR(64) NULL,                  -- sha256 of the token; the raw token only goes in the email
  invite_expires_at  DATETIME NULL,
  reset_token_hash   CHAR(64) NULL,
  reset_expires_at   DATETIME NULL,
  last_login_at      DATETIME NULL,
  email_opt_out      TINYINT(1) NOT NULL DEFAULT 0,  -- reminders only; trade emails always send
  created_at         DATETIME NOT NULL,
  updated_at         DATETIME NOT NULL,
  CONSTRAINT fk_users_family FOREIGN KEY (family_id) REFERENCES families(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE login_attempts (               -- rate limiting
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(190) NOT NULL,
  ip          VARCHAR(45) NOT NULL,
  success     TINYINT(1) NOT NULL,
  at          DATETIME NOT NULL,
  KEY idx_email_at (email, at),
  KEY idx_ip_at (ip, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE areas (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(60) NOT NULL,           -- Front Yard, Backyard, Ashbury, General
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE stations (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  area_id     INT NOT NULL,
  name        VARCHAR(80) NOT NULL,
  description TEXT NULL,                      -- shown in the card detail; link to the playbook card
  admin_only  TINYINT(1) NOT NULL DEFAULT 0,  -- e.g. Tie-Dye
  min_people  TINYINT UNSIGNED NOT NULL DEFAULT 1,  -- used for draft priority and "understaffed" warnings
  sort_order  INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_station_area FOREIGN KEY (area_id) REFERENCES areas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE shifts (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(8) NOT NULL UNIQUE,     -- A, B, ... K, T, M (matches 2026 codes)
  label       VARCHAR(120) NOT NULL,          -- "School, morning session"
  type        ENUM('setup','event','cleanup','extra') NOT NULL,
  starts_at   DATETIME NOT NULL,              -- UTC
  ends_at     DATETIME NOT NULL,              -- UTC
  locked      TINYINT(1) NOT NULL DEFAULT 0,  -- manual admin lock, in addition to the lock window
  KEY idx_time (starts_at, ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE slots (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  shift_id    INT NOT NULL,
  station_id  INT NOT NULL,
  position    TINYINT UNSIGNED NOT NULL,      -- 1..n within (shift, station)
  note        VARCHAR(200) NULL,              -- e.g. "Taller person: reloads paint trays"
  UNIQUE KEY uq_slot (shift_id, station_id, position),
  CONSTRAINT fk_slot_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT fk_slot_station FOREIGN KEY (station_id) REFERENCES stations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE cards (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  family_id      INT NOT NULL,
  slot_id        INT NULL,                    -- NULL = in the family's tray
  open_to_trade  TINYINT(1) NOT NULL DEFAULT 0,
  trade_note     VARCHAR(200) NULL,           -- "Can only do mornings"
  source         ENUM('draft','self','admin','trade','relocate') NOT NULL DEFAULT 'admin',
  version        INT NOT NULL DEFAULT 0,      -- bumped on every change
  updated_at     DATETIME NOT NULL,
  UNIQUE KEY uq_card_slot (slot_id),          -- THE guarantee: one card per slot (NULLs allowed many times)
  KEY idx_family (family_id),
  CONSTRAINT fk_card_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_card_slot FOREIGN KEY (slot_id) REFERENCES slots(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE trade_requests (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  from_card_id    INT NOT NULL,               -- proposer's card
  to_card_id      INT NOT NULL,               -- recipient's card
  from_family_id  INT NOT NULL,
  to_family_id    INT NOT NULL,
  from_slot_id    INT NOT NULL,               -- snapshot at proposal time
  to_slot_id      INT NOT NULL,
  status          ENUM('pending','accepted','relocated','declined','cancelled','expired','superseded') NOT NULL DEFAULT 'pending',
  message         VARCHAR(300) NULL,
  relocate_slot_id INT NULL,                  -- set when the recipient chose "move mine instead"
  created_by_user INT NOT NULL,
  responded_by_user INT NULL,
  created_at      DATETIME NOT NULL,
  expires_at      DATETIME NOT NULL,
  closed_at       DATETIME NULL,
  pending_from_card INT GENERATED ALWAYS AS (IF(status = 'pending', from_card_id, NULL)) STORED,
  UNIQUE KEY uq_one_outgoing (pending_from_card),   -- one pending outgoing request per card
  KEY idx_to_pending (to_card_id, status),
  KEY idx_expiry (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE preferences (
  family_id   INT NOT NULL,
  shift_id    INT NOT NULL,
  rating      ENUM('prefer','ok','cant') NOT NULL,
  updated_at  DATETIME NOT NULL,
  PRIMARY KEY (family_id, shift_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE draft_runs (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  seed         BIGINT NOT NULL,
  created_by   INT NOT NULL,
  created_at   DATETIME NOT NULL,
  summary_json JSON NOT NULL,                 -- shortfalls, no-cleanup list, unfilled slots
  published_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE draft_assignments (               -- the preview ("ghost cards"), editable before publish
  draft_run_id INT NOT NULL,
  family_id    INT NOT NULL,
  slot_id      INT NOT NULL,
  source       VARCHAR(30) NOT NULL,          -- 'draft' or 'draft (no form)' or 'admin edit'
  PRIMARY KEY (draft_run_id, slot_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE audit_log (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  at           DATETIME NOT NULL,
  user_id      INT NULL,                      -- NULL = cron/system
  action       VARCHAR(40) NOT NULL,          -- move, trade_propose, trade_accept, admin_move, import, publish ...
  card_id      INT NULL,
  from_slot_id INT NULL,
  to_slot_id   INT NULL,
  details      JSON NULL,
  undone_by    BIGINT NULL,                   -- for admin undo
  KEY idx_at (at),
  KEY idx_card (card_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE notifications (                   -- in-app alerts (the bell icon)
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  family_id   INT NOT NULL,
  kind        VARCHAR(40) NOT NULL,           -- trade_request, trade_result, admin_moved, reminder
  body        VARCHAR(400) NOT NULL,
  link        VARCHAR(200) NULL,
  read_at     DATETIME NULL,
  created_at  DATETIME NOT NULL,
  KEY idx_family_unread (family_id, read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE email_queue (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  to_email    VARCHAR(190) NOT NULL,           -- one recipient per row (DreamHost counts recipients)
  subject     VARCHAR(200) NOT NULL,
  body_text   TEXT NOT NULL,
  body_html   MEDIUMTEXT NULL,
  priority    TINYINT NOT NULL DEFAULT 5,      -- 1 = password reset and trade request, 5 = reminders and bulk
  status      ENUM('queued','sending','sent','failed') NOT NULL DEFAULT 'queued',
  attempts    TINYINT NOT NULL DEFAULT 0,
  last_error  VARCHAR(300) NULL,
  created_at  DATETIME NOT NULL,
  sent_at     DATETIME NULL,
  KEY idx_queue (status, priority, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

## Notes

- `uq_card_slot` is what makes the "can't kick off other cards" promise hold even if the application code has a bug. Swaps go through NULL first (see `02`).
- `uq_one_outgoing` uses a stored generated column, which needs MySQL 5.7+ or MariaDB 10.2+. If DreamHost's MySQL server refuses it, enforce the rule in code with `SELECT ... FOR UPDATE` on the card row instead.
- `board_version` lives in `settings`. Increment it in the same transaction as every change: `UPDATE settings SET value = value + 1 WHERE key = 'board_version'`.
- Cards are never hard-deleted while the board is open; deactivating a family moves its cards to the tray and logs it.
- DreamHost caps shared MySQL databases at 3 GB each. This app needs well under 50 MB a year, including the audit log.

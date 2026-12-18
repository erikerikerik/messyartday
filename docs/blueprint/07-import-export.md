# 07 Import and export

## Family import (CSV or XLSX)

Parsing happens **in the browser** with SheetJS, which reads `.csv`, `.xlsx` and `.xls`. The browser sends the server plain JSON rows. That avoids loading PhpSpreadsheet in PHP's memory on shared hosting.

### Flow

1. **Upload:** the admin picks a file. If it has several sheets, she picks one (for example the "Contact" tab of the 2027 contact sheet).
2. **Header row:** auto-detect the first row containing a recognizable header. The 2027 contact sheet has a title row above its headers, so the admin can also change it.
3. **Map columns:** a dropdown per app field, pre-filled by matching header names (case-insensitive, punctuation ignored).

   | App field | Recognized headers |
   | --- | --- |
   | Family display name | `Display name`, `Family`, `Family name`, `Parent Name(s)` (then build "<last name> family (<child>)") |
   | Child | `Child`, `Student`, `Student Name`, `Chiild/Alumni/etc` |
   | Parent 1 email | `Email`, `Email 1`, `Email Address` |
   | Parent 2 email | `Email 2` |
   | Parent names | `Parent Name(s)`, `Family Names`, `Name` |
   | Phone | `Phone`, `Phone 1`, `Phone Number` |
   | Shifts owed | `Shifts owed`, `# of Shifts`, `Total Shifts` |
   | Notes | `Notes`, `Job`, `MAD/Floater` |

4. **Multi-line cells:** the 2027 contact sheet puts two parents in one cell on separate lines (for example "Amanda Spencer⏎Benjamin Spencer"). Split names and emails on line breaks, `;` and `,`. Assign emails in order to Parent 1 and Parent 2.
5. **Preview:** a table of the parsed families, with a status column:
   - ✅ new;
   - 🔄 will update (matched by email);
   - ⚠️ problem (missing email, invalid email, duplicate email across families, shifts owed missing or 0).

   The admin fixes problems inline, or unticks rows to skip them.
6. **Commit:** upsert in one transaction.
   - Match existing users by email. Create families and users that don't exist.
   - Set `shifts_owed`. If owed goes up during `board_open`, add tray cards. If it goes down, flag it; never delete.
   - Never send invites automatically. The admin presses **Invite** afterward.
7. **Report:** "23 families added, 4 updated, 2 skipped." Write it to the audit log.

### Template

Offer a downloadable `families-template.csv`:

```
display_name,child,parent1_name,parent1_email,parent2_name,parent2_email,phone,shifts_owed,can_double,notes
Spencer family (Jordan),Jordan,Amanda Spencer,amanda@example.com,Benjamin Spencer,ben@example.com,,2,0,Site Coordinator
```

### Other imports (admin, same mechanism)

- **Layout:** shifts and stations with slot counts, so next year's coordinator can start from a spreadsheet. Columns: `shift_code,shift_label,type,start,end,area,station,slots,admin_only,min_people`.
- **Preferences:** only if someone collects them outside the app (for example a paper form). Columns: `email,shift_code,rating`.

## Exports

| Export | Format | Contents |
| --- | --- | --- |
| Board | CSV | shift code, start, end, area, station, position, family, parent names, emails, phones (admin only) |
| Families | CSV | the import template columns plus cards placed and owed, last login, and preferences answered (yes/no) |
| Station sign-in sheet | Printable HTML | One page per station per day: shift, family, a blank "Signed in" column, and the station description |
| Shift roster | Printable HTML | One page per shift: every station and who's on it, sorted by area. This replaces 2026's "Sign In to Print" tab. |
| Community-service hours | CSV | family, shifts worked (from cards in the past), and hours (the sum of shift lengths) |

Printables use plain CSS `@media print`, with no PDF library on the server.

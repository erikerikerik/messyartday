# 08 Notifications

Each event creates an **in-app notification** (the bell icon, which badges until read) and, where marked below, a **queued email**. Email is a convenience, never the only channel, because DreamHost throttles it (see `04`).

| Event | To | In-app | Email | Priority |
| --- | --- | --- | --- | --- |
| Invite | the user | | yes | 1 |
| Password reset | the user | | yes | 1 |
| Trade request received | the recipient family (all parent emails) | yes | yes | 1 |
| Trade accepted, relocated, declined or expired | the proposer family | yes | yes | 2 |
| Trade completed (accepted or relocated) | both families | yes | yes ("Your shifts now: …") | 2 |
| A request superseded because a card moved | the families on the other side | yes | yes | 3 |
| Admin moved or bumped your card | the affected family | yes | yes | 2 |
| Draft published: your shifts | every family | yes | yes | 4 |
| Preferences reminder (admin button) | families that haven't answered | yes | yes | 5 |
| Shift reminder, 7 days and 2 days before (optional) | the family on that shift | yes | yes, unless they opted out | 5 |

## Queue and throttle

- One row per recipient, because DreamHost counts recipients, not messages.
- Cron runs every 5 minutes and sends `floor(email_per_hour / 12)` rows, ordered by priority then age. The default `email_per_hour` is 90, under the mailbox's 100 an hour.
- On an SMTP quota rejection, cron pauses sending for 65 minutes and shows a warning on the admin dashboard. DreamHost blocks the address for at least an hour after a quota hit, and repeated violations can block it permanently.
- **Big batches take time:** about 60 families × 2 emails = 120 recipients ≈ 1.5 hours. The admin dashboard shows "Emails queued: 120, sending at 90 an hour, done around 9:40 pm."
- Failed sends retry up to 3 times with backoff, then show as `failed` with the error.

## Sending setup

- Use a dedicated DreamHost mailbox on the ECPC domain, for example `shifts@ecpckids.com`, over SMTP port 587 with STARTTLS. Set the From name to "Messy Art Day" and Reply-To to the coordinator's address.
- If the DreamHost plan has no email service, use a transactional SMTP provider with a free tier, configured the same way through PHPMailer. The throttle setting changes to match.
- Add SPF and DKIM for the sending domain in the panel, so trade emails don't land in spam.

## Email wording (plain text first, simple HTML optional)

**Trade request**

> Subject: MAD: Heron family wants to trade shifts
>
> Hi Spencer family,
>
> The Heron family would like to swap:
> - You'd give: Sun 4/18, 9:30–12:30, Volcano Zone
> - You'd get: Sun 4/18, 12:30–3:30, Slide Painting
>
> Their note: "Kiddo's nap moved, mornings are rough."
>
> Accept, decline, or move your card to another open spot: https://shifts.ecpckids.com/trades
> This request expires Thu 4/15 at 9 pm.

Every email ends with a link to sign in, and nothing in an email can change data without signing in. Links point to pages, not one-click actions, so a forwarded email can't be used to accept a trade.

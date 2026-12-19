# Scope: the Playful / Calm switch

Status: **built** 2026-12-19 11:50 PT (Erik: "Build the Calm switch"). The open questions were settled with the recommended answers; see the bottom.

## What Erik asked for
An on/off switch at the top of the page.
- **On (Playful):** today's look: tilted cards, hard shadows, paint blobs, wiggles, splats, confetti.
- **Off (Calm):** plain, clean and clear, but still using color highlights. **At most 18 colors.** Higher contrast and fewer distractions, for people who need that.

## What it looks like
- A real switch in the header on **both** the front page and the board: `🎨 Playful [●○] Calm`. It uses `role="switch"`, and its label says what it does. On phones it shrinks to the icon plus the switch, with the label kept for screen readers.
- One tap changes the whole site right away. No reload, and nothing else changes.
- The choice is remembered on that device (localStorage `mad.theme`). In the real app it becomes an account setting, so a parent's iPad and phone agree.
- **First visit default:** Playful, unless the device already asks for less. `prefers-reduced-motion` or `prefers-contrast: more` starts in Calm. The switch always wins after that.

## What changes in Calm
| Playful today | Calm |
| --- | --- |
| 55 colors in `mad.css`, 54 in `landing.css` | 18 named colors (table below). An automated test fails if a 19th appears. |
| Tilted cards and photos (8 rotations) | Straight edges |
| Hard offset ink shadows, 2–3 px outlines | 1 px gray borders and a light shadow only on things you can pick up (cards) |
| Wiggle, breathe, arrive and splat animations (7) | No motion. "Needs you" becomes a thick blue outline plus the words **Needs you**, so attention is still visible without movement |
| Paint splash and confetti effects, front-page canvas effects, the rainbow easter egg | Off |
| Paint blobs, sprinkles, the "FREE FOR ALL" sticker, the tilted ticker | Hidden |
| Stroked, rotated "MESSY" heading, tight letter spacing | Plain bold system font, normal spacing, slightly larger body text (17 px) |
| Animal icons on cards | **Kept.** They help families find their own card fast |
| Status shown by color plus icon plus text | Same rule, using calm colors |

## The 18 colors
All text pairs meet WCAG AA (4.5:1) at minimum. Body text and ink on white aim for AAA (7:1).

| # | Role | Color |
| --- | --- | --- |
| 1 | Page background | `#ffffff` |
| 2 | Panel / card surface | `#f4f5f6` |
| 3 | Text | `#1a1a1a` |
| 4 | Secondary text | `#4f565d` |
| 5 | Borders and lines | `#c4c9ce` |
| 6 | Focus ring, links, info text, "Needs you" outline | `#1f5fbf` |
| 7 | Info background | `#e7f0fb` |
| 8 | OK / placed (text, icons) | `#1e6e31` |
| 9 | OK background | `#e6f4ea` |
| 10 | Warning (text, icons) | `#7a4f00` |
| 11 | Warning background | `#fff4d6` |
| 12 | Problem / locked / wrong PIN (text) | `#b3261e` |
| 13 | Problem background | `#fde7e5` |
| 14–18 | Station-area stripes (the 5 area colors, used as a 6 px left stripe, never behind text) | `#b88a00`, `#3d8b3d`, `#2f80c2`, `#6f55c9`, `#c2477a` |

## How it's built (fits the no-build rule)
1. `css/calm.css`, about 250 lines, loaded on both pages. It only overrides the CSS custom properties and turns off decoration, all under `html[data-theme="calm"]`. No component is rewritten.
2. Swap the remaining hard-coded hex colors in `mad.css` and `landing.css` for tokens, so Calm can reach them. This is most of the work: about 55 + 54 values.
3. `js/theme.js` (~40 lines) has the switch and the saved choice. It also tells `ui.js` (splat, confetti) and `landing-fx.js` (canvas effects) to stay quiet in Calm, the same way they already obey reduced motion.
4. `js/theme-boot.js` is a tiny synchronous script in `<head>`. It sets `data-theme` before the first paint, so Calm users never see a playful flash. Our CSP blocks inline scripts, so it has to be its own file.
5. Print stays as it is (already plain).

## Tests
- `tests/e2e/theme.cjs`:
  - The switch works on both pages and survives a reload and the trip from the front page to the board.
  - `document.getAnimations()` is empty in Calm.
  - A color audit collects every computed color on the main screens (My shifts, board, admin, committee, front page, sign-in) and fails above 18.
  - A contrast check runs on every text element.
- The existing flows run once in each mode.

## Effort
About **1 to 1.5 days**: half a day for tokenizing the current colors, half a day for `calm.css` and the switch, and a few hours for tests and screenshots on phone, iPad and desktop.

## Risks
- **Two looks to maintain.** Every new screen has to be checked in both. The color-audit test is the guard.
- **Wiggle is doing a job.** The "seen our shifts" nudge and trade requests rely on motion today. Calm replaces it with the outline plus words, and families should still notice it. Worth checking with one or two real parents.

## Open questions for Erik (settled at build time with the recommendations; Erik can still change any of them)
1. Labels: **Playful / Calm**, or **Fun / Plain**, or something else? → Built as **Playful / Calm**.
2. Is the default OK: Playful, but Calm when the device already asks for reduced motion or more contrast? → Built that way.
3. Should the coordinator be able to set the default for everyone (for example, Calm on the event-day iPad)? → Not built; parked. On the iPad, flip the switch once and it stays.
4. Keep the animal icons in Calm? (Recommended: yes.) → Kept.

## Parked, not part of this
Dark mode, a text-size slider, a dyslexia-friendly font.

## As built (2026-12-19 11:50 PT)
- Every hard-coded color in `mad.css` and `landing.css` became a token (`--x-<hex>`), plus `--edge` for outline colors. Playful screenshots were pixel-identical before and after on six pages.
- `css/calm.css` maps all tokens to the 18 colors and turns off motion, tilt, hard shadows and decoration. Board areas get the stripe along the **top** (they scroll sideways, so a left stripe can be hidden); admin area blocks get it on the left.
- The switch is in the front-page header (before Sign in) and in the board header (before the family name). On phones it shows 🎨 plus the slider.
- `tests/e2e/theme.cjs`: 8 screens in Calm, all within the 18 colors (8–16 used per screen), no animations, no contrast failures.
- Not themed: the help pages (`/help/`) keep their own look.
- Side fix: on phones the front-page header no longer pushes Menu off the edge when signed in (short "Board" label; Sign out lives on the board).

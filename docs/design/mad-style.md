# MAD visual style (from Erik's website mockup mk2)

Source: `website-mockup-mk2-no-photos.html` (photos stripped on purpose: they show real ECPC children; never commit them).

## Tokens
| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#fff9eb` | page background |
| `--ink` | `#242d29` | text, 2px outlines, hard shadows |
| `--dark` | `#263e34` | banners, footer |
| `--white` | `#fffdf6` | card fill |
| `--orange` | `#ec663a` | accent, "messy" |
| `--yellow` | `#f8d348` | primary buttons, stickers |
| `--blue` | `#8ad5ed` | area color |
| `--green` | `#badd67` | area color, success |
| `--pink` | `#f5adc2` | area color |
| `--purple` | `#b5a6e8` | area color |

## Moves
- Font stack: "Avenir Next", Avenir, "Trebuchet MS", Arial, sans-serif; headings weight 900, tight tracking (-.045em).
- Everything has a 2px ink border and a hard offset shadow (`3px 4px 0 var(--ink)`); hover lifts by translate(-2px,-2px) and a bigger shadow.
- Pill buttons (`border-radius:99px`), blobby radii on panels (`35% 14% 27% 13% / 19% 25% 16% 21%`), slight rotations (±1–3deg) on alternating items.
- Paint splats via CSS `clip-path: path(...)`; tiny "sprinkles" (rounded rotated bars).
- Focus ring: `3px dashed #2256ad`, offset 5px.
- Respect `prefers-reduced-motion`.
- One-shot canvas effects (paint splat, water squirt, dust cloud, rainbow) exist in the mockup; reuse for "card placed" / "trade done" celebrations.

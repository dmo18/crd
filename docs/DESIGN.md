# Card Vault design note

The look, in plain words: a calm, cool grey page with soft white panels that
sit slightly above it, controls that sink a little when pressed, and one deep
green accent for the thing to do next. Apple's neatness, Fluent's clear
navigation and states, the structure of a good business app (panels, rows,
grids), and a light touch of soft raised and recessed surfaces. Never flat,
never loud.

All values live as tokens in `src/app/globals.css`. Screens use the Tailwind
names (`bg-surface`, `text-muted`, `shadow-raised`, `rounded-card`) and the
shared pieces in `src/components/ui.tsx`. No raw hex in screens.

## Palette

Neutral base (cool graphite) with one accent (deep emerald) and three status
tones. Light and dark both, following the phone's setting.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | `#e9ecf0` | `#0b0d10` | the page |
| `surface` | `#fcfdfe` | `#181c22` | cards, panels, controls at rest |
| `surface-hover` | `#f3f5f8` | `#1f242b` | a control under the pointer |
| `surface-2` | `#e3e7ec` | `#0f1216` | recessed wells, pressed controls |
| `field` | `#f4f6f8` | `#0e1115` | text inputs and selects |
| `border` | `#d2d8df` | `#2c333c` | hairlines (decoration only) |
| `border-strong` | `#848e99` | `#68737f` | outline of inputs (needs 3:1) |
| `text` | `#13171c` | `#e8ecf0` | body text |
| `muted` | `#505964` | `#9ea8b3` | secondary text |
| `accent` | `#0e6a49` | `#4cc48d` | the main action, selected things, links |
| `accent-hover` / `accent-pressed` | `#0b5a3e` / `#094c34` | `#63d09f` / `#3aa877` | accent states |
| `accent-text` | `#ffffff` | `#04170e` | text on accent |
| `accent-soft` | `#dbeee4` | `#123323` | selected fill, good news |
| `warn` / `warn-soft` | `#875200` / `#fbefd2` | `#f0c062` / `#332709` | needs a look |
| `danger` / `danger-soft` | `#b02a1f` / `#fce8e6` | `#ff9b93` / `#3b1715` | delete, errors |
| `gold` / `gold-soft` | `#765900` / `#f6edcb` | `#e9cf78` / `#322a0d` | rookie, key, grail |
| `scrim` | 42% ink | 60% black | behind dialogs |

Steps go page, surface, hover; recessed wells are a step darker than the
surface in both modes, so "sunk in" reads the same way in light and dark.

### Measured contrast (WCAG 2 ratio; AA needs 4.5 for text, 3 for controls)

| Pair | Light | Dark |
| --- | --- | --- |
| text on bg / surface / surface-2 / field | 15.2 / 17.7 / 14.5 / 16.6 | 16.4 / 14.4 / 15.8 / 15.9 |
| muted on bg / surface / surface-2 / field | 6.0 / 7.0 / 5.7 / 6.6 | 8.1 / 7.1 / 7.8 / 7.9 |
| accent on surface / bg / surface-2 | 6.5 / 5.6 / 5.3 | 7.8 / 8.9 / 8.6 |
| accent on accent-soft (selected) | 5.5 | 6.3 |
| accent-text on accent / hover / pressed | 6.6 / 8.3 / 10.0 | 8.5 / 9.8 / 6.2 |
| warn on warn-soft / surface | 5.7 / 6.4 | 8.7 / 10.1 |
| danger on danger-soft / surface | 5.6 / 6.5 | 7.9 / 8.4 |
| gold on gold-soft / surface | 5.6 / 6.5 | 9.3 / 11.1 |
| border-strong on field / surface (input outline) | 3.1 / 3.3 | 3.9 / 3.5 |
| focus ring (accent) on bg | 5.6 | 8.9 |

Every text pair passes AA. Disabled controls use `muted` on `surface-2`
(5.7 light, 7.8 dark): clearly "off" by losing color and shadow, yet still
readable. Translucent bars are 85 to 95% opaque so text on them keeps these
ratios.

## Elevation

Three levels plus two floating ones. Each pairs soft shadows below (a tight
contact shadow plus a wide, faint drop) with a lit top edge. In light mode,
raised surfaces and controls also get a faint white glow toward the upper
left, and wells get a light lip on their bottom edge: the understated
"pillow and dent" of soft neumorphism. The page (`bg`) is a step darker than
the panels so that glow and the drop both read. Strengthened on 2026-12-09
after the first pass looked almost flat.

| Utility | Looks like | Use |
| --- | --- | --- |
| `shadow-raised` | lifted panel | `Card` (default), photo tiles |
| `shadow-control` | slightly lifted | buttons, chips, segments, tappable rows |
| `shadow-accent` | lifted, faint green glow | primary button, Scan tab, logo |
| (none) | flat | `Card level="flat"`, groups inside a card |
| `shadow-recessed` | pressed in | inputs, wells (`Card level="recessed"`), every pressed control |
| `shadow-float` | floating above the page | dialogs and sheets, the scan pill |
| `shadow-bar` | edge shadow upward | tab bar, selection bar |

Dark mode uses deeper black shadows and a weaker white highlight. Never stack
two shadows on one element, never use Tailwind's `shadow-lg` and friends.

## Radius

| Utility | Size | Use |
| --- | --- | --- |
| `rounded-control` | 12px | buttons, inputs, segments, notices, rows |
| `rounded-card` | 16px | cards and panels, item rows |
| `rounded-sheet` | 20px | dialogs and sheets |
| `rounded-thumb` | 10px | photo thumbnails |
| `rounded-full` | pill | chips, badges, the scan pill |

## Type

System fonts only (no downloads): `-apple-system`, SF Pro, Segoe UI
Variable, system-ui, Inter, Roboto. Numbers in lists and money use the
`tabular` class so columns line up.

| Role | Size / weight |
| --- | --- |
| Page title (`PageHeader`) | 28px bold, tight tracking |
| Section title (`SectionTitle`, card `h2`) | 18px semibold |
| Body, buttons, inputs | 16px regular; buttons semibold |
| Labels, chips, secondary text | 14px semibold (labels) or regular |
| Badges, hints, footer | 12px |
| Big money figure (home) | 36px bold, tabular |

Weights: 400 body, 500 tabs, 600 labels and buttons, 700 titles. No other weights.

## Spacing

Tailwind's 4px grid. Page side padding 16px. Inside a card 16px. Between
cards and sections 16px (`gap-4`), between related controls 8 to 12px,
between groups inside a form 24px. Every tap target is at least 44px tall.

## Motion

160ms with a soft ease out (`cubic-bezier(0.2, 0, 0, 1)`), set as Tailwind's
default transition. Only color, border, shadow and a 1px press. Nothing
bounces or slides in. With "reduce motion" on the phone, all transitions and
animations are switched off in `globals.css`.

## Control states

Every control has all six states, built into the shared classes:

| State | Look |
| --- | --- |
| Rest | surface (or accent) with `shadow-control` (`shadow-accent`) |
| Hover | one step lighter fill (`surface-hover` / `accent-hover`), border firms up |
| Pressed | `surface-2` / `accent-pressed`, `shadow-recessed`, moves down 1px |
| Selected | `accent-soft` fill, `accent` border and text, sits flat |
| Focus (keyboard) | 2px accent ring with a 2px gap, from `globals.css` |
| Disabled | `surface-2`, `muted` text, no shadow, no pointer |

Selected is driven by the attribute screen readers already hear: the
`selected:` variant matches `aria-pressed="true"`, `aria-current`,
`aria-selected="true"`, `aria-checked="true"` or a label that holds a checked
input. Do not write `on ? ... : ...` class strings for this any more.

## Shared pieces (`src/components/ui.tsx`)

- `Button`, `LinkButton`: `primary` (one per screen area), `secondary`,
  `danger`, `ghost`. `buttonClass(variant)` for a label that must look like one.
- `Card` with `level` raised (default), flat or recessed.
- `PageHeader`, `SectionTitle`, `Badge`, `Notice`, `Field`, `EmptyState`.
- `INPUT_CLASS` for inputs, selects and textareas.
- `CHIP_CLASS` (pill filter), `SEGMENT_CLASS` (option in a row or grid,
  also for a radio or checkbox label), `ROW_CLASS` (tappable row).
- `SHEET_CLASS`, `SHEET_HEAD_CLASS`, `SHEET_FOOT_CLASS` for `<dialog>` sheets;
  `SHEET_DANGER_CLASS` for a sheet that asks before something can not be undone.
- `BackLink` for the link back to the page above (left chevron, ghost look),
  placed above the page title.
- `Card` and `buttonClass` take a padding, text size or `text-left` in
  `className` in place of their default, so the two never fight in the CSS.
- Every `<details>` gets the same chevron on the right of its `summary`
  (from `globals.css`), turning when open; file inputs get a button-like
  "Choose file".
- `ACTION_BAR_CLASS` for the bar above the tab bar while things are selected.

## App shell

- Top: a slim translucent bar with the logo and "Card Vault", which leads home.
- Bottom: the tab bar, translucent, 3.75rem tall. The current tab gets a soft
  green pill behind its icon; Scan is the one raised green button.
- Footer: a hairline, then "Card Vault" and the version.

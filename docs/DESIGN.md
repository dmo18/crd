# Card Vault design note

The look, in plain words: soft pearl grey (light) or graphite (dark). The
page and the cards are the same color; cards, rows and buttons rise out of
it with a pair of soft shadows (light up and left, dark down and right),
and wells, inputs and pressed controls sink in. One steel blue accent for
the thing to do next. Each feature has its own small colored icon tile, as
in Apple's Settings. Rows are small and tight: a title and one short line.

Chosen by the owner on 2026-12-09 (mockup C with mockup A's colored icons),
replacing the green 16.0 look. No green accent anywhere.

All values live as tokens in `src/app/globals.css`. Screens use the Tailwind
names (`bg-surface`, `text-muted`, `shadow-raised`, `rounded-row`) and the
shared pieces in `src/components/ui.tsx` and `src/components/icons.tsx`.
No raw hex outside `globals.css`.

## Palette

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg`, `surface` | `#e8ebf0` | `#23272e` | the page, cards and rows (same color) |
| `surface-hover` | `#eceff3` | `#282d35` | a control under the pointer |
| `surface-2`, `field` | `#e3e7ec` | `#20242a` | recessed wells, stat tiles, inputs, pressed |
| `border` | `#d6dbe3` | `#2e333b` | hairlines (decoration only) |
| `border-strong` | `#737d8e` | `#6b7380` | outline of inputs (3:1) |
| `text` | `#1f2633` | `#e6e9ef` | body text |
| `muted` | `#5a6475` | `#9ba3b1` | secondary text, section labels |
| `muted-2` | `#9aa3b2` | `#565e6b` | chevrons only, never text |
| `accent` | `#3b5b86` | `#7fa2d4` | main action, current tab, links |
| `accent-hover` / `accent-pressed` | `#34527a` / `#2c476c` | `#8fafdb` / `#6f93c6` | accent states |
| `accent-text` | `#ffffff` | `#14202f` | text on an accent fill |
| `accent-soft` | `#d7e0ec` | `#2f3a4b` | selected fill, count badges |
| `accent-ink` | `#2c476c` | `#a9c4ea` | accent text on `accent-soft` |
| `success` / `-soft` | `#2f6b4a` / `#dde8e1` | `#8cc7a2` / `#26342c` | status badges only ("Owned", "Done") |
| `warn` / `-soft` | `#8a5a00` / `#f1e6cf` | `#e3bd73` / `#3a3224` | needs a look |
| `danger` / `-soft` | `#a8352b` / `#f3dedb` | `#f0a097` / `#3e2a2a` | delete, errors |
| `gold` / `-soft` | `#7a5d00` / `#efe6c8` | `#dcc57e` / `#37321f` | rookie, key, grail |
| `bar` | 88% page | 90% page | top bar and tab bar, with blur |

Status colors are muted on purpose. Green is only the `success` status
tone and the "add" icon tile, never an accent.

### Icon tiles (`IconTile` in `src/components/icons.tsx`)

A 30px square, 8px corners, white glyph. One fixed color per feature
everywhere. Each was darkened from Apple's color until the white glyph has
at least 3:1 (Apple's own orange `#ff9500` gives only 2.2).

| Tile | Light | Dark | White glyph (light / dark) | Features |
| --- | --- | --- | --- | --- |
| orange | `#d06c00` | `#d67000` | 3.6 / 3.4 | locations, review |
| indigo | `#5856d6` | `#5e5ce6` | 5.7 / 5.1 | sets, card |
| green | `#2f9e4a` | `#30a14e` | 3.4 / 3.3 | add |
| blue | `#0a6fd8` | `#0a7ae0` | 4.9 / 4.3 | search, manage, inventory |
| red | `#e0392e` | `#e8433a` | 4.4 / 4.0 | recently deleted, reset |
| teal | `#1a8ca3` | `#1c93ab` | 3.9 / 3.6 | export, import, photos |
| gray | `#7b7f88` | `#80858e` | 4.0 / 3.7 | activity, sign out, connection check |
| purple | `#a24fd0` | `#a855d6` | 4.6 / 4.3 | scans, connections, card reading |
| slate | `#64788f` | `#6b7f99` | 4.5 / 4.1 | password, other devices, account |
| pink | `#d9365a` | `#e0405f` | 4.5 / 4.1 | alerts, wanted |
| yellow | `#a87a00` | `#a87a00` | 3.9 / 3.9 | values |

### Measured contrast (WCAG 2; text needs 4.5, controls and icons 3)

| Pair | Light | Dark |
| --- | --- | --- |
| text on page / well | 12.7 / 12.2 | 12.3 / 12.8 |
| muted on page / well / hover | 5.0 / 4.8 / 5.2 | 5.9 / 6.1 / 5.5 |
| accent on page / well (links, current tab) | 5.8 / 5.6 | 5.7 / 6.0 |
| accent-ink on accent-soft (selected, counts) | 7.1 | 6.4 |
| accent-text on accent / hover / pressed | 6.9 / 8.0 / 9.4 | 6.3 / 7.3 / 5.2 |
| success on success-soft | 5.0 | 6.7 |
| warn on warn-soft | 4.8 | 7.1 |
| danger on danger-soft / page | 5.1 / 5.5 | 6.5 / 7.3 |
| gold on gold-soft | 5.0 | 7.5 |
| border-strong on well / page (input outline) | 3.4 / 3.5 | 3.3 / 3.1 |
| focus ring (accent) on page | 5.8 | 5.7 |

Every text pair passes AA. Disabled controls are flat (`surface-2`, no
shadow) with `muted` text: 4.8 light, 6.1 dark. The bars are 88 to 90%
opaque, so text on them keeps these ratios. `muted-2` (about 2:1) is only
for chevrons next to rows that already say what they do.

## Elevation

| Utility | Light | Dark | Use |
| --- | --- | --- | --- |
| `shadow-raised` | -6 -6 14 white 85%, 6 6 16 grey 45% | -5 -5 12 white 3.5%, 6 6 14 black 45% | cards, hero |
| `shadow-control` | -4 -4 10 white 80%, 4 4 10 grey 42% | same idea, weaker | rows, buttons, chips |
| `shadow-accent` | 3 3 8 blue 35%, -2 -2 6 white 70% | 3 3 8 black 45% | primary button, Scan tab, logo |
| `shadow-recessed` | inset 3 3 6 grey 45%, inset -3 -3 6 white 80% | inset 3 3 6 black 45%, inset -2 -2 5 white 4% | wells, inputs, stat tiles, pressed |
| `shadow-float` | wide soft drop | wide black drop | dialogs, the scan pill |
| `shadow-bar` | faint edge up | faint edge up | tab bar, selection bar |

Cards and rows have no border: depth comes only from shadows. Never stack
two shadows on one element, never use Tailwind's `shadow-lg` and friends.

## Radius

| Utility | Size | Use |
| --- | --- | --- |
| `rounded-card` | 18px | cards, hero, panels |
| `rounded-row` | 14px | list rows, row-like options |
| `rounded-control` | 10px | buttons, inputs, wells, stat tiles, notices |
| `rounded-thumb` | 8px | icon tiles, photo thumbnails |
| `rounded-sheet` | 20px | dialogs and sheets |
| `rounded-full` | pill | chips, badges, counts |

## Type

System fonts only: `-apple-system`, BlinkMacSystemFont, SF Pro Text, Segoe
UI Variable, Segoe UI, Inter, Roboto. Antialiased. Money and counts use
the `tabular` class.

| Role | Size / weight |
| --- | --- |
| Page title (`PageHeader`) | 28px bold, -0.4px tracking |
| Item title on its page | 22px bold |
| Hero number (home value, item value) | 30px bold, tabular |
| Section label (`SectionTitle`) | 12px semibold, uppercase, 0.6px tracking, muted |
| Row title | 15.5px medium |
| Row subtitle | 12.5px muted, ONE line with ellipsis |
| Body, buttons | 15px; buttons semibold |
| Field labels, notices | 13px |
| Badges, hints | 11.5 to 12px |
| Tab labels | 10.5px |

No oversized bold headings inside pages: groups are named by the small
uppercase label above them. Long explanations live inside a row that folds
open (`DisclosureRow`) or on the page the row opens, not in the row.

## Spacing

Page side padding 16px. Between groups 20px (`gap-5`), between rows 12px
(`gap-3`), label to its rows 8px. Rows: at least 52px tall, padding 8px 14px,
gap 12px between icon, text and chevron. Cards: 14px padding. Every tap
target is at least 44px tall.

## Motion

160ms with a soft ease out, set as Tailwind's default transition. Only
color, shadow and a 1px press. With "reduce motion" on, all transitions and
animations are switched off in `globals.css`.

## Control states

| State | Look |
| --- | --- |
| Rest | raised (`shadow-control`), or accent fill with `shadow-accent` |
| Hover | `surface-hover` / `accent-hover` |
| Pressed | `surface-2` / `accent-pressed` with `shadow-recessed`, 1px down |
| Selected | `accent-soft` fill, `accent-ink` text, recessed |
| Focus (keyboard) | 2px accent ring, 2px gap |
| Disabled | flat `surface-2`, `muted` text, no shadow |

Selected follows `aria-pressed`, `aria-current`, `aria-selected`,
`aria-checked` or a label holding a checked input (the `selected:` variant).

## Shared pieces

`src/components/ui.tsx`:
- `Button`, `LinkButton` (`primary`, `secondary`, `danger`, `ghost`),
  `buttonClass(variant)` for a label that must look like one.
- `Card` (`raised`, `flat`, `recessed`), `PageHeader`, `SectionTitle` (the
  uppercase label), `RowGroup` (label plus rows 12px apart).
- `NavRow`: a raised row that opens a page: icon tile, title, one-line
  subtitle, optional `detail` figure, optional `count` badge, chevron.
- `DisclosureRow`: the same row, folding open in place (short forms, facts).
- `RowText`, `CountBadge`, `ROW_CLASS` for custom rows.
- `StatTile`: recessed tile with a small label and a number (hero grids).
- `Badge` (neutral, accent, success, warn, danger, gold), `Notice`, `Field`,
  `EmptyState`, `BackLink`.
- `INPUT_CLASS` (recessed well with a 3:1 outline), `CHIP_CLASS`,
  `SEGMENT_CLASS`, sheet classes, `ACTION_BAR_CLASS`.

`src/components/icons.tsx`: `IconTile feature="..."` and `Chevron`.

## App shell

- Top: a slim translucent bar with the accent logo tile and "Card Vault"
  (15px semibold), which leads home.
- Bottom: the translucent tab bar, 3.75rem tall, five tabs with 10.5px
  labels. The current tab is accent colored with its icon in a small
  recessed well. Scan is the one raised accent button.
- Footer: a hairline, then "Card Vault" and the version.

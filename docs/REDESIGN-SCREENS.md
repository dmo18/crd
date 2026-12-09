# Redesign: screen by screen (phase B)

Phase A (done) set the new look in `src/app/globals.css`, the shared pieces
in `src/components/ui.tsx`, the app shell (top bar, tab bar, scan pill,
footer), the sign in and setup pages, and the components both groups use
(`ItemRow`, `PhotoPicker`, `ReadAgainButton`, `DeleteFailedScans`,
`LocalTime`). Read `docs/DESIGN.md` first. Screens already inherit most of the
look through `Button`, `Card`, `Field`, `Notice`, `Badge` and `INPUT_CLASS`.
What is left is hand-written markup that copies the old look.

Two groups work in parallel. They share no files. Do not edit anything in
phase A's list above, `ui.tsx`, `globals.css` or the layouts; if a shared
piece is missing, write it down for the lead instead of adding it.

## Rules for both groups

Look and layout only: same text, same routes, same behaviour, same test ids
and aria. Do not touch `src/lib`.

Replace, everywhere in your files:

| Old markup | New |
| --- | --- |
| `rounded-2xl border border-border bg-surface` (a panel) | `Card` (or `rounded-card border border-border/70 bg-surface shadow-raised` when it must stay a `ul`, `section`, `details`) |
| `rounded-xl bg-surface-2 p-3` (a box of facts or a question) | `Card level="recessed"` or `rounded-control bg-surface-2 p-3 shadow-recessed` |
| `rounded-xl border border-border bg-surface-2` boxes | same as above |
| `rounded-xl border border-warn bg-warn-soft p-3` | `rounded-control border border-warn/30 bg-warn-soft p-3` (or `Notice tone="warn"` if it is text only) |
| `rounded-xl border border-danger bg-danger-soft p-3` | `rounded-control border border-danger/30 bg-danger-soft p-3` |
| a Link or label styled as a button by hand (`inline-flex min-h-11 ... rounded-xl border border-border bg-surface-2 px-4 font-semibold`) | `LinkButton variant="secondary"`, or `buttonClass("secondary")` on a label or `<a>` |
| `BUTTON_LABEL` + `bg-accent` / `bg-surface-2` + `opacity-50` | `buttonClass("primary" or "secondary", "...")`; disabled look via `has-[input:disabled]:` as in `PhotoPicker` |
| on/off ternaries (`on ? "border-accent bg-accent ..." : "border-border bg-surface-2 ..."`) | `CHIP_CLASS` (pills) or `SEGMENT_CLASS` (boxes); keep the `aria-current` / `aria-pressed`, the look follows |
| radio or checkbox in a bordered label, `has-[:checked]:...` | `SEGMENT_CLASS` plus `justify-start text-left items-start`, drop the `has-[:checked]` classes |
| a tappable list line `rounded-xl bg-surface-2 px-3 py-2` that is a link | `ROW_CLASS` |
| thumbnails `size-16 rounded-lg bg-surface-2` | `size-16 rounded-thumb bg-surface-2 shadow-recessed` |
| big photos `rounded-xl bg-surface-2` | `rounded-card bg-surface-2 shadow-recessed` |
| `<dialog className="m-auto ... rounded-2xl border ... backdrop:bg-text/40">` | `SHEET_CLASS` (+ `open:flex` and your layout); title row `SHEET_HEAD_CLASS`, button row `SHEET_FOOT_CLASS` |
| the fixed selection bar above the tab bar | `ACTION_BAR_CLASS` |
| `shadow-lg`, `bg-black/50`, raw `bg-black` | the elevation tokens, `backdrop:bg-scrim`, `bg-surface-2` |
| hand-written `h2` + button rows at the top of a card | `SectionTitle` with `action` |
| `text-2xl font-bold` titles inside a page | `text-[1.75rem] leading-tight font-bold tracking-tight` (page title) or 18px semibold (section) |
| money and counts | add `tabular` |

Then check each screen at 390 x 844 in light and dark (see "How to check").

## Group 1: items, review, search, sets, manage

Files (only these): `src/app/(app)/items/**`, `src/app/(app)/review/**`,
`src/app/(app)/search/**`, `src/app/(app)/sets/**`, `src/app/(app)/manage/**`,
`src/components/catalog/*`, `src/components/manage/*`,
`src/components/sets/*`, `src/components/ForGoodSheet.tsx`, and in
`src/components/items/`: `CatalogCandidates`, `CopyText`,
`DeleteForGoodButton`, `DeleteItemButton`, `DuplicateNotice`, `FilterSheet`,
`GradingAdvice`, `GuideRefresh`, `InventoryFilters`, `ItemForm`,
`OutcomeForm`, `PhotoTools`, `PhotoUpload`, `PriceLinks`, `QuickValue`,
`ReviewGroups`, `ReviewRowActions`, `RookieAsk`, `SerialAsk`, `SmartChips`,
`SubmitOnChange`, `ValueTools`.

- **Inventory** (`items/page.tsx`, `InventoryFilters`, `SmartChips`,
  `FilterSheet`): chips get `CHIP_CLASS` (selected is accent-soft now, not
  solid green). Put search, sort and the Filters button in one `Card` as a
  toolbar; Search and Clear all side by side at the bottom of that card.
  "Select and edit" and "Export" become a two-column row of secondary
  buttons, not two full-width bars. Filter sheet uses the `SHEET_*` classes.
- **Item page** (`items/[id]/page.tsx`): main photo `rounded-card` with
  `shadow-recessed` in a raised `Card`; title 28px page title; the value block
  (`text-3xl`) in its own `Card` with the figure `tabular`; sections split
  by `border-t` become separate `Card`s with `SectionTitle`. "What the reader
  noticed" facts go in a `Card level="recessed"`.
- **Add by hand** (`items/new/page.tsx`): the kind grid uses `SEGMENT_CLASS`.
- **Item form** (`ItemForm`): each `Group` is a `Card` with its title as a
  `SectionTitle`; rookie radios and flag checkboxes use `SEGMENT_CLASS` labels
  (left aligned); Save stays the one primary button at the end.
- **Photo tools / photo page** (`PhotoTools`, `items/[id]/photo/...`): the
  dark viewer `bg-black` becomes `rounded-card bg-surface-2 shadow-recessed`
  (a token, and calm in both modes); controls in a toolbar `Card`.
- **Outcome, value, price** (`OutcomeForm`, `ValueTools`, `QuickValue`,
  `PriceLinks`, `GuideRefresh`, `GradingAdvice`): panels become `Card`; the
  long list of price links becomes a two-column grid of secondary buttons.
- **Asks** (`RookieAsk`, `SerialAsk`, `CatalogCandidates`, `DuplicateNotice`,
  `VersionPicker`, `CatalogBlock`): question boxes become recessed wells;
  warn boxes per the table. Candidate cards: raised `Card`, the chosen one
  `selected:` styled.
- **Review** (`review/page.tsx`, `ReviewGroups`, `ReviewRowActions`): each
  group is a `Card` with `SectionTitle` and a count `Badge`; rows inside a
  group are flat rows with a hairline between them (`divide-y divide-border`)
  instead of boxes in boxes; the checkbox label keeps 44px. The bar at the
  bottom uses `ACTION_BAR_CLASS`. The red error box uses the danger well.
- **Search** (`search/page.tsx`, `SearchScreen`): search box and button in
  one toolbar `Card`; results as `ROW_CLASS` rows.
- **Sets** (`sets/page.tsx`, `sets/[key]/page.tsx`, `CopyMissing`,
  `GetChecklist`): set lines become `ROW_CLASS`; the "Show" tabs use
  `CHIP_CLASS`; the progress bar keeps `bg-surface-2` track with
  `shadow-recessed` and a `bg-accent` fill, 8px tall; Want / Wanted buttons
  keep `aria-pressed` and can drop the variant switch (secondary with
  `selected:` does it). The copy box uses `INPUT_CLASS`.
- **Manage** (`manage/**`, `ManageScreen`, `ActionSheet`, `DeletedList`,
  `UndoNotice`, `ExportLink`, `selection`): rows become raised cards with
  `shadow-control` and hover; on wide screens the table gets a `rounded-card`
  raised wrapper, a sticky `bg-surface-2` header row, `hover:bg-surface-hover`
  rows and `selected:` rows; hand-made links become `LinkButton`. Action sheet
  and `ForGoodSheet` use `SHEET_CLASS` (for-good keeps a `border-danger/40`).
  Bottom bar uses `ACTION_BAR_CLASS`.

## Group 2: home, scan, scans, locations, more

Files (only these): `src/app/(app)/page.tsx` (home),
`src/app/(app)/scan/**`, `src/app/(app)/scans/**`,
`src/app/(app)/locations/**`, `src/app/(app)/more/**`,
`src/components/dashboard/*`, `src/components/connections/*`,
`src/components/import/*`, `src/components/more/*`,
`src/components/nav/SignOutButton.tsx`, and in `src/components/items/`:
`BatchReportCard`, `BatchUpload`, `ScanActivity`, `ScanFlow`.
(`ScanQueueProvider`, `scan-queue.ts`, `scan-store.ts` are logic: leave them.)

- **Home** (`page.tsx`, `dashboard/*`): keep its "Card Vault" page title
  (same text) even though the top bar shows the name too. The collection value card is the
  hero: 36px tabular figure, the three source values as a small three-column
  stat grid in a recessed well instead of a sentence-like line (same words).
  "What you have" rows and "Break it down" rows use `ROW_CLASS` (they are
  links) or recessed stat tiles where they are not. Each section is a `Card`
  with `SectionTitle`; "See all" links go in the `SectionTitle` action as
  ghost `LinkButton`s. Charts: `DecadeBars` track 8px `bg-surface-2
  shadow-recessed`, fill `bg-accent`, labels `tabular`; `ValueChart` thin
  `stroke-border` grid, 2px accent line, no extra decoration.
- **Scan** (`scan/page.tsx`, `ScanFlow`, `BatchUpload`, `BatchReportCard`):
  mode choices (radio cards with `has-[:checked]`) use `SEGMENT_CLASS`
  (left aligned, `items-start`); the `BUTTON_LABEL` file pickers use
  `buttonClass`; thumbnails per the table; the queue list rows become raised
  `Card`s with status as a `Badge`. Save stays the single primary button.
- **Scans list** (`scans/page.tsx`, `ScanActivity`): each scan line a raised
  card with thumbnail per the table; failed ones use the danger badge.
- **Locations** (`locations/page.tsx`, `LocationForms`): the list
  (`rounded-xl border border-border`) becomes a `Card` with
  `divide-y divide-border` rows; the add form in its own `Card` with inputs
  and the button on one row from 360px up when it fits.
- **More** (`more/page.tsx`, `more/*/page.tsx`, `more/*`, `connections/*`,
  `import/*`): group the page into settings-style `Card`s with `SectionTitle`
  (Collection, Reading and sources, Account, Danger zone) using the existing
  headings; the hand-made link button (line 58) becomes `LinkButton
  variant="secondary"`; links to sub pages use `ROW_CLASS` with a chevron.
  Activity filters (`more/activity`) use `SEGMENT_CLASS`; its list keeps
  `divide-y`. `ResetForm`'s danger card gets `border-danger/40`. Connection
  cards: raised `Card`, status `Badge`. Import flow: steps as `Card`s, the
  file picker label via `buttonClass`.

## How to check

1. `npm run lint` and `npx tsc --noEmit`.
2. Build and look at every screen you touched at 390 x 844, light and dark,
   with sample data (the lead's preview tooling). No sideways scrolling, every
   control 44px, nothing lost or moved in meaning.
3. Run the tests next to the files you changed (`npx vitest run <folder>`).

# Releases: what is published, and how to go back

The live site is https://cards.moadab.com. It runs the commit on the `live` branch,
deployed only through Coolify. Every release has a tag. Before each release the live
data is copied into `/root/cardvault-db-backups/`. The version number at the bottom of
the app's pages shows the commit that is running.

Rules (kept on every release):
1. Back up the data, then push `work/product` to `live`, deploy through Coolify,
   wait for a healthy container, check item and scan counts are unchanged, tag it.
2. Add a row to the table below in the same step and push the tag.
3. `work/product` is pushed to GitHub after every finished task, so no work lives only
   on this server. `main` only moves when the owner says the live version is good.
4. Going back: `git revert` the merge on `live` (a new commit, no rewriting history),
   push, deploy through Coolify. Restore data from the backup only if data was damaged.

## Release numbers

The footer of every page (and the sign in page) shows the release number, for example
"Version 14.3 (0e61b13)": the number, then the first letters of the running commit.
A new feature release raises the first number, a fix release raises the second. The
number lives in `package.json` ("14.3.0" shows as "14.3"). Earlier releases got their
numbers afterwards, in the order they went live.

## Published versions (newest first)

| Number | Tag | Commit | Commit date | What changed | Data backup before it |
|---|---|---|---|---|---|
| 16.1 | redesign2-live | d5b12b8 | 2026-12-10 | Redo of the look at the owner's choice: pearl grey soft raised surfaces, steel blue accent (no green), colored icon tiles, smaller one-line rows, grouped More page, hero value card. | redesign2-20261209T2357 |
| 16.2 | recog-links-live | 67f81e9 | 2026-12-10 | Reading and links: a misread name takes the confirmed spelling (Mihael to Michael Jordan), the Ultra logo read a letter off names the set, basketball and hockey years as seasons (1993-94), search links without "#" and in eBay trading cards with a wider sold search, TCDB through a Google site search, one card per player name in many-card scans (13 items to 11). Bench: safety bar pass, owner scans 99 right, 0 wrong. | recog-links-20261210-022845 |
| 16.3 | links-no-login-live | cceffd9 | 2026-12-10 | Price links: sites that show prices without signing in come first (SportsCardsPro, a wider SportsCardsPro search, 130point, Google); eBay sold listings last, labeled that eBay asks for a sign in (owner: eBay links want login). | links-no-login-20261210-030851 |
| 16.0 | redesign-live | 0e1c553 | 2026-12-09 | Redesign: soft raised and sunk surfaces, new top bar and tab bar, clearer button states, richer home page, grouped More page, every screen restyled in light and dark. Cleanup: unused AI code removed, reset keeps photos and reader samples, safer uploads, password length check. | redesign-20261209T0242 |
| 15.0 | reading-b-live | 6593fff | 2026-12-08 | Reading rebuild: finds every card in a photo, cuts and turns it straight, reads year, brand, number and team from several signs, names checked against a free player table, a card files only when all four key fields are sure, reasons shown in Review, Read again button. | reading-b-20261208T2103 |
| 14.4 | reset-live | 0da75c0 | 2026-12-08 | Delete for good (one card or a selection), Empty the bin now, and a full reset page with a safety copy | delete-reset-20261208T1643 |
| 14.3 | footer-live | 174c54a | 2026-12-08 | The footer and the sign in page show the release number | footer-20261208T1437 |
| 14.2 | reading-a-live | 0e61b13 | 2026-12-08 | A card files by itself only when its surname is printed on both sides; the outside name lookup adds nothing | reading-a-20261208T0258 |
| 14.1 | product7-live | e1edff8 | 2026-11-27 | Duplicates never filed silently, sort applies at once, plain export labels, set counts | pre-product7 |
| 14.0 | product6-live | acfb0e6 | 2026-11-27 | Sets and checklists, Want marks, missing list | pre-product6 |
| 13.2 | product5-live | 504cbcc | 2026-11-25 | Fixes for the owner's failed scans of 2026-11-25 | pre-product5 |
| 13.1 | product4-live | d3cad77 | 2026-11-25 | Filters, Sold and Removed, Home breakdown | pre-product4 |
| 13.0 | product3-live | 81166fe | 2026-11-25 | Batch scanning, Review in groups | pre-product3 |
| 12.2 | product2-live | d3509db | 2026-11-25 | More sure marks, blank fields, bogus catalog suggestions | pre-product2 |
| 12.1 | product1-live | 560336f | 2026-11-25 | Catalog matching, photo fixes, price guide, import | pre-product1 |
| 12.0 | m12r-live | 9084b93 | 2026-11-16 | Local text reader replaces the old reader | pre-12r |
| 11.0 | m11-live | 75d3dda | 2026-11-16 | The exact version of a card | crd-20261116T121934Z-before-m11 |
| 10.0 | m10-live | 0b19b1d | 2026-11-16 | The card catalog | crd-20261116T100450Z-before-m10 |

Tag names and dates are commit dates; the row order is the deploy order.

## Built but not published yet

Nothing. The player table and the new card finder shipped in release 15.0 ("reading-b").

## Next numbers
- 16.0: the redesign.

## Reading rebuild release plan
- reading-a (done): filing guard.
- reading-b (done, release 15.0): finder wired in, turn and front or back by text, extra reading passes,
  player table, one decision rule for sure and unsure. Published after the final
  independent review.

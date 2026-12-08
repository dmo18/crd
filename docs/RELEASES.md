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

## Published versions (newest first)

| Tag | Commit | Commit date | What changed | Data backup before it |
|---|---|---|---|---|
| reading-a-live | 0e61b13 | 2026-12-08 | A card files by itself only when its surname is printed on both sides; the outside name lookup adds nothing | reading-a-20261208T0258 |
| product7-live | e1edff8 | 2026-11-27 | Duplicates never filed silently, sort applies at once, plain export labels, set counts | pre-product7 |
| product6-live | acfb0e6 | 2026-11-27 | Sets and checklists, Want marks, missing list | pre-product6 |
| product5-live | 504cbcc | 2026-11-25 | Fixes for the owner's failed scans of 2026-11-25 | pre-product5 |
| product4-live | d3cad77 | 2026-11-25 | Filters, Sold and Removed, Home breakdown | pre-product4 |
| product3-live | 81166fe | 2026-11-25 | Batch scanning, Review in groups | pre-product3 |
| product2-live | d3509db | 2026-11-25 | More sure marks, blank fields, bogus catalog suggestions | pre-product2 |
| product1-live | 560336f | 2026-11-25 | Catalog matching, photo fixes, price guide, import | pre-product1 |
| m12r-live | 9084b93 | 2026-11-16 | Local text reader replaces the old reader | pre-12r |

Tag names and dates are commit dates; the row order is the deploy order.

## Built but not published yet (on `work/product`)

| Commit | What | Used by the app yet? |
|---|---|---|
| f16c72d to a25dfbb | Bundled player table (75,249 pro players, free public data, licence notice) | No, wired in later |
| 57c5d35 to 1dc58ba | New card finder and straight cut (OpenCV in the reader worker) | No, wired in by Task 6 |

These two are inert, so they are published together with the work that uses them
(next release, "reading-b"), after the milestone review and a backup.

## Reading rebuild release plan
- reading-a (done): filing guard.
- reading-b: finder wired in, turn and front or back by text, extra reading passes,
  player table, one decision rule for sure and unsure. Published after the final
  independent review.

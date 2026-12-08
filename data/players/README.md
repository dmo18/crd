# Bundled player table

`players.tsv.gz` is a plain table of players, used by the card reader to check
a name it read (`src/lib/free/players.ts`). It holds no photos, no prices and no
personal data beyond what the sources publish about professional players.

Built by hand with `npx tsx scripts/build-players.ts` (never by the app, the
tests or the image build). The script keeps what it downloads in a scratch
folder outside the repository, waits two seconds between outside calls, and
gives the same bytes for the same input. The file is checked in.

Columns, tab separated, one player per line, sorted, no header:
sport, last name, first name, given names (space separated), nicknames
(separated by `|`), suffix, birth year, first season, last season.
Empty means unknown. Accents in names are kept as the source has them.

## Sources, fetched 2026-12-08, no key and no sign up

### Baseball: Chadwick Baseball Bureau Register
- Address: https://github.com/chadwickbureau/register (files read from
  https://raw.githubusercontent.com/chadwickbureau/register/master/data/people-0.csv
  to `people-f.csv`, 16 files)
- Kept: people with a first MLB season (`mlb_played_first`). Columns used:
  name_last, name_first, name_given, name_suffix, name_nick, birth_year,
  mlb_played_first, mlb_played_last.
- Rows: 23,803 people with a first MLB season; 23,793 rows after the build
  removes lines that are identical in every column.
- Licence: Open Data Commons Attribution License v1.0 (ODC-By 1.0),
  https://opendatacommons.org/licenses/by/1-0/
- Credit and licence notice (the licence asks for credit and that its notice
  stays with the data, which section 4.2 allows in a file next to it):

  > The baseball rows of `players.tsv.gz` come from the Register of the
  > Chadwick Baseball Bureau, https://github.com/chadwickbureau/register .
  > This dataset is made available under the Open Data Commons Attribution
  > License: http://opendatacommons.org/licenses/by/1.0/
  > Card Vault changed the data by keeping only some columns and people, and
  > joining them into one table. The data is provided as is, with no warranty.

  The register has no LICENSE file; its README carries the sentence above.

### Basketball, hockey, football: Wikidata
- Address: https://query.wikidata.org/sparql (public query service, plain
  HTTPS GET, no key). Data about people comes from https://www.wikidata.org
- Selection: people with a Basketball Reference NBA id (P2685); with an
  NHL.com id (P3522) or a Hockey Reference id (P3598); with a Pro Football
  Reference id (P3561).
- Fields: English label, family name (P734), given names (P735), birth name
  (P1477), nickname (P1449), birth year (P569), work period start and end
  (P2031, P2032; often empty).
- Surname: the family name when Wikidata has one and the label contains it,
  else the last word of the label. "Jr.", "Sr.", "II", "III", "IV" go to the
  suffix. First name: the label word before the surname.
- Ids found, then rows kept (rows with no English label are dropped, lines
  identical in every column are merged): basketball 9,745 ids, 9,456 rows;
  hockey 14,352 ids, 14,143 rows; football 28,919 ids, 27,857 rows.
- Method note: the ids of each sport are listed first, then the details are
  asked for in pages of 150 ids (a longer web address is refused by the
  service). The plan's 5,000 rows a page did not work: a sorted, paged query
  over the whole set timed out.
- Licence: CC0 1.0 (public domain dedication, no conditions),
  https://creativecommons.org/publicdomain/zero/1.0/ . Wikidata's own terms:
  https://www.wikidata.org/wiki/Wikidata:Licensing

## Totals
The file has 75,249 rows: 23,793 baseball, 9,456 basketball, 14,143 hockey,
27,857 football. Before merging lines that are identical in every column the
sources gave 23,803, 9,472, 14,149 and 27,877. Text about 3.0 MB, zipped
about 0.75 MB.

## If this app is ever shown to the public
The ODC-By licence (section 4.3) asks for this credit line wherever the
data or a work made from it is shown:

> Contains information from Chadwick Baseball Bureau Register
> (https://github.com/chadwickbureau/register) which is made available under
> the ODC Attribution License (http://opendatacommons.org/licenses/by/1.0/)

The baseball part must stay under ODC-By if the table is ever published, and
it cannot be sublicensed. No share-alike duty applies: other parts of the app
may keep their own licence. The Wikidata part (CC0) has no conditions.

## Looked at and not used
- nflverse players (CC BY 4.0, 26,512 rows, starts in 1974, so older football
  is missing; Wikidata covers it with a simpler licence).
- Lahman database (CC BY-SA 3.0, share alike; Chadwick has the same people
  with given names).

## Known limits
Wikidata labels can be wrong or odd (one football row has a stray label).
The table only confirms or completes a name together with other signs on the
card; it never gives a year.

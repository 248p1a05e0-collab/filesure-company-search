# Company search

A single-page company register search: type a name, an earlier name, or a company
number and get the matching companies back. Built as the FileSure take-home
project from `careers.filesure.in/project`.

Live page: **https://248p1a05e0-collab.github.io/filesure-company-search/**

No build step, no framework, no network calls. The page is three files of plain
HTML, CSS and JavaScript plus one JSON file holding the register, so it runs
straight off any static host.

## The data

`data/companies.csv` is the register extract supplied with the project: 600
companies, 10 states, with company number, registered name, former name, state,
incorporation date, status and paid-up capital.

`tools/build_data.py` turns that CSV into `data/companies.json` and adds the
fields the search uses (folded name, tokens, folded former name, tokens of the
former name). Rebuild it after editing the CSV:

```
python3 tools/build_data.py
```

Facts about the extract that shaped the design:

- 132 names appear twice. Both rows are real and both are returned.
- 90 companies have a former name, and people search by the name they remember.
- Statuses are Active (339), Amalgamated (91), Strike Off (85) and Under
  Liquidation (85).
- The company number is 21 characters (e.g. `U63241UP2023PTC100000`), so a
  partial number is a useful query, not just the whole thing.

## How the search works

`assets/search.js` holds all of it and touches no DOM, so the same file runs in
the browser and under node in the tests.

1. **Numbers first.** If the query looks like a company number (has digits,
   at least 4 characters once punctuation is stripped), an exact hit scores 1, a
   prefix 0.9, a substring 0.74. A number query never falls through to fuzzy
   name matching, so it cannot return a wall of near misses.
2. **Names are compared token by token.** Both sides are folded (accents,
   case, punctuation) and legal suffixes are dropped, so `Pvt Ltd`,
   `Private Limited`, `India`, `and`, `Corporation` and friends do not affect
   the match.
3. **Each query word is scored against the best company word**: exact 1,
   prefix 0.94, contained 0.82, one edit away 0.78, two edits (long words) 0.58,
   otherwise trigram similarity. Coverage of the query words is weighted
   harder than the average word score, so a company that matches only one word
   of a three-word query ranks below one that matches all three.
4. **Former names are searched in the same pass**, scoring slightly lower
   (0.96) so a live name wins a tie. A company found by its old name says so in
   the result.
5. **Ranking** is score, then exact registered name, then status (Active,
   Amalgamated, Under Liquidation, Strike Off), then name. Twins therefore come
   back next to each other instead of one hiding the other.
6. Anything below a 0.42 score is dropped. If nothing clears the bar the page
   says so and offers the closest names rather than an empty screen.

The whole register is in memory, so filtering and ranking 600 rows on every
keystroke is instant and no request leaves the page.

## What is on the page

- Search box with example queries, a clear button, and matched words
  highlighted in the results.
- Filters for state and status, with counts, and a reset.
- A result row shows name, company number, state, incorporation date, status
  and paid-up capital; clicking it opens a detail panel with the full record
  including the former name.
- An empty state that explains what can be searched and offers to browse all
  600 companies.
- The query, filters and open company live in the URL (`?q=...&state=...&open=...`),
  so a result can be linked or reloaded.
- Keyboard: arrow keys move through results, Enter opens, Escape closes.
- Mobile layout down to 390px wide; the detail panel becomes a full-height sheet.

## Tests

```
node tests/search.test.js
```

12 checks over the pure logic: exact name, typo tolerance, former-name search,
partial number, twins both returned, suffix-insensitive match, ranking order,
and the no-match threshold.

## Layout

```
index.html            page shell and copy
assets/styles.css     all styling
assets/search.js      pure search and ranking logic (UMD, node-testable)
assets/app.js         DOM wiring: filters, results, detail panel, URL state
data/companies.csv    register extract as supplied
data/companies.json   generated index the page loads
tools/build_data.py   CSV -> JSON, adds search fields
tests/search.test.js  node test file
ai-chats/             the AI conversations used to build this
```

## Limits

- Client-side only: fine for 600 rows, would want a server-side index in the
  tens of thousands.
- The fuzzy matching is tuned to company names in this register. It tolerates
  typos and word order, not phonetic spellings.
- No sorting control on the result list; relevance order is the point of the
  page.

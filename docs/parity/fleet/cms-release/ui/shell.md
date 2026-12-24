# UI round: frame, shared parts and Home

Branch `ui/shell`. Numbers (N1, L4 ...) are facts of `UI-REFERENCE.md`, which holds their mark and source.
Severity: S1 blocks work, S2 a person notices, S3 detail. "Was" is the state at 04577585.

## Frame

| Ref | Was | Sev | Now |
|---|---|---|---|
| N1 N2 | Dark top bar with search, alerts, store; light rail; grey page | S2 | No top bar; dark navigation, page as a white sheet |
| N3 | Store picker at the top right, no collapse button | S2 | Order as N3, with our "Add" row above Settings (ours) |
| N4 N5 | 13 px rows, 28 px, count in the words of the row | S2 | 30 px rows, count as a round badge at the end |
| N6 N7 N13 | Rail could not be folded | S2 | Folds to 54 px, remembered on the device, names on hover and focus |
| N8 | Own order | S3 | Kept |
| N10 | A field that opened a results page | S2 | Dialog on Ctrl/Cmd+K: results while typing, kinds as chips, last searches, clear. Reads the same lists as the results page |
| N11 | A bell with a number and no list | S2 | List of what waits: unread messages, comments to approve. One or all can be marked read. "Read" is kept on the device, not on the server |
| N12 | Menu with all stores | S3 | Five stores, "All stores" leads to the page that lists them |
| N14 | A menu button in the top bar | S2 | Bar under the page: Home, Search, More. Store and alerts at the head of Home |

## Shared parts

| Ref | Was | Sev | Now |
|---|---|---|---|
| P1 P4 P5 | One large title on every page | S2 | Slim row; lists have the title in it, also those with a way back; records below it |
| P2 | Every secondary action was a button | S2 | `moreActions`; on phones the others fold into it |
| P3 | Previous and next arrows | S3 | Not built. No record page reads its neighbours |
| P6 | - | S3 | Not built |
| S1-S4 | Headings inside cards, cards in the side column | S2 | Heading above the card; side column with thin lines |
| S6 S7 S9 S10 S11, 4b | 14 px text, 8 px corners, fields and buttons of many heights | S2 | The sizes of section 4b; on phones fields are 40 px high and 16 px, for a thumb and against zooming |
| S12 | Dark mode | S3 | Kept; its look has no measure |
| L1 | Search and filters always open | S2 | Tabs, then one button for search and filter, one for sorting |
| L3 | Built-in views only | S2 | Dialogs for own views; drawn when the list passes `viewActions` |
| L5 | Bulk bar above the table | S2 | In the place of the column heads, last ones under "..." |
| L7 | A phone scrolled the table sideways | S2 | Rows as a list, still read out as a table |
| 5.1 | No "Learn more" line | S3 | Not built: there is no help page to lead to |
| 5.5 | An empty list: small text at the left | S2 | Heading, one line and one button in the middle of the card, one part for all lists; nothing matches has its own words and "Clear". `list-head-and-empty.test.mjs` |
| 5.4 5.6 5.7 | Dialog without a cross; bar over the whole width; no toast | S2 | Dialog with a cross; floating bar; toast that waits while pointed at |

## Different on purpose

| What | Why |
|---|---|
| Field borders are darker than the hairline of the reference | A field must be told from the page by those who see little contrast |
| Phone fields 40 px high with 16 px text | A thumb, and no zooming |
| The box that picks all rows has its words beside it on a phone | A line with a box and nothing else says nothing. The reference there: UNVERIFIED |
| "Hidden" and "Draft" in the info tint | The measure names the tone, not which word has it: UNVERIFIED |

## Function faults found

| Fault | Sev | State |
|---|---|---|
| A word typed under a view dropped the view's filter while its tab stayed selected | S1 | Repaired, `list-views.test.mjs` |
| Another tab kept the last search, so it showed too few rows | S2 | Repaired, same test |
| Fast typing in a list's search could lose letters | S2 | Repaired; no test of its own |
| Picked rows stayed picked when no longer shown, so a bulk action could reach them | S1 | Repaired, `list-picked.test.mjs` |
| Home, analytics and growth said "nothing to show" when their cards could not be read | S2 | Repaired, `alerts-and-search.test.mjs` |
| Home wrote numbers and "days" in English in every language | S2 | Repaired, same test |
| Every browser tab had the same name (found by qa) | S2 | Repaired for pages in a frame, `window-title.test.mjs`; settings and sign-in screens add their line on ui/settings |
| Lists on a phone put any cell with a badge beside the name and cut its text (found by pages) | S2 | Repaired, `list-phone-table.test.mjs` |
| No way past the navigation for the keyboard (found by qa) | S3 | "Skip to content", `links-and-menus.test.mjs` |
| A box asked for one edge drew a frame (found by types) | S3 | Repaired, `box-edges.test.mjs` |

## Left

- "Select all results" beyond the page: no list has an action on all results in the API.
- What has been read among the alerts is kept on the device, not on the server.
- A cell that holds bare text and then a state is still taken for a state on a phone: a stylesheet cannot see bare text. No list has one.

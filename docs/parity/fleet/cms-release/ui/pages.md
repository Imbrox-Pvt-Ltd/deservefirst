# UI parity: pages, files, menus, redirects, messages

Role `pages`. Base `04577585`. Read on 2026-12-25. Marks as in `../REFERENCE.md`; keys such as [files] are its links.
S1: a function is broken. S2: clearly different. S3: a detail.

| # | Screen | What the reference does | What ours does at the base | Size | Repairs | State |
|---|---|---|---|---|---|---|
| F1 | File picker | The library's filters work in the picker too. VERIFIED [files] | Search only, newest first | S2 | pages | done |
| F2 | File window | A download button saves the original. VERIFIED [files] | Only "Open file"; a picture opens in a tab | S2 | pages | done |
| F3 | Files | Folders with subfolders, Move to. VERIFIED [files] | None. Needs a table and a migration | S2 | API developer | done, with the API of role lists |
| F4 | Files, pages, redirects | Save a filter set as a view of one's own. VERIFIED [list-views] | Fixed tabs only | S2 | shell, API | done; redirects: a view keeps the search, not the date |
| F5 | Files | "Is not", and several values in one filter. VERIFIED [files] | One value for each filter | S3 | shell | left |
| F6 | Files | Rename changes the address, and the old one stops working. VERIFIED [files] | The address stays, so nothing breaks | - | keep ours | decision |
| M1 | Menu item window | Link: choose a kind, then one of its records. VERIFIED [menus-edit] | One mixed list of every record | S2 | pages | done |
| M2 | Menu editor | The section is called "Menu items". VERIFIED [menus-edit] | "Items" | S3 | pages | done |
| M3 | Menu editor | A trash icon removes an item, after a question. VERIFIED [menus-edit] | The word Remove, after a question | S3 | pages, icon from shell | done |
| M4 | Menu editor | A save is required after 200 changes. VERIFIED [menus-edit] | No limit | - | keep ours | decision |
| M5 | Deleting a page or post | Menu items that lead to it are deleted too. VERIFIED [pages] [menus-edit] | They stay, marked as leading nowhere, and the question says so | S2 | lead decides, API | keep ours (lead); known difference, put to the owner |
| R1 | Redirects | Button "Create URL redirect". VERIFIED [redirects] | "Add redirect" | S2 | pages | done |
| R2 | Redirects import | Add file, Upload file, review, Import redirects, summary, Close. VERIFIED [redirects] | A text box and one button; nothing to review | S2 | pages | done |
| R3 | Redirects export | A window: which redirects, which kind of CSV. VERIFIED [redirects] | Downloads every rule at once | S2 | pages | done |
| R4 | Redirects | A Date added filter. VERIFIED [redirects] | None, and the date is not shown | S2 | pages | done |
| R5 | Redirects | Clicking a redirect opens it. VERIFIED [redirects] | Only a small Edit button | S2 | pages | done |
| R6 | Redirects | Bulk action "Delete selected redirects". VERIFIED [redirects] | "Delete" | S3 | pages | done |
| P1 | Pages list | Column names and order: UNVERIFIED | Title, Visibility, URL, Updated | - | keep ours | - |
| C1 | Messages | A contact message is emailed; no inbox is described. VERIFIED (help page on contact pages) | Emailed, and kept in an inbox | - | keep ours | - |
| F7 | Files | One sort button. VERIFIED [list-views] | A second row with a menu "Newest first" | S3 | pages | done |
| F8 | Files | A column of references. UNVERIFIED | None: usage is a reading of all content, too slow for each row | S3 | API | left |
| F9 | Files | Name and type under each other. UNVERIFIED (measure) | Name only | S3 | pages | done |
| F10 | Files, redirects | The whole row opens the record. VERIFIED [table] | Only the name | S2 | pages | done |
| M6 | Menus | "Create menu". UNVERIFIED | "Add menu" | S3 | pages | done |
| R7 | Redirects | - | Fault: in French the column "Créée le" held "Automatic" or "Manual", never a date | S2 | pages | done |
| E1 | Files, redirects | An empty list offers the main action; "nothing matches" says how to change it. VERIFIED [empty-state] | Words only | S2 | pages | done |
| P2 | Page editor, menu editor, message | Duplicate and Delete behind "More actions". VERIFIED (measure) | A row of buttons, one of them red | S2 | pages | done |
| U1 | Uploads | - | Fault: an upload cut while it was sent spoiled the connection for the next try | S1 | pages | done in Chromium; the case seen in WebKit is not reproduced, no matching WebKit here |
| F11 | Files | - | Fault: a file uploaded in an open folder went to the top of the library | S1 | pages | done |
| F12 | File picker | - | Fault: a picker of pictures showed no folders, and every file in one heap | S2 | pages, API | done |
| M7 | Menus | - | Fault: a new menu nobody answered for said to reload, which empties the form | S3 | pages | done |
| E2 | Page editor | - | The arrow back asked with the browser's own question, not ours | S3 | pages | done |

UNVERIFIED and therefore not claimed: the order of the kinds in the link picker, the names of the export choices, the
periods of the date filter, the layout of every window. They follow the reference's general pattern.

# Gap list: settings, account, signed-out screens

Role `settings`. Marks: VERIFIED (public help page), VERIFIED-CAPTURE (pictures under REQUIREMENT/, addresses in PLAN/01),
UNVERIFIED (nobody has seen it; ours follows UI-REFERENCE 5.3). Sizes: S1 function broken, S2 clearly different, S3 detail.

| # | Screen | What the reference does | What we did | Size | State |
|---|---|---|---|---|---|
| 1 | Settings frame | Main navigation stays, list beside the page, no cross; phone: list, then page with a way back. UNVERIFIED in detail (5.3) | Close button, list in a card, "All settings" toggle on narrow screens | S2 | Repaired |
| 2 | Settings cards | Heading and explanation above the card (S2 of the measure) | Both inside the card | S2 | Repaired for every section |
| 3 | General | One save bar for the page. VERIFIED | Three cards with a Save each | S2 | Repaired; only changed fields are sent |
| 4 | General, French | - | No answer from the API was said in English | S2 | Repaired |
| 5 | General: order ID format, backup region | Order ID format VERIFIED, backup region VERIFIED-CAPTURE | Not there: commerce | S3 | Out of the release |
| 6 | Languages | List, Add language, per row make default and remove. VERIFIED | Checkboxes and a Save; default in General | S2 | Repaired: a "..." menu per row |
| 7 | Languages: publish and unpublish | Two states. VERIFIED | A listed language is published; there is no unpublished state in the data | S2 | Left: API and storefront |
| 8 | Users | List with "Add users" leading to a page; not accepted is "Pending". VERIFIED | Two cards, form under the list, "Invited" | S2 | Repaired |
| 9 | Users: several addresses at once | "Add" per address. VERIFIED | One address at a time | S3 | Left: API takes one |
| 10 | Roles | Under Users: Add role, name, description, permission groups, Duplicate, Delete with a question. VERIFIED | Flat checkboxes on the organisation page only, no description, delete without a question | S2 | Repaired in the store's settings. The organisation page (platform) still has the old card |
| 11 | Roles | - | Editing a role on the organisation page wiped its description | S1 | Repaired in the API, with a test |
| 12 | Role category (store, organisation) | Chosen when made, fixed after. VERIFIED | No such field | S3 | Left: API |
| 13 | Policies | "Written policies", one row each, editor, Save publishes. VERIFIED | Same function, title "Store policies", no lines between rows | S3 | Repaired in look |
| 14 | Policies: "Insert template" | VERIFIED | None. Needs legal texts somebody answers for | S2 | Left: a decision of the owner |
| 15 | Domains | "Connect existing domain" opens a dialog, then "Connect domain". VERIFIED. Status words UNVERIFIED | Form always open, one card per domain | S2 | Repaired: one list, primary first |
| 16 | Account, security | Password, two-step, devices with "This device" and log out. VERIFIED-CAPTURE | No password change, no devices | S1 | Repaired on the routes of `ui/api-account` |
| 17 | Account | Photo, phone, own time zone, second email, sign-in services. VERIFIED | Not there | S3 | Left: API and storage |
| 18 | Log in, two-step | Address box with "Change email", forgotten password under the field, "New here" row, legal line at the foot. VERIFIED-CAPTURE | Links scattered under the form | S2 | Repaired |
| 19 | Sign up | Heading over the card, large fields with the label inside, country under the card. VERIFIED-CAPTURE | Heading in the card, ordinary fields | S2 | Repaired |
| 20 | Sign up | "Create account" stays closed until the password is good. VERIFIED-CAPTURE | It is open and says what is wrong | S3 | Kept on purpose: a closed button explains nothing |
| 21 | Sign in | Links to terms and privacy. VERIFIED-CAPTURE | None: the platform has no such pages | S2 | Left: a decision of the owner |
| 22 | Store picker | On the dark frame, rows with initials, Create store. VERIFIED-CAPTURE | White page with cards, no way to create a store | S2 | Repaired; Create store only for those who may |
| 23 | Create store | Chips with + and a tick, name optional, back arrow. VERIFIED-CAPTURE | Buttons that stay pressed, no arrow | S3 | Repaired, without the arrow: "Log out" is the way back of a person without a store |
| 24 | First store | Illustration. VERIFIED-CAPTURE | None | S3 | Left |
| 25 | Devices | Browser and system of each. VERIFIED-CAPTURE | The API was told the web server's name instead of the visitor's browser: every line said "Unknown device", with a time in UTC | S1 | Repaired |

Nobody has seen the live reference. "Repaired" means: built after the mark in the second column, tested, and seen in our own browser.

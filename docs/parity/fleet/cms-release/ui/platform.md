# Gap list: superadmin, partner area, developer dashboard, organization

Seat `platform`, branch `ui/platform`. Marks and look follow [UI-REFERENCE.md](../UI-REFERENCE.md); "5.x" is a
section of it. Sizes: S1 a function is missing or loses something, S2 structure or look, S3 later.
The superadmin has no public model, so its measure is our own store admin (5.1 to 5.7).

## Superadmin

| Screen | The measure | What we did before | Size | State |
|---|---|---|---|---|
| Modules, list | 5.1: tabs, search, table to the edges, whole row opens | Cards of rows; state only as a word, "needs" and "needed by" on every row, a standing warning | S2 | Done: a counted tab per state, sorted by name, one badge, who has it, what it depends on |
| Module, detail | 5.2: two columns; 5.6 save bar | One column. A release the server must refuse was asked about, confirmed, and then refused | S1 | Done: said at once, with a link to the module that has to change first; Save leads to that reason |
| Store, its modules | One line, one badge a module | Two badges, long sentences, in the order of the code | S2 | Done |
| Home | Counts that lead somewhere | A line of three links | S2 | Done |
| Search | Finds what the lists hold | No people | S3 | Done, for an operator who may read users |
| Apps | 5.4: a dialog for a decision; 5.5 | Suspending opened a card at the top of the page, away from its row | S2 | Done |
| On a phone | One way between screens | A row of buttons above, and the same six in the bar | S3 | Done: the bar only |
| Scope requests | 5.5 | A plain card | S2 | Done |
| Users, stores, apps: red buttons in every row | Red text in rows, filled red only in the dialog | Filled red | S2 | shell, in the kit |

## Partner area

Marks: VERIFIED-CAPTURE, `REQUIREMENT/PARTNER-FLOW` and `create-organization*`, where nothing else is said.

| Screen | What the reference does | What we did before | Size | State |
|---|---|---|---|---|
| New organization | Three questions, all kept | Focus, country, region and job title were asked for and thrown away | S1 | Done, migration 0042 |
| New organization, focus | Five radio buttons, Next at right | A select, Next over the full width | S2 | Done |
| New organization, contact | Two columns: name, job title, address / email, profiles, phone; the button waits for the agreement | Name, job title, website; the button could be pressed without it | S2 | Done. The website moved to Settings |
| New organization, waiting | "Creating your partner organization" | A spinning button | S2 | Done |
| New organization, agreement | The text of a partner agreement behind a link | A tick for an agreement that we do not have | S1 | The words now say what is agreed to: acting for the business. A real text is the owner's to give |
| New organization, updates by mail | A tick for messages | Nothing | S3 | Not built: nothing sends them |
| Start | "Logged in as {email}" | "Signed in already" | S2 | Done. "Join an existing" stays disabled on purpose |
| Home | "Verify your business email address" until it is done; later payouts, referrals, revenue, news | Our own tiles | S3 | Not built: there is no verification of a business address. API developer |
| Settings | Taxes, invoices, billing, API clients, command-line token (PLAN/01 3.7) | Name and role, nothing to change | S1 | Done for what we store; the rest needs an API developer |
| Accounts | One place to create an organization | A form of its own with only a name; no tab title, no main region | S2 | Done: leads to the wizard |
| Stores, Team on a phone | 5.1 | Two lines drawn over each other | S1 | Done |
| Any form | | Leaving by the rail threw away what was typed | S1 | Done, for the whole partner frame |

## Developer dashboard

| Screen | What the reference does | What we did before | Size | State |
|---|---|---|---|---|
| Stores | One list with tabs; create from the header. VERIFIED-CAPTURE, PLAN/01 3.6 | Two page titles, two empty states, a form under the list, refusals in English | S1 | Done: one title, one list, a dialog that keeps the words |
| Stores, columns | Store, type, status, owner, plan, feature preview, created | Store, access, reach | S3 | API developer: the list does not carry the rest |
| Stores, client transfer | A tab | Hidden on purpose in this release | | Left |

## Organization

| Screen | What the reference does | What we did before | Size | State |
|---|---|---|---|---|
| Roles | | Deleting a role asked nothing | S1 | Done: a dialog |
| Details | Name, business entities, stores. Users, roles and security have pages of their own. VERIFIED-CAPTURE, PLAN/01 3.3 | All on one page | S3 | Open: needs routes in `packages/contracts/src/urls.ts` and the settings seat's staff list |
| Security | Rules for the whole organization | Nothing | S3 | Open: API developer |
| No organization, or somebody else's | | An error in English | S2 | Done: the page for a missing address, which keeps the frame where there is one |

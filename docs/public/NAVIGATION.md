# Finding your way around

**Audience:** store owners and staff · app and theme developers · platform operators.
**Status:** describes the admin as it ships today. Sections marked *not in this install* say so on
screen too — this document does not promise anything the product does not do.

---

## 1. The idea in one paragraph

The admin has one left rail. The order of its sections is the same in every store. Which sections a
store sees depends on the modules it has and on what the signed-in person may open. A store without
a module never sees its entries, and a section with nothing left in it is not drawn.

---

## 2. For store owners and staff

### The left rail, top to bottom

| Section | What lives there | In this install |
|---|---|---|
| **Home** | Where you land. Your store's summary. | yes |
| **Orders** | Orders, and *Drafts* beneath it | yes · Drafts not yet |
| **Products** | *Collections · Inventory · Purchase orders · Transfers · Partner catalogs* | yes |
| | *Gift cards* | not yet |
| **Customers** | *Segments · Companies* (Companies is your business-to-business customer records) | yes |
| **Growth** | Dashboards built from whatever your modules contribute | yes |
| **Discounts** | Discount codes and automatic discounts | not yet |
| **Content** | *Metaobjects · Files · Menus · Blog posts* | yes |
| **Markets** | Selling into more than one country or currency | not yet |
| **Finance** | Money in and out | not yet |
| **Analytics** | Reports | yes |
| **Online Store** | *Themes · Pages · Preferences* — grouped under *Sales channels* | Themes and Pages |
| **Agentic** | Assistant and AI shopping surfaces — grouped under *Sales channels* | not yet |
| **Apps** | Apps you have installed, each adding its own entry here | yes |

Rows marked *not yet* are not drawn. **Manage blogs** is a button on Blog posts, and **URL
redirects** is a button on Menus; neither has a row of its own. On a phone the rail opens from the
menu button at the top left.

Below those, pinned to the bottom and always in the same place:

| | |
|---|---|
| **Add** | Create anything — a product, a page, a customer — without first finding its section |
| **Settings** | Opens over the admin. Your place stays behind it; closing returns you there |

**Add only ever offers what you can actually create.** It lists the record types your store has
*and* your role permits, so nothing in it can fail on arrival. If a type you expect is missing, it
is a permission or a module, not a bug — the same two reasons anything else is missing from the rail.

### Two things worth knowing

**An old link can lead to a section your store does not have.** The page says it is not available
for this store. Nothing is broken and no data is lost: ask your administrator to turn it on.

**A section you cannot see is a permission, not a fault.** Staff accounts only show what their role
allows. If a colleague can see Finance and you cannot, that is your role, and your administrator
can change it.

### Settings

Settings opens as a layer over the admin with its own searchable list of sections — twenty-one rows,
in this order, less the ones whose module your store does not have. Your organisation comes first, because it contains the store rather than the other
way round: **Organization** and **Users**. Then the store's own: General, Plan, Billing, Payments,
Checkout, Customer accounts, Shipping and delivery, Taxes and duties, Locations, Markets, Apps,
Sales channels, Domains, Customer events, Notifications, Metafields and metaobjects, Languages,
Customer privacy, and Policies.

Each settings screen has **its own real web address.** You can bookmark the tax screen, or send a
colleague a link to it, and it opens exactly there.

---

## 3. For app and theme developers

### Your app's entry

Apps appear under **Apps**. You do not place the entry yourself — you declare it in your app's
manifest and the platform puts it there. One consequence worth planning for: **if the merchant
disables your app, your entry and your routes both disappear.** Not a 404, not a blank screen —
the platform stops serving them. Do not build a flow that assumes your entry is reachable.

### Addresses are stable and shareable

Every screen's state lives in its address. A filtered, sorted, paginated list is fully described by
its URL, so:

- a bug report can be a link, and it reproduces
- deep links survive sign-in — you are returned to the address you asked for, not to Home
- an old address keeps working: renaming a **page** or a **product** records a permanent redirect
  automatically, so links you published stay alive. **Blog posts do not yet** — their address needs
  the blog's own handle, which the rename event does not carry. Renaming one breaks its old links,
  so add the redirect by hand until that is fixed.

Addresses that moved are redirected rather than broken. We treat a dead link as a defect.

### What the rail guarantees

| Guarantee | What it means for you |
|---|---|
| Fixed order | Sections keep their order in every store. A missing one leaves no gap. |
| Permission per entry | Each entry declares the permission it needs. No entry is decorative. |
| Honest emptiness | Nothing links to a feature that is not installed. |
| Translated at the edge | Entries carry a translation key, so the rail is in the reader's language. |
| No orphans | Automated checks fail our build on an entry whose route does not resolve, and on two entries claiming one address. |

### Reporting a navigation problem

Send the **address**, the **section**, and what you expected. Because state is in the address, that
is usually enough to reproduce without access to your store.

---

## 4. For platform operators

### What you control

Module availability per store, through the platform CLI:

```bash
platform module:states              # what is on, per store
platform module:enable  <module>    # an entry and its routes appear
platform module:disable <module>    # both vanish — with a required reason
```

A disable requires a reason, and the reason is stored. "Why is Finance missing in this store?" is
an answerable question.

### What to expect when you disable a module

The entry leaves the rail, its settings row and its search results go with it, and the routes stop
being served. A merchant who opens one of its addresses is told it is not available for this store.

### Answering "what can this user see?"

Three endpoints answer it without signing in as anybody, using your own session:

| | |
|---|---|
| `GET /platform/navigation?shell=store` | Every module's navigation entry, each with `permitted` — whether the calling seat may open it |
| `GET /platform/navigation?handle=<store>` | The same, plus the core rail. Each core row also says whether the store has a module for it (`available`) |
| `GET /platform/module-access` | Every module, whether this store has it, and the admin addresses it owns |
| `GET /platform/permissions` | The permission vocabulary the platform declares, the grants this seat holds, and `undeclared`: anything held that nothing declares |

`undeclared` should normally be empty. It exists because the opposite mistake is the quiet one: a
permission string that matches nothing fails closed and silently, so a control simply never appears
for anybody and no error is logged anywhere.

### The administrative interface

Module and tenant controls are **CLI and API only**. A visual platform admin is deliberately not
built; the trigger to build it is the first store we do not own ourselves, because "disable this
module for every store" is an action whose blast radius somebody should see before pressing it.

---

## 5. Our standard

Three commitments, in plain terms:

1. **The order does not change.** Sections keep their names, their order and their addresses. If
   one must move, the old address redirects — permanently, not for a grace period.
2. **Nothing is decorative.** A control that cannot do anything is not shown. A button that saves
   nothing is a defect, not a placeholder, and we treat it as one.
3. **Missing is stated, never implied.** A feature you do not have says so, by name. You should
   never have to click something twice to learn it does nothing.

*Naming: this document refers to the platform our admin is modelled on as the reference commerce
platform. Our published material does not use third-party platform names.*

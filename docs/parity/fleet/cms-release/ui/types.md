# Content types and custom fields: gaps against the reference

Role `types`, 25 December 2026. Measure: `UI-REFERENCE.md` (lead) and the public help pages below, read on that day.
S1 function broken, S2 clearly different, S3 detail. Who: `types` unless named.
"proved" means tried by hand of a script in a browser on the joined preview, in a store of its own, and read back from the API; the rest is repaired and covered by a test only.

| # | Screen | Reference | Ours at 04577585 | Size | State |
|---|---|---|---|---|---|
| T1 | Content types | A definition opens its **entries**; there "Add entry" (VERIFIED [entries]) | A row opened the definition, with the entries under it | S2 | repaired, proved |
| T2 | Content types | "Add definition" (VERIFIED [definition]) | "Add content type" | S3 | repaired, proved |
| T3 | Content types | - | The column Description could not be filled on any screen | S1 | repaired: both forms have it; proved |
| T4 | New type | Name, type, fields, field options and options on **one** page, one Save (VERIFIED [definition]) | Options only after the first save | S2 | repaired, proved |
| T5 | Type, fields | One line a field: drag handle, label, kind, asterisk for required; the line opens for description and rules; "Add field" under them (VERIFIED [definition]) | Four lines a field, always open; two arrows | S2 | repaired, proved |
| T6 | Type, fields | One kind, then "One value" or "List of values" (VERIFIED [field definition] for fields; UNVERIFIED for types) | 33 kinds in one flat list | S2 | repaired; kinds are grouped under headings; proved |
| T7 | Type | Sections "Field options" (display name, thumbnail) and options of the type (VERIFIED [definition]) | Display name beside the name, thumbnail among settings | S2 | repaired, proved |
| T8 | Type | Save bar while something is unsaved (VERIFIED, UI-REFERENCE 5.6) | A Save button that is always there, no Discard | S2 | repaired, proved |
| T9 | Entry | Status is a drop-down, Active or Draft; new ones are Active (VERIFIED [entries]) | Visible and Hidden as radio buttons; new ones Hidden | S2 | repaired; whoever may not publish still starts a draft; proved |
| T10 | Entry | Back and Delete lead to the entries (follows from T1) | To the definition | S2 | repaired, proved |
| T11 | Entries | Actions in the header (UI-REFERENCE P2) | Export and Import in a row of their own inside the table | S2 | repaired, proved |
| T12 | Settings, custom data | Both lists on one page; a metaobject opens its definition (VERIFIED [definition], Deleting) | A number and one link | S2 | repaired, proved |
| T13 | Field definitions | Pinned ones first; a pin on each line pins and unpins (VERIFIED [pinning]) | Only inside the definition | S2 | repaired, proved |
| T14 | Field definition | Name; namespace and key; type, one or list; description; validation; access; pinned (VERIFIED [field definition]) | Description after the type, rules last, two Save buttons on a new one | S2 | repaired, proved |
| T15 | Field definition | Delete asks: the field only, or the field and its saved values (VERIFIED [deleting]) | Field only; erasing had to be found on another screen | S2 | repaired; erasing still names the number of records first; proved |
| T16 | Fields on a record | Name at the left, value at the right; pinned ones shown, "View all" (VERIFIED [pinning]; two columns UNVERIFIED) | One tall column; "Visitors can see this." under every field | S2 | repaired, proved |
| T17 | Fields on a record | "Add definition" in the section (VERIFIED [field definition]) | The section was absent without fields, and had no way there | S2 | repaired, for whoever may define fields; proved |
| T18 | Choosing an entry | "Add entry" in the dialog (VERIFIED [values]) | Only while the type had no entry | S3 | repaired, in a new tab; proved |

Ours, kept on purpose: schedule, history, translations, import and export, "Used in", ready-made types, filter by field.

[entries]: https://help.shopify.com/en/manual/custom-data/metaobjects/creating-entries
[definition]: https://help.shopify.com/en/manual/custom-data/metaobjects/building-a-metaobject
[field definition]: https://help.shopify.com/en/manual/custom-data/metafields/metafield-definitions/creating-custom-metafield-definitions
[pinning]: https://help.shopify.com/en/manual/custom-data/metafields/pinning-metafield-definitions
[deleting]: https://help.shopify.com/en/manual/custom-data/metafields/deleting-metafields
[values]: https://help.shopify.com/en/manual/data-extensions/metafields/adding-values-to-metafields

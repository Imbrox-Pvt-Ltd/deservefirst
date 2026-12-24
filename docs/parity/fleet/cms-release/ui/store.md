# Online store: themes, theme editor, preferences. Gaps against SC

Read on 25 December 2026 from the public help pages named at the end. V = VERIFIED there, U = UNVERIFIED (the general
pattern was followed). No live admin was seen, so colours, distances and icon shapes are U everywhere.
Size: S1 broken, S2 clearly different, S3 detail. Who: store unless named.

| # | Screen | What SC does | What we had | Size | State |
|---|---|---|---|---|---|
| T1 | Themes | V Draft themes has Import theme > Upload zip file [add] | A card of its own at the foot of the page | S2 | open |
| T2 | Themes | V The live theme is on top with the store's domain and its last saved date [publish] | No domain | S2 | open |
| T3 | Themes | V Menu: Preview, Duplicate, Edit code, Download theme file, Delete; order U | The same without Edit code, and with Rename | S3 | Edit code: see T20 |
| E1 | Editor, bar | V Left: Sections, Theme settings, App embeds. The active one, pressed again, hides the side bar [editor] | Two words, no way to hide the side bar | S2 | open |
| E2 | Editor, bar | V The theme name opens a menu: edit code, preview, documentation, keyboard shortcuts [editor] | A plain name | S2 | open |
| E3 | Editor, bar | V One button switches mobile preview on and off; one switches the inspector [editor] | Two device buttons, no inspector button | S2 | open |
| E4 | Editor, keys | V Save, undo, redo (also Ctrl+Y), all shortcuts, inspector, sections, theme settings, hide, remove, previous, next, open, expand all, collapse all [editor] | Undo and redo only | S2 | open |
| E5 | Editor, list | V Chevrons open and close a section; header and footer start closed [sections] | Only the chosen section showed its blocks | S2 | open |
| E6 | Editor, list | V Drag handle; hide and remove on hover [sections] | Arrow buttons on the chosen row, no dragging | S2 | open |
| E7 | Editor, list | V Add section and Add block open a picker with a search [sections] | A plain list; a section with several presets offered only the first | S2 | open |
| E8 | Editor, list | V Rename, duplicate a section or a block [sections] | No rename, no copy of a block | S2 | open |
| E9 | Theme files | A name in the theme's file is kept | Dropped by the first save of an uploaded theme | S1 | open |
| E10 | Editor, settings | V Remove section and Remove block are at the foot of the settings [sections] | Only in the row's menu | S3 | open |
| E11 | Editor, settings | Rich text is written with buttons (U in detail) | The markup itself in a box | S2 | open |
| E12 | Editor, settings | Radio and text alignment show their options side by side (U in detail) | Drop-downs | S3 | open |
| E13 | Editor, templates | V Create template sits in the template menu [templates] | A button beside the menu | S3 | open |
| P1 | Preferences | V Store access; Social sharing image and SEO in one group: title, description, image [preferences] | Two cards with other headings | S2 | open |

## Left out, for the lead to settle

| # | What | Why |
|---|---|---|
| T20 | Edit code | A code editor is a product of its own: files, history, checks. Needs an API developer |
| T21 | App embeds | No app can add one in this release. A panel that can never hold anything would mislead |
| T22 | Market menu, themes library (Discover themes), theme versions and updates, assistant | Not in this release |
| T23 | Automatic redirection, spam protection switches, crawler access, trusted domains, hreflang switch | No such settings exist in our API; a switch that writes nowhere is worse |
| T24 | Copy and paste of sections and blocks | V in SC [sections]. Duplicate covers most of it |
| T25 | Status word in the editor | SC says Active there and Live on the Themes page; ours says Live on both |

Sources: [add] help pages "Adding themes"; [publish] "Publishing themes"; [editor] "Theme editor, features overview";
[sections] "Sections and blocks" and "Customizing sections"; [templates] "Templates"; [preferences] "Preferences".
The addresses are in REFERENCE.md of this folder's parent.

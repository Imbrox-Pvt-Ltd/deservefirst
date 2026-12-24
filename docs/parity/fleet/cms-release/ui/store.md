# Online store: themes, theme editor, preferences. Gaps against SC

Read on 25 December 2026 from the public help pages named at the end. V = VERIFIED there, U = UNVERIFIED (the general
pattern was followed). No live admin was seen, so colours, distances and icon shapes are U everywhere.
Size: S1 broken, S2 clearly different, S3 detail. Who: store unless named.

| # | Screen | What SC does | What we had | Size | State |
|---|---|---|---|---|---|
| T1 | Themes | V Draft themes has Import theme > Upload zip file [add] | A card of its own at the foot of the page | S2 | repaired |
| T2 | Themes | V The live theme is on top with the store's domain and its last saved date [publish] | No domain | S2 | repaired |
| T3 | Themes | V Menu: Preview, Duplicate, Edit code, Download theme file, Delete; order U | The same without Edit code, and with Rename | S3 | Edit code: see T20 |
| E1 | Editor, bar | V Left: Sections, Theme settings, App embeds. The active one, pressed again, hides the side bar [editor] | Two words, no way to hide the side bar | S2 | repaired |
| E2 | Editor, bar | V The theme name opens a menu: edit code, preview, documentation, keyboard shortcuts [editor] | A plain name | S2 | repaired |
| E3 | Editor, bar | V One button switches mobile preview on and off; one switches the inspector [editor] | Two device buttons, no inspector button | S2 | repaired |
| E4 | Editor, keys | V Save, undo, redo (also Ctrl+Y), all shortcuts, inspector, sections, theme settings, hide, remove, previous, next, open, expand all, collapse all [editor] | Undo and redo only | S2 | repaired |
| E5 | Editor, list | V Chevrons open and close a section; header and footer start closed [sections] | Only the chosen section showed its blocks | S2 | repaired |
| E6 | Editor, list | V Drag handle; hide and remove on hover [sections] | Arrow buttons on the chosen row, no dragging | S2 | repaired |
| E7 | Editor, list | V Add section and Add block open a picker with a search [sections] | A plain list; a section with several presets offered only the first | S2 | repaired |
| E8 | Editor, list | V Rename, duplicate a section or a block [sections] | No rename, no copy of a block | S2 | repaired |
| E9 | Theme files | A name in the theme's file is kept | Dropped by the first save of an uploaded theme | S1 | repaired |
| E10 | Editor, settings | V Remove section and Remove block are at the foot of the settings [sections] | Only in the row's menu | S3 | repaired |
| E11 | Editor, settings | Rich text is written with buttons (U in detail) | The markup itself in a box | S2 | repaired, with the smaller toolbars |
| E12 | Editor, settings | Radio and text alignment show their options side by side (U in detail) | Drop-downs | S3 | repaired |
| E13 | Editor, templates | V Create template sits in the template menu [templates] | A button beside the menu | S3 | repaired |
| E14 | Editor | V The editor is a screen of its own, without the menu [measure, section 6] | Inside the admin's frame, which left 60 % of the width | S2 | repaired |
| E15 | Editor, settings | V Below 1600 px the settings share the side bar with the list, with a divider that can be dragged [editor] | A sheet over the lower half of the preview | S2 | repaired |
| E16 | Editor, keys | Undo works after a tick box, slider or radio was used | Those keys were ignored while such a control had the focus | S1 | repaired |
| E17 | Editor, settings | Nothing is chosen after a section was removed or undone | An empty settings sheet stayed open | S3 | repaired |
| T4 | Themes | V The live theme has a picture [measure, section 6] | None | S2 | repaired: the page itself, drawn small |
| T5 | Themes | V The publish question says so when the store is private [publish] | Only a notice above the page | S3 | repaired |
| E18 | Editor | The browser's tab names the screen | Only the brand | S3 | repaired |
| E19 | Editor | V The editor's window holds nothing else [measure, section 6] | Account notices above it | S2 | repaired: they stay on every other page |
| P1 | Preferences | V Store access; Social sharing image and SEO in one group: title, description, image [preferences] | Two cards with other headings | S2 | repaired |
| P2 | Preferences | V One floating save bar for the page [measure, 5.6] | Save at the top right; the password and message with a button of their own | S2 | repaired: one bar saves and discards both. Opening and closing the store ask first, by themselves |

## Left out

| # | What | Why |
|---|---|---|
| T20 | Edit code | Settled by the lead: a project of its own (files, history, checks). No entry that leads nowhere |
| T21 | App embeds | Settled by the lead: left out, no button. No app can supply one in this release |
| T22 | Market menu, themes library (Discover themes), theme versions and updates, assistant | Not in this release |
| T23 | Automatic redirection, spam protection switches, crawler access, trusted domains, hreflang switch | No such settings exist in our API; a switch that writes nowhere is worse |
| T24 | Copy and paste of sections and blocks | V in SC [sections]. Duplicate covers most of it |
| T25 | Status word | Two words on purpose, as SC has them: V "Live" in the theme list ([add]; themes-add in REFERENCE.md) and V "Active" in the editor ([editor]; editor-features in REFERENCE.md) |
| T26 | Keys while the preview has the focus | They go to the page inside the frame. Click the bar or the list first |
| T27 | Import | SC has Choose File and then Upload. Ours uploads as soon as a file is chosen |
| T28 | Name of an imported theme | S4, found by qa. An imported theme is called what its own files say, so a renamed theme that was downloaded comes back under its first name. What SC does is U; it can be renamed after the import |

Sources: [measure] UI-REFERENCE.md; [add] help pages "Adding themes"; [publish] "Publishing themes"; [editor] "Theme editor, features overview";
[sections] "Sections and blocks" and "Customizing sections"; [templates] "Templates"; [preferences] "Preferences".
The addresses are in REFERENCE.md of this folder's parent.

### PARITY_VERDICT
batch: 48
verdict: ACCEPT
gaps_accepted: B47-002 Image Src SSRF-safe (all seven checks: scheme; post-resolve address; lookup-at-connect; manual redirect hops; stream byte cap; content-type allowlist; timeout) + FileService → product_images with platform URL; B48-001 IP literal checked at parse (Node skips lookup for literals); B48-002 v4-in-v6 all three spellings; B48-003 dead image does not refuse the product row; B44-001 remainder now metafields-only
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-13T06:00:00Z`–`2026-08-13T11:40:00Z` (~5h40m) vs ≥20h — eighteenth consecutive short pack, named. Brief R9 = “&lt;10h with **A incomplete**”; full SSRF Image Src landed → **not R9**. Human must revisit §3.6.1.
- **Stream A / B47-002:** live import **created with imaged=1**; refusals named (metadata / loopback / `file:` / 404) without row loss; `Image Src` **out of** `ignoredColumns`; storefront carries `/files/…` not remote host. Code: `private-address.ts` + `fetch-remote-file.ts` (literal check + guardedLookup) + `product-image.writer.ts`.
- **Security altitude:** real-socket tests; IP-literal hole found before ship (**B48-001**); v4-mapped spellings (**B48-002**); gift code **0×** clear in log. Half-fetch would have been R22 — not this pack.
- **Import regressions:** variants signature match; soft-delete refuse no `-2`; tags+collections; B47-001 pickers still show values.
- **HookManager unbroken:** nav **26/20/4/2**; catalogue only `admin.menu` (B45-001 still dated — correct choice of centerpiece).
- **Pilots (green):** SEO PATCH→SF; sitemap **1/5/7/2/3/1**; banana **404**; Shirts **3**; gift quote; cancel **422** reason+params; page-2; blog **3**; ads **403**/foreign **404**; redirect DELETE **404**.
- **Pilots (soft seed drift — not Batch 48 regressions):** stale report lacked `paper-notebook` (saw `paper-flyer` / draft a5); header anchors measured **6≠8** (menus empty); one facet probe read **4/2** (likely wrong-store/Hydrogen seed — re-prove **acme-us 3/3/4** next pack). Fitness: check green; dialect:check **28/28**.
- **Gift hygiene:** name store — coder acme-us **5**/demo **0**; analyst DB also saw demo soft state / leftovers. Soft-deleted **b47-*** tag satellites remain (platform restore rule — dated, not debris of this batch).
- **Coder feedback:** Putting the check inside the socket lookup + testing literals that **skip** lookup is the right R22 craft. Real sockets over mocks paid for B48-001. Dead-image asymmetry is correct §3.15 judgment. Next: **B45-001** next hook call site with an explicit contract — do **not** declare undeclared keys; or metafields only with a definition map. Soft: re-anchor pilots on acme-us facets **3/3/4** and demo header×8 before claiming them.
rework_required:
- none for Batch 48 ACCEPT
- **Batch 49 must:** prefer **B45-001** next HookManager call site (with contract) **or** metafield import with definition map; preserve Image Src SSRF + variants + soft-delete + B47-001 + HookManager admin.menu
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **49**, `BATCH-49-AGENT-BRIEF.md`, **≥~20h** HookManager next call site **or** metafields)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT

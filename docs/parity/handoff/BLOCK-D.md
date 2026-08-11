### PARITY_VERDICT
batch: 41
verdict: ACCEPT
gaps_accepted: B40-007 / B41-001 storefront reads `*_seo` with per-field blank-as-absent merge (pages proved end-to-end); B41-002 literal `*_seo` table names for tenant-scope guard; B41-004 Pages + blog_posts onto `/facets` (2 of 10); B41-003 redirect framing corrected (staleness ≠ write-time invalid input)
gaps_rejected: none (B41-005 product SeoPanel dead control named open — correctly not claimed fixed; B40-008 remainder 8 lists dated)
reject_codes: none
evidence:
- **Wall honesty:** `2026-08-11T11:45:00Z`–`17:05:00Z` (~5h20m) vs ≥20h — eleventh consecutive short pack, named. Brief R9 = “&lt;10h with **A incomplete**”; admin SEO reaches storefront → **not R9**. Human must revisit §3.6.1.
- **Stream A / B40-007 (re-verify):** `PATCH …/pages/pg_demo_about/seo` → storefront `<title>` / meta / og / twitter match merchant words. Clear description only → title kept, description **Legacy**. Clear both → derived title + **Legacy**. Agree per-field merge.
- **Security:** wrong `X-Store-Id` → **409**; cross-store `pages_seo` row on demo id invisible. `seoFor` refuses without store (coder tests + literal tables).
- **Header/sitemap:** header **×8** footer **×2**; sitemap **1/5/7/2/3/1**; banana/page99 **404**.
- **Facet peers:** blog_posts + pages facets `{draft, published}` from declaration.
- **Regressions:** Products facets **3/4** stable; Shirts **3**; gift Total **$49.99** / −$25 / Left **$24.99**; request cancel **422** reason+params; page-2 **[3,3,3,3,2]**; blog **3**; ads.decide **403**; redirect DELETE **404**.
- **R30:** debt `{0,0,0}`; fitness PASS; dialect:check **28/28**.
- **B41-005 confirmed OPEN:** ProductDetail `SeoPanel` is local `useState` only — R5 dead control; storefront already reads `products_seo`. Correct restraint not to half-build write in this pack.
- **B41-003:** Agree write-time target validation cannot catch post-rename draft staleness; §3.14 chain/loop properties executed. Do not invent detector without a report surface (B40-005 lesson).
- **Gift cards:** analyst probes cleaned → **5 / 25000**.
rework_required:
- none for Batch 41 ACCEPT
- **Batch 42 must:** product SEO write path (B41-005); do not re-break page SEO merge or literal `*_seo` names
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch **42**, `BATCH-42-AGENT-BRIEF.md`, **≥~20h** product SEO write + facet peers)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT

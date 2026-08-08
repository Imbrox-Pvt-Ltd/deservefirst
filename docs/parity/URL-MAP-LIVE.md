# Live URL map — SC vs DeserveFirst (browser-verified)

Captured **2026-08-08** against:
- SC store: `https://admin.shopify.com/store/jsahdkjashdkahskd`
- DF store: `http://localhost:5200/store/acme-us`

Path shape under `/store/{handle}/…` is the shared convention. Host split (`admin.` / `accounts.` / `partners.`) is ADR 0005 — local DF is single-origin for now.

| Area | SC path | DF path | Match? | Notes |
|---|---|---|---|---|
| Home | `/store/{h}` | `/store/{h}` | YES | |
| Products | `/store/{h}/products` | `/store/{h}/products` | YES | SC children: collections, inventory, POs, transfers, gift cards |
| Orders | `/store/{h}/orders` | `/store/{h}/orders` (+ DF `requests`) | PARTIAL | DF adds Requests (RFQ wedge) |
| Customers | `/store/{h}/customers` | `/store/{h}/customers` | YES | |
| Content root | `/store/{h}/content/metaobjects` | Content expands in nav; no single Content index verified | PARTIAL | SC Content default = metaobjects |
| Metaobjects | `/store/{h}/content/metaobjects` | `/store/{h}/content/metaobjects` | YES | contracts `urls.ts` |
| Files | `/store/{h}/content/files` | `/store/{h}/content/files` | PATH YES / PRODUCT NO | DF shows “not part of this install” — **critical for WP media library wedge** |
| Menus | `/store/{h}/content/menus` | `/store/{h}/navigation` | **NO** | Wrong segment; theme/app muscle memory breaks |
| Blog posts | `/store/{h}/content/articles` | `/store/{h}/blogs` | **NO** | SC uses `articles`; DF uses `blogs` |
| Pages | `/store/{h}/pages` | `/store/{h}/pages` | YES | Still works; SC also shortcuts under Online Store |
| Online Store / Themes | `/store/{h}/themes` | themes under Online Store | PARTIAL | verify deep theme editor URLs in later batch |
| Settings | `/store/{h}/settings` | `/store/{h}/settings` | YES | tree depth TBD |
| Agentic | `/store/{h}/apps/agentic` | Agentic nav present | PARTIAL | SC is an app install; DF is first-party nav stub |
| Identity | `accounts.shopify.com` (+ `rid`) | `/lookup?rid=` | PARTIAL | DF path-based; SC host-based |
| Security review gate | `accounts…/confirm_security_settings?rid=` | missing | MISSING | SC forces post-login security review; DF has `/account/security` but not this gate |
| Partners org picker | `partners.shopify.com/organizations` | `/partners` | PARTIAL | Same job; SC host-based |
| Partner home | `partners.shopify.com/{orgId}/` | `/partners/{uuid}` | PARTIAL | Numeric vs UUID id OK; nav set thinner on DF |
| Partner apps (listing) | `partners…/{orgId}/apps` | `/partners/{id}/apps` | PARTIAL | SC build/monitor → Dev Dashboard |
| Partner themes | `partners…/{orgId}/themes` | **MISSING** | NO | Theme Store submit surface absent on DF — Batch 04 |
| Partner payouts | `partners…/{orgId}/payments` (SC) / contracts `…/payouts` | **MISSING** | NO | Batch 04; DF contract path is `payouts` |
| Partner sales/leads | `partners…/{orgId}/partner_leads` | **MISSING** | NO | Batch 04 |
| Dev Dashboard stores | `dev.shopify.com/dashboard/{org}/stores` | `/dashboard/{org}/stores` (+ tabs) | PATH YES (local) | Batch 03 **ACCEPT**; host split later (ADR 0005) |
| Dev Dashboard apps | `dev.shopify.com/dashboard/{org}/…` | folded into partner apps | MISSING host | later (B03-005) |
| Partner→Dev stores redirect | — | `/partners/{id}/stores` → dashboard | YES | Batch 03 |
| Dev→Partner cross-link | Partner org from Dev Dashboard | `/partners/{id}` Overview | YES | Batch 03 rework (`partnerPaths.root`) |

## Auth behaviour (Batch 01) — accepted 2026-08-08

| Behaviour | SC | DF | Verdict |
|---|---|---|---|
| Deep-link return after login | Expected (accounts rid flow) | Full path+query via middleware; multi-store auto-enters matching store | **PARITY** — B01-001/002 fixed |
| Canonical identity entry | accounts host | `/lookup`; `/login` redirects | **PARITY** — B01-003 fixed |
| Unavailable SSO | — | Text only, no fake buttons | **PARITY** — B01-004 fixed |
| Post-login security review | Passkeys / 2FA / recovery summary | Not equivalent | PARTIAL / MISSING — B01-009 still open |
| 2FA methods breadth | Authenticator + SMS + security key + mobile prompts | Authenticator-style 2FA exists in DF | PARTIAL (SMS/keys TBD) |

## WordPress wedge implication

For “replace WordPress with SC-style ops,” **Files + Blog posts + Menus** must be real and URL-aligned. Today:

1. Files = placeholder (blocker for media)
2. Blog URL ≠ SC (`/blogs` vs `/content/articles`)
3. Menus URL ≠ SC (`/navigation` vs `/content/menus`)

Do **not** “fix” with aliases only in the UI label — contracts `urls.ts`, redirects, and API resource paths must move together (canonical + permanent redirects from old paths).

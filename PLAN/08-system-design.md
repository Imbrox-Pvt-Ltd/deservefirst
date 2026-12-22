# System design — the flexible core

**Internal design document.** It names reference platforms directly, per §33.3. Shipped code, UI
and anything under `docs/public` must use the aliases in `packages/config/src/branding.ts`.

## 0. The principle

> **One concern, one place, one mechanism.** Every value is declared once and read everywhere.
> Every capability is a port with an adapter behind it. Every extension is declared in a manifest.
> If a thing is in two places, one of them is already wrong — we just do not know which yet.

Flexibility here does not mean "configurable everywhere." It means **the number of places you must
edit to change something is always one.** A design where a change touches nine files is not
flexible, however many options it exposes.

---

## 1. What we take, and what we refuse

| Source | Take | Refuse |
|---|---|---|
| **Shopify** | The operational IA and URL grammar (familiarity is the product) · apps on the developer's own server with scoped OAuth · typed webhooks with signing and replay · Liquid as a safe, sandboxed theme language · Functions as WASM on a separate tier | Closed core · per-feature plan gating as the main business model · a theme language you cannot extend |
| **Magento** | Module boundaries as a first-class concept · the idea that a feature is a declared package, not a patch | EAV for everything · XML configuration as a programming language · the upgrade cost that made "never upgrade" rational |
| **WordPress** | Content flexibility that non-technical editors genuinely feel · hooks and filters as the extension idiom · an ecosystem that assumes extension | Database access as an extension mechanism · plugins that monkey-patch core · "install it and pray" security |
| **Webflow** | Visual composition over a *structured* content model, not over markup · design tokens as data | A visual editor that emits unmaintainable output, or becomes the only way in |
| **Node ecosystem** | One language across API, admin and tooling · fast iteration · a single dependency graph | Dependency sprawl · a framework that owns your architecture (hence Fastify, not Nest — ADR 0003) |

The synthesis, in one sentence: **Shopify's operations and app model, WordPress's content
flexibility and hook idiom, Magento's module rigour, Webflow's structured composition — with none
of their extension mechanisms reaching the database.**

---

## 2. Shape

```
          storefront (Liquid, edge-cached)        admin (Next.js)        third-party apps
                      │                                  │                      │
                      └──────────────── HTTP ────────────┴──────────────────────┘
                                         │
                            ┌────────────▼────────────┐
                            │   api — Fastify, one    │
                            │   deployable            │
                            ├─────────────────────────┤
  every request passes →    │  tenant context · auth  │  ← cache + crypto only, no primary DB
                            │  entitlements · rate    │
                            ├─────────────────────────┤
                            │  module registry        │  ← nothing loads unless its manifest says
                            ├─────────────────────────┤
                            │  modules (16), all the  │  api → application → domain, one way
                            │  same skeleton          │
                            ├─────────────────────────┤
                            │  query adapter          │  ← the ONLY place dialect SQL exists
                            └────────────┬────────────┘
                                         │
                        Postgres (+ RLS) · Redis · object store
```

**Why a modular monolith and not services:** module boundaries are enforced by CI
(`module-boundaries`, `layer-law`) rather than by network calls, so we get the isolation without
the distributed-systems tax. The boundaries are already drawn where the services would be — if one
module ever needs to leave, it leaves along a line that already exists.

---

## 3. The seams — every point of flexibility, and the one place it lives

| Seam | Change it here | Guarantee |
|---|---|---|
| Which modules exist | the module's `manifest` | Not declared → not loaded. Disabling removes entry *and* routes. |
| Database engine | `platform-config` driver + query adapter | Engine swap is a dialect flip, not a repo rewrite (ADR 0007) |
| Storage · email · queue · search · auth | `platform-config.adapters` | Port + adapter; call sites never name a vendor |
| Navigation / IA | `packages/ui/src/navigation.ts` | Core declares shape, modules claim sections |
| URLs | `packages/contracts/src/urls.ts` | One grammar; no route string is written twice |
| Permissions & scopes | `contracts/roles.ts` · `scope.ts` | App scopes map onto store permissions — one authorisation mechanism |
| Copy | `packages/ui/src/i18n` | Keys resolve or the build fails |
| Brand | `packages/config/src/branding.ts` | Rename is a one-file change, CI-enforced |
| Money | `contracts/money.ts` | Minor units and currency travel together, always |
| Extension points | `contracts/hooks.ts` | Typed hooks with tiers — never arbitrary core mutation |
| Scale levers | `platform-config` | Shard count, replicas, cache tiers are config, not code |

**This table is the design.** Everything above it is implementation detail; everything in it is a
promise that a change lands in exactly one file.

---

## 4. Flexibility without a rewrite — the scale path

The architecture is 100M-ready by construction; the implementation is right-sized for the first
1M. The design decisions that make later stages non-events:

| Stage | What changes | What does **not** |
|---|---|---|
| 1 · 0–1M | one primary, replicas, pooled multi-tenant, RLS | — |
| 2 · 1M–10M | per-module databases, partition the big tables, dedicated search | no application code |
| 3 · 10M–100M | shard by `tenant_id`, tiered placement, tenant migration | **no repository rewrites** — the shard directory is resolved inside tenant context, which every query already passes through |

The reason Stage 3 is cheap is the shard key and the directory indirection are designed *now* and
built *later*. Tenant skew makes it affordable: 50–70% of stores are dormant, so 10M registered is
nowhere near 10M active, and nothing is provisioned until a store uses it.

---

## 5. The flexibility test

Before any design is accepted, answer these five. A "more than one place" answer is a design defect,
not a preference:

1. To change this value, how many files do I edit? **One.**
2. To swap this implementation, how many call sites change? **None — it is behind a port.**
3. To add a module that needs this, what do I modify in core? **Nothing — I declare it.**
4. If I delete this module, what breaks? **Nothing. Its entry and routes vanish.**
5. What proves 1–4 tomorrow? **A fitness rule, not this document.**

Point 5 is the load-bearing one. Nineteen of these guarantees are enforced by `pnpm check`. A rule a
test enforces beats a rule in a doc — including this doc.

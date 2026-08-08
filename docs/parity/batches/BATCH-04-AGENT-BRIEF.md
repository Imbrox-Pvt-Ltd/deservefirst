# Batch 04 — Agent brief (Partner Dashboard distribution shell)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §3.6.1, §4–§6 (esp. **§4.6 / §4.6.1 / R13**)  
**Sized for:** ~5–6 hours continuous coding-agent work  
**Gaps:** `B03-003` (distribution nav slice — Sales / Payouts / Themes / Settings)  
**Out of scope:** Catalogs / App ads / Organization admin (remainder of B03-003), app build/monitoring depth (B03-005), Dev Dashboard stores (Batch 03 **ACCEPT**), Files media library (B02-003), auth security gate (B01-009), real `partners.` hostname (ADR 0005 local path OK), pixel twin of SC chrome (ADR 0006), `@shopify/*`

## STOP — mid-batch correction (binding)

A closed helper like this is **wrong for this platform** and is an automatic **R13 REJECT**:

```ts
export function partnerNavigation(partnerId, role) {
  const items = [
    { id: 'sales', path: partnerPaths.leads(partnerId), ... },
    { id: 'themes', path: partnerPaths.themes(partnerId), ... },
    // …more hardcoded feature rows
  ];
  return [{ id: 'primary', items }];
}
```

**Why:** Store admin already composes nav from **module manifests** (`composeNavigation` + `/platform/navigation`). Partner must not be a special-case closed list. First-party modules (our team) must inject Partner (and later Dev) rail items **without editing** `PartnerShell` or appending rows in `packages/ui` core lists.

If you already shipped `partnerNavigation` as a closed list: **refactor before handoff**. Do not ask the analyst to accept “we’ll compose later.”

## Product intent

Batch 03 split **build** (Dev Dashboard Stores) from **partner distribution**. Partner must own Sales / Themes / Payouts / Settings as real destinations — and those destinations must arrive through the **registry/manifest composition model**, not hardcoded chrome.

## Requirements / ADR / contracts (re-read before claiming done)

| Cite | Why |
|---|---|
| REQUIREMENT §31 (registry / manifests) + module author guide | Install module → nav/routes appear; no Kernel edit |
| Standards **§4.6.1** | Partner nav = compose + contributions; trust tiers A/B |
| `REQUIREMENT/…` §8.4.8 | Partner paths: payouts, apps, settings, … |
| ADR 0001 D9 | Build on Dev Dashboard; distribution on Partner |
| `partnerPaths` in contracts | Path builders stay in contracts; manifests reference templates |
| Gap `B03-003` | Sales, Themes, Payouts missing |

## Required design (proper fix — not a patch)

### 1. Composable Partner navigation (R13 — non-negotiable)

Mirror the store pattern:

1. **`composePartnerNavigation(partnerId, contributed, grantedPermissions)`** (or equivalent) in `@deservefirst/ui` — merge-by-id / position like `composeNavigation`.  
2. **Thin core partner chrome only** (e.g. Overview + Stores→Dev cross-link as platform skeleton, or even those as overridable placeholders). Feature destinations (**Sales, Apps, Themes, Payouts, Team**, …) come from **manifest `navigation` contributions** with an explicit **surface** (`partner`, distinct from store).  
3. **Extend contracts** if needed: `NavigationDeclaration` (or sibling) must support partner surface — do not overload store-only section ids without a clear surface field.  
4. **`PartnerShell`** accepts `contributed` (+ permissions) like `AdminShell` — layout loads from platform navigation API filtered to partner surface.  
5. **First-party modules** (tier A) own the Sales/Themes/Payouts declarations (new or existing partner/referrals/finance modules). Adding the next partner module = new manifest entries + routes — **zero edits** to `partnerNavigation`’s feature list / PartnerShell item array.  
6. **Fitness:** (a) partner rail destinations resolve 200; (b) prove composition — e.g. a test/fixture contribution appears in composed partner nav without editing a hardcoded Sales/Themes/Payouts array.

Hardcoding the Batch 04 feature rows inside `partnerNavigation()` **fails** even if pages 200.

### 2. Destinations & IA (what must exist)

Suggested composed order (SC muscle memory): Overview → Stores (Dev) → **Sales** → Apps → **Themes** → **Payouts** → Team (owner).

| Label | Path builder | Notes |
|---|---|---|
| Sales | `partnerPaths.leads` → `…/partner_leads` | Honest empty OK; no fake Submit (R12) |
| Themes | `partnerPaths.themes` (add) → `…/themes` | Partner listing — **not** store theme editor |
| Payouts | `partnerPaths.payouts` | Keep `payouts` spelling (not SC `payments`) |
| Settings | `partnerPaths.settings` | Gear → real settings page 200 |
| Apps | `partnerPaths.apps` | Via contribution / contracts — no `` `${base}/apps` `` |

Pages: real App Router 200 + honest empty copy. Optional `leadNew(kind)` only if honest; kinds list extensible from contracts/module (R13).

### 3. Trust tiers (do not confuse)

| Tier | Batch 04 expectation |
|---|---|
| **A — First-party modules** (our team) | Full: manifest nav, routes, permissions, migrations/tables via module schema | Wire Partner nav through this path |
| **B — Store apps** | Slots / scopes / metafields — WP-grade sections inside safe bounds | **Out of scope** to implement fully here; do not break store `composeNavigation` |

### 4. Fitness / hygiene

- Fail if Partner advertises destinations that 404, or if paths drift from `partnerPaths`.  
- Fail if partner feature nav is only a closed hardcoded list (composition regression).  
- Pre-handoff smoke §9.8.1: click every new rail/settings control → 200.  
- `started_at` / `ended_at` / `extensibility_note` in BLOCK B (must describe how a new first-party module adds a Partner nav item **without** editing PartnerShell / closed lists).

## Non-goals

- Catalogs, App ads, Organization admin  
- Full Theme Store / PSP money movement  
- Completing all of tier-B store-app sandboxing (already partially specified in §31)  
- Files (B02-003), Batch 05  

## Proof required

1. Partner rail shows Sales / Apps / Themes / Payouts via **composed** nav (show contribution source in handoff).  
2. Each → `partnerPaths` URL **200**, honest content.  
3. Settings gear → settings **200**.  
4. Stores → Dev Dashboard; Dev → Partner org still `/partners/{id}`.  
5. Document/test: add a contribution → item appears **without** editing a hardcoded feature array in core.  
6. `pnpm check` green.

## Rejection reminders

| Code | Example |
|---|---|
| **R13** | Closed `partnerNavigation` listing Sales/Themes/Payouts; next module must PR core UI |
| R1 | Nav labels only / fake compose wrapper that still hardcodes features |
| R5 | Themes → 404 or no-op Publish |
| R9 | Claim composed; browser still closed list / 404 |
| R10 | Apps hardcoded while Sales from contracts |
| R12 | Fake “Lead sent” |

## Done when

§5 + **§4.6.1** true for this B03-003 slice; analyst browser-accepts **and** confirms injectability; Catalogs / App ads / Organization remain open in gap register.

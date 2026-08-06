# ADR 0005 — The auth URL and host map

Status: accepted · 2026-08-07 · extends §8.4

## Context

We are matching a reference product's sign-up and sign-in flows, and its URLs
were captured directly (`REQUIREMENT/*.png`). The URLs are not decoration: they
encode which host owns which decision, and copying the screens without copying
that split produces an app where the person, the store and the partner
organisation are the same object — which they are not.

## The correction this ADR exists to record

**A partner account is not a kind of signup.** The captured flow shows the
partner fork happening *after* an ordinary account already exists — the choice
screen says "Logged in as …" and offers "Create and set up a new partner
organization" or "Join an existing partner organization".

So there is **one identity**, created once. A partner organisation is a thing
that gets **attached** to it later, on a different host. Any design where
`partners.<app>/signup` mints a second, parallel kind of user is wrong, and it
was the design this repository was heading for.

This lines up with what §8.4 already said — the person and the store are
different accounts — and extends it: the person and the *partner organisation*
are different too.

## The map

| Reference | Ours | Owns |
|---|---|---|
| `www.shopify.com/in/partners` | `www.<app>.com/{locale}/partners` | marketing. Locale is a **path** segment |
| `accounts.shopify.com/lookup?rid=…&verify=…` | `accounts.<app>.com/lookup` | "does this address have an account?" |
| `accounts.shopify.com/signup?rid=…&signup_strategy=password` | `accounts.<app>.com/signup` | creating the **person** |
| `partners.shopify.com/signup?locale=en-IN` | `partners.<app>.com/signup` | choosing create-org vs join-org |
| `partners.shopify.com/signup/create-organization` | same | the org wizard |
| `admin.shopify.com/` | `admin.<app>.com/` | signed in, **no store yet** |
| `admin.shopify.com/signup/{id}/subscribe/store-details` | `admin.<app>.com/signup/{storeId}/store-details` | creating a **store** |
| `admin.shopify.com/store/{handle}/…` | same | the app, one store at a time |

## Path vs query

The captured URLs are consistent about which is which, and the rule is worth
stating because it is easy to get backwards:

**A path segment names a step. A query parameter carries context into it.**

- `/signup/create-organization` is a path — it is a different question being
  asked, so it is a different place.
- The three screens *inside* create-organization all sit on that same path. The
  wizard's position is **not** in the URL at all. That is deliberate: those
  steps are one transaction, and a URL that could be entered at step 3 is a URL
  that can be entered with steps 1 and 2 unanswered.
- `?rid=`, `?locale=`, `?signup_strategy=`, `?returnPath=` are query — they say
  *which* flow, *in which language*, *by which method*, *going where afterwards*.
  None of them changes what the screen is.

## `rid` and `verify`

`rid` correlates every step of one attempt. We already mint it, and ours is
stronger than the reference's appears to be: it is a **server-side record** with
a TTL, an attempt budget, and a declared transition table
(`lookup → password | signup`, `password → mfa | store-select`, …). A client
cannot post straight to a later step, because the server refuses the move.

The reference also carries `verify=<expiry>-<base64 mac>`, which is what you
need when the flow state is *not* server-side — a signed, expiring assertion
that the `rid` was issued by the server and has not been edited. **We do not
need it**, and adding it would be a second mechanism guarding something the
first already guards. Recorded here so nobody adds it later for symmetry.

If flow state ever moves out of the database (a stateless edge deployment),
`verify` becomes necessary — and that is the trigger to revisit this.

## Consequences

- `partners.<app>` never creates a user. It requires a session and attaches an
  organisation. An anonymous visitor there is sent to `accounts.<app>/lookup`
  with a `returnPath` back.
- `admin.<app>` with a signed-in user and no store is a real, designed screen,
  not an error — the reference makes it the "create your first store" empty
  state.
- Store creation is a wizard under `admin.<app>/signup/{storeId}/…`, so the
  store row exists before its details do. That is what lets somebody abandon
  setup and come back.
- The reference's store wizard includes a **billing checkout** step
  (`/subscribe/checkout`). We have no plans, no billing and no platform payment
  provider, so that step does not exist for us yet. It is a deliberate hole in
  the copied flow, not an oversight.

# Identity (auth)

Users, organizations, business entities, stores, memberships and roles. A
first-class sibling of `core/` (§3) rather than a product module, because every
request depends on it.

## Bounded context

Who someone is, which stores they may reach, and what they may do there. It owns
authentication and authorisation; it owns no merchant data.

## Ubiquitous language

| Term | Meaning |
|---|---|
| **User** | A person. One global row per email, never duplicated per store. |
| **Organization** | The management and grouping layer that owns stores. |
| **Business entity** | A legal entity, per country. Stores bill and pay tax under one. |
| **Store** | The canonical tenant boundary. All merchant data hangs off it. |
| **Membership** | A user's access to one store. Many per user, many per store. |
| **Role** | A named permission set, scoped by *category*. |
| **Role category** | Which permission tree a role may draw from: organization, store, point-of-sale or partner. |
| **Login flow** | One authentication attempt, correlated end to end by its `rid`. |

## Aggregates

| Aggregate root | Contains | Notes |
|---|---|---|
| `User` | credentials, MFA secret, recovery codes | credentials never leave this module |
| `Organization` | business entities, stores, roles | |
| `Store` | memberships | the tenant boundary |

## Entity scopes

Identity is the exception to "everything is store-scoped":

| Scope | Tables |
|---|---|
| platform | `users`, `organizations`, `sessions`, `login_flows` |
| organization | `business_entities`, `stores`, `memberships`, `roles`, `role_assignments` |

Declaring this honestly is what keeps the query guard enforcing a real boundary.
Forcing a `store_id` onto `users` would break every login and teach the guard to
demand something meaningless.

## Published contracts

`contracts/` publishes `UserSummary`, `StoreSummary` and the event names. Services,
repositories and anything credential-shaped stay internal.

## Security notes

- Passwords: scrypt, N=2^16, parameters stored with the hash so cost can be raised
  without a forced reset. Verification is constant-time.
- Session and one-time tokens are stored hashed; a database disclosure yields no
  usable credential.
- Refresh tokens rotate on every use. A hash that matches but fails the compare
  revokes the session and raises a critical audit event.
- `returnPath` is sanitised against open redirects before it is ever honoured.
- The login flow may only advance along declared steps, so MFA cannot be skipped
  by posting straight to completion.

## An address nobody has confirmed

Sign-up is open, so anybody can register anybody's address. Until a link sent
there is followed, what the account holds proves nothing about its owner. The
rule is in `domain/address-proof.ts`, its writes in
`infrastructure/address-proof.repository.ts`:

| What is followed | On an unconfirmed account that somebody set up |
|---|---|
| An invitation, a password reset | The owner of the mailbox decides. Holds the account a store, a company or a partner account, the page shows it and asks: keep, or start fresh. An empty one starts afresh without a question. |
| The sign-up letter | Confirms only with that account's session or its password. It never creates or replaces anything. |

**Keep.** The same account goes on with the password chosen now. In the same
transaction every earlier way in ends (password, sessions, half-way sign-ins,
two-step secret, recovery codes, open links, app and automation tokens), and
what OTHERS can do in the companies this account opened is paused: seats, partner
links, app installations with their lasting tokens, and webhook addresses. A
partner the owner has a seat at is among them, except for the stores it built;
the owner can end that one and not let it back in (`application/own-partner.ts`).
Invitations not yet accepted are withdrawn. Otherwise a second account the
stranger made an owner could put the real owner out before they had signed in.
The owner lets each back in or ends it at `/account/access`
(`AccessReviewService`), and is pointed there before and after signing in. A
paused person can still sign in, and `/auth/me` names the stores that wait and
the owner's address (`accessPaused`). In a company the owner only works for,
nothing is touched.

**Fresh.** A NEW account id takes the address. The earlier account is closed with
its credentials, and what was made in it stays there and becomes nobody else's.
An operator can hand it over by hand: `docs/LAUNCH.md`, step 14.

Invitations OTHER companies sent to the address go with the address either way.
The choice is judged on the locked row, so two tabs or two letters cannot both
be carried out.

**Late writes.** Whoever was let in a moment before "keep" may still be about to
write. So everything that gives lasting access is written through
`core/lasting-access`: it holds the company (or, for things of the account, the
user), and only then asks whether the session or token and the seat still stand.
"Keep" takes the same rows. What was written first is therefore paused with the
rest, and what comes second is refused. The storage functions ask for the
permission as an argument (`Allowed`), and
`core/lasting-access/tests/lasting-access.test.mjs` keeps the list of them.

The order is always the same: companies by ascending id, then the user, then the
rest. Nothing is held during a call over the network or while somebody reads a
consent page.

Sessions of a person end through `infrastructure/end-sessions.ts`, which ends the
apps acting in their name in the same transaction.

Anything new that signs a person in, or is held by a person, is keyed by user
id, so starting fresh needs no line for it. KEEPING does: add it to
`endEverything`, and anything that gives others lasting access to `pauseOthers`.
Anything new that finds a person BY
ADDRESS has to treat an unconfirmed one as nobody; anything that changes an
address has to leave it unconfirmed until its own link is followed. There is no
such feature today: an address cannot be changed.

## What an organization asks of whoever comes in

Two rules, in `domain/organization-security.ts`: a second step at sign-in, and
an address one of its network policies allows. The transport judges both on every
request, where a session or a token becomes a context (`arrivalFor` in
`main.ts`), so a new route is covered without a line of its own.

- A session proves the second step itself (`sessions.second_step`). One opened
  with a password before the account had it does not pass.
- Turning two-step off, and new recovery codes, ask for the password and a code
  (or a recovery code) in every session, also one that gave a code at sign-in.
  Replacing an authenticator is turning it off and on again. Wrong codes count
  with those of signing in. A session that never gave one gives it there, or by
  logging in again.
- "Log out of all devices" also shuts the organization to a session that is in
  another company's store then (`sessions.signed_out_of`). It goes on there.
- Somebody refused is in no store and holds no right of one. Only the routes in
  `isPersonal` still answer, so that they can set up what is missing.
- An app's token is judged by the store it is for, a build server's by its
  partner's organization, a person at a partner by that partner's. In a client's
  store a partner's people meet both: the store's rules and the partner's.
- `/auth/access-review` is the person's own and spans organizations: what waits
  in one that refuses the session is neither shown nor decided.
- The address is `request.ip`, which `TRUSTED_PROXIES` decides. One nobody can
  tell is refused.
- What a change reads while it holds the organization's row, it reads through the
  same transaction. `core/database/second-connection.ts` finds one that does not.
- Whoever saves a rule has to pass it. An operator can lift the rules of an
  organization that has shut itself out: docs/LAUNCH.md, step 14.

Not covered: what shoppers and visitors see, and an app's function, which runs
here and comes from no address.

## Not yet built

Changing an email address, remembered devices, passkeys/WebAuthn, SSO/OAuth providers, the partner actor, and the
account and organization screens (Phase 3 UI).

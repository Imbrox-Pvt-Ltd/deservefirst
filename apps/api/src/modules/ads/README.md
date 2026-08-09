# Ads

What a partner asks for when they want one of their apps promoted — and the
platform's answer.

## What this is not

This platform **does not sell placements**. There is no auction, no billing, and
no merchant-facing directory for a promoted app to appear in. Batch 13 shipped
an honest empty page here rather than a dashboard of invented impressions, and
that judgement still holds.

So a campaign is a **request**, not a purchase:

1. A partner names one of **their own** apps, a placement and the dates they
   want, and saves a draft.
2. They send it to the platform.
3. An operator accepts it, or declines it **with a reason** — the partner has to
   be able to act on the answer.

Two real actors, a real decision, and a row that means what it says.

## Deliberately absent

**Money.** No budget field, because nothing charges one, and a number typed into
a box that bills nobody is a promise the platform cannot keep.

**Metrics.** No impressions and no spend, because there is no delivery. The
screen says so in words rather than drawing a chart of zeroes — a zero reads as
"no traffic yet", and the sentence reads as "nothing is running", which is the
true one.

## The rules worth knowing

- A campaign may only name an app the partner **publishes**. Checked against
  what they publish, not against "does this id exist" — an id that exists
  somewhere is exactly what would be pasted in.
- Deciding is behind `ads.decide`, a **platform** permission. A partner who
  could accept their own request would be a marketplace with no gatekeeper.
- A decision is **final**. Reopening one would mean a "no" could become a "yes"
  without a second decision, and nobody could tell which they were reading.
- Withdrawal is the partner's, and only before an answer.

## Layout

- `domain/` — the state machine and the field rules. Pure.
- `application/` — the ownership check and the four moves.
- `infrastructure/` — organisation-scoped statements, plus the operator's
  cross-partner queue (the one deliberate exception, named where it happens).
- `api/` — the partner-scoped controller. The operator's routes live in the
  transport, because mounting them here would put them under the very
  organisation whose request is being judged.

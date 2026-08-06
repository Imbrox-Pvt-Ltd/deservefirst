# ADR 0004 — Phase 2: checkout, payment and delivery

**Status:** accepted · **Date:** 2026-08-06 · **Supersedes:** ADR 0001 D10

## Context

D10 fixed commerce depth at **Phase-1 request/RFQ only**, on the reasoning from §25.1
that checkout, payment, shipping rates and tax light up together — so a checkout
without payment is "the RFQ flow wearing a costume".

That reasoning still holds, and it is the reason this ADR exists rather than a quiet
edit: D10 was not a placeholder to be outgrown silently, it was a decision to defer the
regulated parts *while the wedge still works*. Phase 1 now does work. It is complete and
verified end to end: a shopper browses, filters, searches, assembles a request, submits
it with contact details, is recorded as a customer, and the merchant is notified.

The reason to move now is that the deferral has started to cost more than it saves. Two
specific pressures:

- **Extension points are expensive to retrofit.** Payment and shipping providers are
  third-party integration surfaces. Building a checkout against one hardcoded provider
  and generalising later means rewriting the thing app developers have already built
  against. The sockets have to exist before the first plug.
- **The wedge needs offline methods, not regulated ones.** Cash on delivery and
  merchant-set shipping rates require no payment processor, no tax provider and no
  compliance surface. §25.1's "buy, don't build the regulated pieces" is satisfied by
  building the socket and shipping the *unregulated* implementations first.

## Decision

Phase 2 begins, with commerce depth extended to **checkout, payment sessions, delivery
rates and orders** — and with the regulated pieces still deferred.

Specifically:

- **Providers are the extension model, and both kinds share it.** An app registers a
  callback URL; the platform calls it at a moment the platform decides; the answer
  arrives in a shape the platform defines. Payments and shipping rates use one
  mechanism, and a tax provider must reuse it rather than invent a third.
- **First-party methods are providers too.** Cash on delivery and merchant-set rates are
  registered the same way and fulfilled in-process. They are not special cases beside
  the model, so nothing downstream branches on where an option came from.
- **The platform never touches card data.** It opens a session, hands it to a provider,
  and is told an outcome. This is what keeps us at PCI SAQ-A (§20), and it is why the
  session state machine — not the payment — is the thing this platform owns.
- **Tax is not calculated here.** §25.1 stands. A checkout carries tax as *determined*
  or *not determined*, never as a silent zero, and a store that owes none says so
  explicitly through a setting. A tax provider plugs into the same extension model when
  one is bought.
- **Orders exist; orders *management* does not.** §25 puts fulfilment, returns,
  discounts and inventory in Phase 3. An Order record is needed in Phase 2 because a
  payment must attach to something, but the workflows around it are still deferred.

## Consequences

- ADR 0001 D10 is superseded. The `orders` module may now declare payment and fulfilment
  status; its manifest test moves from "declares nothing about payment" to "declares
  nothing about Phase 3" — the guard is preserved at the new boundary rather than
  deleted, because its purpose was always to stop a half-built checkout appearing by
  accident.
- Stripe, PayPal, CCAvenue, UPS and FedEx are explicitly **out of this phase**. They
  arrive as apps against the extension points, and none of them is a prerequisite for a
  store to transact.
- The regulated obligations arrive with the first real payment provider, not now: PCI
  scope is fixed by the session model, but a security review before the first external
  tenant (D5's open obligation) now also covers the callback surface.
- What Phase 2 still owes: the storefront checkout pages, persistence wiring for the
  checkout aggregate, and the tax provider socket's first implementation.

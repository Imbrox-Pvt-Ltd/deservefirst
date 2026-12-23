# Gift cards

Money a shop has already been paid for, waiting to be spent.

`B24-004` recorded Gift cards as a **missing product** alongside Discounts: no
table, no module, no screen, and a `soon()` placeholder on the store rail since
the navigation was written. This claims that placeholder.

## Why this is harder than Discounts

A discount is a **rule** that produces an amount. A gift card is a **balance**
that is spent down. A discount code used by a thousand shoppers at once means
the shop gives away more than it planned; a gift card used twice for the same
balance means the shop pays twice for money it was given once.

Everything below follows from that difference.

## Rules worth knowing

- **The code is stored hashed, and shown exactly once.** A gift card code is a
  bearer instrument — whoever holds the characters can spend the balance. That
  makes a plaintext column a different risk from a discount code: a discount
  leak costs a promotion, a gift card table leak is cash. `POST /gift_cards` is
  the only response in the platform that carries a code. After that the platform
  genuinely cannot show it, because it does not know it.
- **The last four are kept in the clear.** Enough for a merchant to match a card
  to a customer's email; never enough to spend with.
- **Codes avoid `O`, `0`, `I` and `1`.** A card is read off paper and typed by
  hand, and those four are the ones people get wrong. The lost entropy is worth
  the support calls that never happen.
- **Spending is decided by the database, not by this code.** `spend()` in the
  domain says what *would* happen; `deduct()` is a single conditional `UPDATE`
  with `balance_minor >= ?` in the `WHERE`. Two checkouts redeeming the last £10
  at the same instant cannot both succeed, and no care in the domain could have
  prevented that — only the write can.
- **The balance column is a cache of a double-entry journal.** Issuing credits
  `gift_card_liability`; spending debits it. `balance_minor` must equal the
  liability reconstructed from those lines. A card whose history and whose
  spendable amount disagree is the failure a single column cannot even see.
- **Status is derived AFTER the deduction**, from the remaining balance. A
  partial spend leaves the card `active`. An emptying spend marks it `used`.
  Deriving status from the pre-spend balance is how an emptied card stays
  looking spendable.
- **A card pays what it has.** A £10 card against a £30 basket leaves £20 to pay
  rather than refusing. That is what a customer expects, and it is why `spend`
  returns an amount rather than a boolean.
- **A card is a PAYMENT, not a discount.** The storefront checkout spends one
  (Batch 36), and the order's total is unchanged by it: the shop still sold
  £49.99 of goods and delivery, and that is still the base its tax was worked
  out on. What the card pays is recorded beside the total as `giftCardTotal`,
  and what a payment provider is asked for is `amountDueMinor` — the difference.
  Reducing the total instead would understate what was sold and leave a customer
  unable to reconcile their own receipt.
- **The card is debited before the order is written.** Two checkouts spending the
  same £50 card at once would let £100 of goods leave for £50, so the deduct is
  conditional in the database and exactly one wins. A card debited for an order
  that then fails to write is refunded; the opposite ordering leaves goods gone
  and no money.
- **An expired card is refused and keeps its balance.** Whether an expired
  balance reverts to the shop is a question of local law and the merchant's own
  terms. Zeroing the column would answer it silently, in the shop's favour, for
  every merchant on the platform.
- **A balance cannot exceed what was issued.** Topping a card up past its face
  value is issuing money nobody paid for — enforced in the domain for a manual
  adjustment and repeated in the `refund` statement, because a bug in a caller
  must not be able to mint currency.

## What is not here

- **No redemption chart, and no "outstanding liability" figure.** The balances
  are real; an aggregate presented as an accounting number is not something this
  module has earned the right to show yet (R5).
- **No refund of a card when an order is refunded.** `refund` puts a redemption
  back when the order it paid for was never written; it is not wired to the
  order refund flow, because that flow does not exist yet (ADR 0004).

## Layout

- `domain/` — codes, balances, the journal, and what a card would pay. Pure.
- `application/` — issuing, adjusting, quoting, redeeming.
- `infrastructure/` — store-scoped SQL; `deduct` and `refund` are the two
  statements that move money, and each successful movement posts a journal pair.
- `api/` — the endpoints. `toDto` is built from a `GiftCard`, which has never
  held a code.

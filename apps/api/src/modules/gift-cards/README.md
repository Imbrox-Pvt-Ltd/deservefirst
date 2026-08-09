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
- **A card pays what it has.** A £10 card against a £30 basket leaves £20 to pay
  rather than refusing. That is what a customer expects, and it is why `spend`
  returns an amount rather than a boolean.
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
- **The checkout does not yet spend a card.** `quote` and `redeem` exist and are
  tested, and the storefront does not call them — that is named in BLOCK B as
  the next piece rather than hidden behind a screen that looks complete.

## Layout

- `domain/` — codes, balances, and what a card would pay. Pure.
- `application/` — issuing, adjusting, quoting, redeeming.
- `infrastructure/` — store-scoped SQL; `deduct` and `refund` are the two
  statements that move money.
- `api/` — the endpoints. `toDto` is built from a `GiftCard`, which has never
  held a code.

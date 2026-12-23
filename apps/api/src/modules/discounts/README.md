# Discounts

Codes a shopper types at checkout, and what comes off the basket.

`B24-004` recorded Discounts as a **missing product** rather than missing
chrome: no table, no module, no screen. This is the product.

## The line this module walks

A discount a merchant can create and nothing can apply is a list of strings
pretending to be a feature. So the domain carries `evaluate(discount, basket)` —
the question a checkout asks — and the answer changes a total.

## Rules worth knowing

- **The amount is computed, never stored.** A percentage is a rule, not a
  number: 10% of a basket differs per basket, and a stored "amount off" would be
  right once.
- **Rounding is named and goes down.** 10% of 1999 minor units is 199, not 200 —
  the shop never gives away a penny it did not intend, and nobody is charged a
  fraction of one.
- **A discount never exceeds the basket.** £20 off a £5 basket takes £5. A
  negative total is not a refund; it is a bug that reaches a payment provider.
- **A basket is a whole number of minor units, and never negative.** A
  negative subtotal used to evaluate as a negative amount; an unreadable one
  used to evaluate as `null`. Neither is a price a code can take money off.
- **A usage limit is a whole number, or it is refused.** Garbage used to be
  stored as unlimited, because an unreadable limit became `null` and `null`
  means without limit.
- **A fixed amount needs a currency**, and refuses a basket in another one.
  Converting would be inventing a rate.
- **Currencies are upper-cased.** `usd` and `USD` are the same currency to the
  shop; storing them as two spellings made checkout refuse a code the merchant
  had just created.
- **Codes are upper-cased.** `SAVE10` and `save10` are the same code to the
  person reading it off an email.
- **Refusals name the rule.** "That code ended on 3 August" is actionable;
  "not valid" is a dead end — except for an unknown code, which answers the same
  way as an archived one so the endpoint cannot enumerate what exists.
- **Redemptions are counted when an order is PLACED**, never when a code is
  typed, and the increment is one statement guarded by the limit — so the last
  of ten codes cannot be used eleven times by two simultaneous orders.

## Deliberately absent

No redemption charts, no revenue-influenced figures. `usageCount` is the only
number here and it counts placed orders.

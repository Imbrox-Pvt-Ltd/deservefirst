/**
 * Storefront · application/checkout-page.ts
 * The checkout, rendered by the platform rather than by the theme.
 *
 * Deliberately not a theme template. A checkout is where money and addresses
 * are handled, and a theme is merchant-editable code — putting the payment step
 * inside it would mean every theme edit is a change to the surface that takes
 * card details, and every theme bug is a checkout bug. Keeping it here also
 * means a store with a half-finished theme can still take an order.
 *
 * Plain HTML forms, no JavaScript. Not nostalgia: a checkout that needs a
 * script to submit is one that fails silently on a bad connection, an old
 * phone, or a blocked bundle — and it fails at the exact moment the customer
 * was about to pay. Everything here works with the network dropping between
 * every step, because each step is a separate POST that either happened or
 * did not.
 *
 * Self-contained styles for the same reason as the store-not-found page: it has
 * to render correctly when it is the only thing that worked.
 * Layer: application.
 */

import { branding } from '@deservefirst/config';

import { escapeHtml } from '../engine';
import { shopperMessage } from './shopper-messages';

export interface CheckoutLineView {
  readonly title: string;
  readonly quantity: number;
  readonly unitPriceMinor: number;
}

export interface CheckoutRateView {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly totalMinor: number;
}

export interface CheckoutMethodView {
  readonly id: string;
  readonly name: string;
  readonly instructions: string | null;
}

export interface CheckoutPageView {
  readonly token: string;
  readonly currency: string;
  readonly lines: readonly CheckoutLineView[];
  readonly subtotalMinor: number;
  readonly discountCode: string | null;
  readonly discountMinor: number;
  /** The card applied, as the shopper recognises it. Null when none is. */
  readonly giftCardLastFour: string | null;
  readonly giftCardMinor: number;
  readonly email: string | null;
  readonly address: Readonly<Record<string, string>> | null;
  readonly rates: readonly CheckoutRateView[];
  readonly chosenRateCode: string | null;
  readonly methods: readonly CheckoutMethodView[];
  readonly chosenMethodId: string | null;
  readonly taxMinor: number | null;
  /**
   * What the customer will actually pay, or null while it is still unknowable.
   *
   * Computed ONCE, by whoever builds this view, and used by both the Total row
   * and the payment instructions. It used to be computed here for the row while
   * the instructions carried their own number — two places that can disagree,
   * which is B25-006's exact shape: money shown that is not money charged.
   */
  readonly payableMinor: number | null;
  readonly missing: readonly string[];
  /** False when this store does not take gift cards, so no field is offered. */
  readonly giftCardsOffered?: boolean;
  /** Shown above the form when a step was refused. */
  readonly error: string | null;
  /**
   * `/fr-ca` when the shopper is buying in a prefixed language, `''` otherwise
   * (**B66-003**).
   *
   * Every form on this page posted to the bare `/checkout/{token}` before,
   * which took a French shopper out of their language at the exact moment they
   * were about to pay — and, because the POST handler reads the token out of
   * the path, a form that DID carry the prefix parsed `checkout` as the token
   * and silently did nothing. The page keeps the shopper where they are.
   */
  readonly rootPath?: string;
  /**
   * The language this shopper is buying in (**B66-004**).
   *
   * Empty falls back to English, which is what every store got before Batch 67
   * — this page was English literals from the day it was written, and a
   * catalogue arriving does not change what an unprefixed shop shows.
   */
  readonly locale?: string;
}

/**
 * A label the shopper reads, from the catalogue rather than from a literal.
 *
 * Bound once per render because every string on the page needs the same
 * locale, and threading it through forty call sites is how one of them ends up
 * in English (**B66-004**).
 */
type Words = (key: string, values?: Readonly<Record<string, string | number>>) => string;

/**
 * Minor units as the customer reads them.
 *
 * Exported since Batch 66 so a refusal carrying an AMOUNT as data can be
 * rendered in the same words the totals beside it use — `Add £4.00 more` and
 * a subtotal of `£46.00` disagreeing about how money looks would read as two
 * different shops.
 */
export function money(minor: number, currency: string): string {
  const symbols: Record<string, string> = { USD: '$', GBP: '£', EUR: '€', INR: '₹', JPY: '¥' };
  const symbol = symbols[currency.toUpperCase()];
  const amount = (minor / 100).toFixed(2);
  return symbol ? `${symbol}${amount}` : `${amount} ${currency.toUpperCase()}`;
}

/**
 * What is still needed, said in words a customer can act on.
 *
 * The domain names these for programmers — `shipping_rate`, `payment_method`.
 * Showing those to somebody trying to buy a shirt would be rude and useless.
 * The words moved to the catalogue in Batch 67 (**B66-004**); what stays here
 * is the mapping from a domain code to a key, because that pairing belongs to
 * the page rather than to the language.
 */
const MISSING_KEYS: Readonly<Record<string, string>> = {
  lines: 'checkout.missing.lines',
  email: 'checkout.missing.email',
  shipping_address: 'checkout.missing.shipping_address',
  phone: 'checkout.missing.phone',
  shipping_rate: 'checkout.missing.shipping_rate',
  tax: 'checkout.missing.tax',
  payment_method: 'checkout.missing.payment_method',
};

const STYLES = `
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px; font: 16px/1.6 ui-sans-serif, system-ui, -apple-system, sans-serif;
    background: #fafafa; color: #1a1a1a;
  }
  main { max-width: 44rem; margin: 0 auto; }
  h1 { font-size: 1.5rem; margin: 0 0 1.5rem; font-weight: 600; }
  h2 { font-size: 1rem; margin: 2rem 0 0.75rem; font-weight: 600; }
  section { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 1.25rem; margin-bottom: 1rem; }
  label { display: block; margin: 0 0 0.75rem; }
  label span { display: block; font-size: 0.85rem; color: #565656; margin-bottom: 0.25rem; }
  input[type=text], input[type=email], input[type=tel] {
    width: 100%; padding: 0.6rem; border: 1px solid #cfcfcf; border-radius: 6px; font: inherit;
  }
  .choice { display: flex; gap: 0.6rem; align-items: flex-start; padding: 0.6rem 0; border-top: 1px solid #f0f0f0; }
  .choice:first-of-type { border-top: 0; }
  .choice small { display: block; color: #565656; }
  .row { display: flex; justify-content: space-between; padding: 0.35rem 0; }
  .row.total { border-top: 1px solid #e5e5e5; margin-top: 0.5rem; padding-top: 0.75rem; font-weight: 600; }
  button {
    font: inherit; padding: 0.7rem 1.2rem; border-radius: 6px; border: 0;
    background: #1a1a1a; color: #fff; cursor: pointer;
  }
  button.secondary { background: #efefef; color: #1a1a1a; }
  .notice { background: #fff4f4; border: 1px solid #f3c9c9; color: #8a1f1f; padding: 0.8rem 1rem; border-radius: 6px; margin-bottom: 1rem; }
  .todo { color: #7a5c00; background: #fff9e6; border: 1px solid #f0dfae; padding: 0.8rem 1rem; border-radius: 6px; margin-bottom: 1rem; }
  .todo ul { margin: 0.4rem 0 0; padding-left: 1.2rem; }
`;

function field(name: string, label: string, value: string, type = 'text', required = true): string {
  return `<label><span>${escapeHtml(label)}</span>
    <input type="${type}" name="${escapeHtml(name)}" value="${escapeHtml(value)}"${required ? ' required' : ''}></label>`;
}

/**
 * The checkout page.
 *
 * One form per decision. A single form for everything would mean a customer
 * losing their address because they mistyped an email — each step stands alone
 * so a refusal costs only that step.
 */
export function renderCheckoutPage(view: CheckoutPageView): string {
  const platform = escapeHtml(branding.platformName);
  const token = escapeHtml(view.token);
  /**
   * Where this page's forms post — the shopper's own language included
   * (**B66-003**).
   */
  const action = `${escapeHtml(view.rootPath ?? '')}/checkout/${token}`;
  const address = view.address ?? {};
  const locale = view.locale ?? '';
  const t: Words = (key, values) => shopperMessage(locale, key, values);
  /** The document's own language, so a screen reader reads French as French. */
  const lang = escapeHtml((locale === '' ? 'en' : locale).toLowerCase());

  const lines = view.lines
    .map(
      (line) =>
        `<div class="row"><span>${escapeHtml(line.title)} × ${line.quantity}</span>
         <span>${escapeHtml(money(line.unitPriceMinor * line.quantity, view.currency))}</span></div>`,
    )
    .join('');

  const chosenRate = view.rates.find((rate) => rate.code === view.chosenRateCode);
  const shippingRow = chosenRate
    ? `<div class="row"><span>${escapeHtml(t('checkout.deliveryLine', { name: chosenRate.name }))}</span>
       <span>${escapeHtml(money(chosenRate.totalMinor, view.currency))}</span></div>`
    : '';

  const taxRow =
    view.taxMinor === null
      ? ''
      : `<div class="row"><span>${escapeHtml(t('checkout.tax'))}</span><span>${escapeHtml(money(view.taxMinor, view.currency))}</span></div>`;

  /**
   * Shown as its own line, named by the code that caused it.
   *
   * A discount folded silently into the subtotal is a number a customer cannot
   * check against the basket they assembled — and the code is what they will
   * quote if they ever ask why.
   */
  const discountRow =
    view.discountMinor > 0
      ? `<div class="row"><span>${escapeHtml(t('checkout.discountLine', { code: view.discountCode ?? '' }))}</span>
         <span>−${escapeHtml(money(view.discountMinor, view.currency))}</span></div>`
      : '';

  /**
   * The ORDER's total, which a gift card does not change.
   *
   * A card is a payment, not a price cut: the shop sold this much, and showing
   * a reduced "total" beside a card would misstate what was bought and leave a
   * customer unable to reconcile the two numbers.
   */
  const orderTotalMinor =
    view.payableMinor === null ? null : view.payableMinor + view.giftCardMinor;

  const total =
    orderTotalMinor !== null
      ? `<div class="row total"><span>${escapeHtml(t('checkout.total'))}</span>
         <span>${escapeHtml(money(orderTotalMinor, view.currency))}</span></div>`
      : '';

  /**
   * What the card takes off what is owed, and what is left to pay.
   *
   * Both shown, and shown BELOW the total, because that is the order the money
   * moves in: this is the order, this much is already paid for, this much is
   * still to come. Only rendered when a card is applied — an "Amount due" row
   * identical to the total above it is noise.
   */
  const giftCardRow =
    view.giftCardMinor > 0
      ? `<div class="row"><span>${escapeHtml(
          view.giftCardLastFour
            ? t('checkout.giftCardLineNamed', { lastFour: view.giftCardLastFour })
            : t('checkout.giftCardLine'),
        )}</span>
         <span>−${escapeHtml(money(view.giftCardMinor, view.currency))}</span></div>`
      : '';

  const dueRow =
    view.giftCardMinor > 0 && view.payableMinor !== null
      ? `<div class="row total"><span>${escapeHtml(t('checkout.leftToPay'))}</span>
         <span>${escapeHtml(money(view.payableMinor, view.currency))}</span></div>`
      : '';

  const rates = view.rates
    .map(
      (rate) => `<div class="choice">
        <input type="radio" id="rate-${escapeHtml(rate.code)}" name="rate" value="${escapeHtml(rate.code)}"
          ${rate.code === view.chosenRateCode ? 'checked' : ''}>
        <label for="rate-${escapeHtml(rate.code)}" style="margin:0">
          <strong>${escapeHtml(rate.name)}</strong> — ${escapeHtml(money(rate.totalMinor, view.currency))}
          ${rate.description ? `<small>${escapeHtml(rate.description)}</small>` : ''}
        </label></div>`,
    )
    .join('');

  const methods = view.methods
    .map(
      (method) => `<div class="choice">
        <input type="radio" id="pm-${escapeHtml(method.id)}" name="payment_provider_id" value="${escapeHtml(method.id)}"
          ${method.id === view.chosenMethodId ? 'checked' : ''}>
        <label for="pm-${escapeHtml(method.id)}" style="margin:0">
          <strong>${escapeHtml(method.name)}</strong>
          ${method.instructions ? `<small>${escapeHtml(method.instructions)}</small>` : ''}
        </label></div>`,
    )
    .join('');

  const todo =
    view.missing.length > 0
      ? `<div class="todo"><strong>${escapeHtml(t('checkout.todo.title'))}</strong><ul>${view.missing
          .map(
            (piece) =>
              `<li>${escapeHtml(MISSING_KEYS[piece] ? t(MISSING_KEYS[piece]!) : piece)}</li>`,
          )
          .join('')}</ul></div>`
      : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t('checkout.title'))} &middot; ${platform}</title>
<meta name="robots" content="noindex, nofollow">
<style>${STYLES}</style>
</head>
<body>
<main>
  <h1>${escapeHtml(t('checkout.heading'))}</h1>
  ${view.error ? `<div class="notice">${escapeHtml(view.error)}</div>` : ''}
  ${todo}

  <section>
    <h2 style="margin-top:0">${escapeHtml(t('checkout.section.order'))}</h2>
    ${lines}
    <div class="row"><span>${escapeHtml(t('checkout.subtotal'))}</span><span>${escapeHtml(money(view.subtotalMinor, view.currency))}</span></div>
    ${discountRow}${shippingRow}${taxRow}${total}${giftCardRow}${dueRow}
  </section>

  <form method="post" action="${action}">
    <section>
      <h2 style="margin-top:0">${escapeHtml(t('checkout.section.contact'))}</h2>
      ${field('email', t('checkout.field.email'), view.email ?? '', 'email')}
      <h2>${escapeHtml(t('checkout.section.address'))}</h2>
      ${field('name', t('checkout.field.name'), String(address.name ?? ''))}
      ${field('line1', t('checkout.field.line1'), String(address.line1 ?? ''))}
      ${field('line2', t('checkout.field.line2'), String(address.line2 ?? ''), 'text', false)}
      ${field('city', t('checkout.field.city'), String(address.city ?? ''))}
      ${field('postalCode', t('checkout.field.postalCode'), String(address.postalCode ?? ''), 'text', false)}
      ${field('countryCode', t('checkout.field.countryCode'), String(address.countryCode ?? ''))}
      ${field('phone', t('checkout.field.phone'), String(address.phone ?? ''), 'tel', false)}
      <button type="submit">${escapeHtml(t('checkout.action.saveContact'))}</button>
      <h2>${escapeHtml(t('checkout.section.discount'))}</h2>
      ${field('discount_code', t('checkout.field.discountCode'), view.discountCode ?? '', 'text', false)}
      <button type="submit">${escapeHtml(t('checkout.action.applyCode'))}</button>
    </section>
  </form>

  ${
    // An applied card keeps the box, because the box is how it is taken off.
    view.giftCardsOffered === false && !view.giftCardLastFour
      ? ''
      : `<form method="post" action="${action}">
    <section>
      <h2 style="margin-top:0">${escapeHtml(t('checkout.section.giftCard'))}</h2>
      ${
        view.giftCardLastFour
          ? `<p>${escapeHtml(
              t('checkout.giftCard.applied', {
                lastFour: view.giftCardLastFour,
                amount: money(view.giftCardMinor, view.currency),
              }),
            )}</p>`
          : ''
      }
      ${
        /**
         * The field is emptied once a card is on, so submitting it blank is how
         * a shopper takes the card back off — the same gesture the discount box
         * uses, rather than a second button that means "remove".
         */
        field('gift_card_code', t('checkout.field.giftCardCode'), '', 'text', false)
      }
      <button type="submit" class="secondary">${escapeHtml(
        view.giftCardLastFour
          ? t('checkout.action.replaceGiftCard')
          : t('checkout.action.applyGiftCard'),
      )}</button>
    </section>
  </form>`
  }

  ${
    view.rates.length > 0
      ? `<form method="post" action="${action}">
    <section><h2 style="margin-top:0">${escapeHtml(t('checkout.section.delivery'))}</h2>${rates}
      <button type="submit" class="secondary">${escapeHtml(
        t('checkout.action.chooseDelivery'),
      )}</button></section></form>`
      : `<section><h2 style="margin-top:0">${escapeHtml(t('checkout.section.delivery'))}</h2>
      <p>${escapeHtml(t('checkout.delivery.none'))}</p></section>`
  }

  ${
    view.methods.length > 0
      ? `<form method="post" action="${action}">
    <section><h2 style="margin-top:0">${escapeHtml(t('checkout.section.payment'))}</h2>${methods}
      <button type="submit" class="secondary">${escapeHtml(
        t('checkout.action.choosePayment'),
      )}</button></section></form>`
      : `<section><h2 style="margin-top:0">${escapeHtml(t('checkout.section.payment'))}</h2>
      <p>${escapeHtml(t('checkout.payment.none'))}</p></section>`
  }

  <form method="post" action="${action}/place">
    <section>
      <button type="submit"${view.missing.length > 0 ? ' disabled' : ''}>${escapeHtml(
        t('checkout.action.placeOrder'),
      )}</button>
    </section>
  </form>
</main>
</body>
</html>`;
}

/**
 * The page after the order exists.
 *
 * Shows the reference prominently because it is the one thing the customer will
 * be asked for if anything goes wrong, and the payment instructions because for
 * cash on delivery and bank transfer THIS is where the customer learns what to
 * do — there is nothing else coming.
 */
export function renderOrderConfirmationPage(view: {
  readonly reference: string;
  readonly email: string;
  readonly totalMinor: number;
  readonly giftCardMinor: number;
  readonly amountDueMinor: number;
  readonly currency: string;
  readonly instructions: string | null;
  readonly paid: boolean;
  /**
   * The same language the checkout that placed this order was read in
   * (**B66-004**). A receipt arriving in another language than the page the
   * customer just agreed to reads as somebody else's order.
   */
  readonly locale?: string;
  /** Keeps "continue shopping" inside the shopper's language. */
  readonly rootPath?: string;
}): string {
  const platform = escapeHtml(branding.platformName);
  const locale = view.locale ?? '';
  const t: Words = (key, values) => shopperMessage(locale, key, values);
  const lang = escapeHtml((locale === '' ? 'en' : locale).toLowerCase());
  const home = escapeHtml(view.rootPath ?? '') || '/';

  /**
   * The card and what it left owing, shown only when there was one.
   *
   * A receipt reading "Total $49.99" beside "have $29.99 ready for the courier"
   * and nothing explaining the £20 difference is a receipt that invites a
   * dispute. The same two conditional rows as the checkout, so the page the
   * customer agreed to and the page they keep say the same thing.
   */
  const giftCardRows =
    view.giftCardMinor > 0
      ? `<div class="row"><span>${escapeHtml(t('confirmation.paidByGiftCard'))}</span><span>−${escapeHtml(
          money(view.giftCardMinor, view.currency),
        )}</span></div>
    <div class="row total"><span>${escapeHtml(t('confirmation.leftToPay'))}</span><span>${escapeHtml(
      money(view.amountDueMinor, view.currency),
    )}</span></div>`
      : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t('confirmation.title', { reference: view.reference }))} &middot; ${platform}</title>
<meta name="robots" content="noindex, nofollow">
<style>${STYLES}</style>
</head>
<body>
<main>
  <h1>${escapeHtml(t('confirmation.heading'))}</h1>
  <section>
    <div class="row"><span>${escapeHtml(t('confirmation.reference'))}</span><strong>${escapeHtml(view.reference)}</strong></div>
    <div class="row"><span>${escapeHtml(t('confirmation.total'))}</span><span>${escapeHtml(money(view.totalMinor, view.currency))}</span></div>
    ${giftCardRows}
    <div class="row"><span>${escapeHtml(t('confirmation.sentTo'))}</span><span>${escapeHtml(view.email)}</span></div>
  </section>
  ${
    view.instructions
      ? `<section><h2 style="margin-top:0">${escapeHtml(
          t('confirmation.howToPay'),
        )}</h2><p>${escapeHtml(view.instructions)}</p></section>`
      : ''
  }
  <p><a href="${home}">${escapeHtml(t('confirmation.continue'))}</a></p>
</main>
</body>
</html>`;
}

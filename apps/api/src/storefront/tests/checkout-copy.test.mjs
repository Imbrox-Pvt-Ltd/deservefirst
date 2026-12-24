/**
 * Storefront · tests/checkout-copy.test.mjs
 * The checkout, in the shopper's language — all of it (**B66-004**).
 *
 * Batch 66 gave this page a catalogue and used it for one sentence. The result
 * read worse than the page it replaced: a French refusal surrounded by English
 * labels looks like a bug, where a uniformly English page at least looks
 * deliberate. This closes it — and the assertions are shaped so that the NEXT
 * literal somebody adds fails rather than blends in.
 *
 * Three things are pinned:
 *
 *   1. the rendered French page contains none of the English chrome, and the
 *      rendered English page is unchanged from what shipped;
 *   2. the two catalogues in `shopper-messages.ts` hold the same key set, so a
 *      key added in one language cannot silently fall back in the other;
 *   3. `html lang` follows the shopper, because a screen reader announcing
 *      French copy as English is the version of this bug nobody sees.
 *
 * The renderer is called directly rather than over HTTP: what is being checked
 * is the words, and a live fetch would test the router as well as the copy.
 * The live pages are in BLOCK B.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  renderCheckoutPage,
  renderOrderConfirmationPage,
  shopperMessage,
  SHOPPER_MESSAGE_KEYS,
} from '../../../dist/storefront/application/index.js';

const VIEW = {
  token: 'tok_1',
  currency: 'USD',
  lines: [{ title: 'Linen Shirt', quantity: 1, unitPriceMinor: 4500 }],
  subtotalMinor: 4500,
  discountCode: 'TENOFF',
  discountMinor: 450,
  giftCardLastFour: '4242',
  giftCardMinor: 1000,
  email: 'shopper@example.test',
  address: { name: 'A Shopper', line1: '1 Rue', city: 'Montréal', postalCode: 'H2X', countryCode: 'CA', phone: '' },
  rates: [{ code: 'std', name: 'Standard', description: '3–5 days', totalMinor: 500 }],
  chosenRateCode: 'std',
  methods: [{ id: 'pm_1', name: 'Cash on delivery', instructions: 'Have it ready' }],
  chosenMethodId: 'pm_1',
  taxMinor: 0,
  payableMinor: 3550,
  missing: ['email', 'shipping_rate'],
  error: null,
};

const CONFIRMATION = {
  reference: 'R-1001',
  email: 'shopper@example.test',
  totalMinor: 4550,
  giftCardMinor: 1000,
  amountDueMinor: 3550,
  currency: 'USD',
  instructions: 'Pay the courier.',
  paid: false,
};

/** Every English word this page used to hard-code, as a sweep. */
const ENGLISH_CHROME = [
  'Checkout',
  'Your order',
  'Subtotal',
  'Delivery address',
  'Full name',
  'Postcode',
  'Country code',
  'Save contact and address',
  'Discount code',
  'Apply code',
  'Gift card code',
  'Apply gift card',
  'Replace or remove card',
  'Choose delivery',
  'Choose payment',
  'Place order',
  'Left to pay',
  'Before you can place this order',
  'Enter an email address',
  'Choose how you would like this delivered',
];

test('the French checkout carries none of the English chrome', () => {
  const html = renderCheckoutPage({ ...VIEW, locale: 'fr-CA', rootPath: '/fr-ca' });

  const leaked = ENGLISH_CHROME.filter((phrase) => html.includes(phrase));
  assert.deepEqual(leaked, [], 'these English strings are still rendered to a French shopper');
});

test('and it carries the French the catalogue promises', () => {
  const html = renderCheckoutPage({ ...VIEW, locale: 'fr-CA', rootPath: '/fr-ca' });

  for (const phrase of [
    'Paiement',
    'Votre commande',
    'Sous-total',
    'Adresse de livraison',
    'Nom complet',
    'Code postal',
    'Enregistrer les coordonnées',
    'Code de remise',
    'Appliquer le code',
    'Passer la commande',
    'Reste à payer',
    'Avant de passer cette commande',
  ]) {
    assert.ok(html.includes(phrase), `the French checkout is missing “${phrase}”`);
  }
});

test('the English checkout is unchanged for the shops that never asked for another language', () => {
  /**
   * Most stores. A translation layer that alters what a monolingual shop
   * renders has broken something for everybody to serve nobody.
   */
  const html = renderCheckoutPage({ ...VIEW, locale: '', rootPath: '' });

  for (const phrase of ['Checkout', 'Your order', 'Subtotal', 'Place order', 'Left to pay']) {
    assert.ok(html.includes(phrase), `the English checkout lost “${phrase}”`);
  }
  assert.ok(!html.includes('Paiement'));
});

test('the missing-field list speaks the shopper’s language', () => {
  /**
   * These were a private `Record<string, string>` of English sentences — the
   * one part of the page a shopper reads when they are stuck, so the last one
   * that should have stayed English.
   */
  const fr = renderCheckoutPage({ ...VIEW, locale: 'fr-CA' });

  assert.ok(fr.includes('Indiquez une adresse courriel'));
  assert.ok(fr.includes('Choisissez le mode de livraison'));
  assert.ok(!fr.includes('Enter an email address'));
});

test('a domain code with no label still renders the code rather than nothing', () => {
  /**
   * `MISSING_KEYS` maps a domain word to a key. A word it does not know —
   * added by a later batch — must still appear, because an empty bullet under
   * "before you can place this order" is a shopper stuck with no reason given.
   */
  const html = renderCheckoutPage({ ...VIEW, locale: 'fr-CA', missing: ['something_new'] });
  assert.ok(html.includes('something_new'));
});

test('the amounts and the merchant’s own words are never translated', () => {
  /**
   * The line titles, the rate names, the payment instructions and the money
   * belong to the merchant and to arithmetic. A catalogue that reached them
   * would be translating a product's name.
   */
  const html = renderCheckoutPage({ ...VIEW, locale: 'fr-CA' });

  assert.ok(html.includes('Linen Shirt'));
  assert.ok(html.includes('Standard'));
  assert.ok(html.includes('Cash on delivery'));
  assert.ok(html.includes('$45.00'));
});

test('html lang follows the shopper', () => {
  assert.match(renderCheckoutPage({ ...VIEW, locale: 'fr-CA' }), /<html lang="fr-ca">/);
  assert.match(renderCheckoutPage({ ...VIEW, locale: '' }), /<html lang="en">/);
  assert.match(
    renderOrderConfirmationPage({ ...CONFIRMATION, locale: 'fr-CA' }),
    /<html lang="fr-ca">/,
  );
});

test('the confirmation follows the checkout that placed it', () => {
  const fr = renderOrderConfirmationPage({ ...CONFIRMATION, locale: 'fr-CA', rootPath: '/fr-ca' });

  assert.ok(fr.includes('Merci'));
  assert.ok(fr.includes('Numéro de commande'));
  assert.ok(fr.includes('Payé par carte-cadeau'));
  assert.ok(fr.includes('Comment payer'));
  assert.ok(!fr.includes('Thank you'));
  assert.ok(!fr.includes('Order reference'));
});

test('“continue shopping” keeps the shopper in their language', () => {
  /**
   * The one link on the receipt. Sending a French customer to the English home
   * page is a small thing that undoes the whole page.
   */
  const fr = renderOrderConfirmationPage({ ...CONFIRMATION, locale: 'fr-CA', rootPath: '/fr-ca' });
  assert.match(fr, /href="\/fr-ca"/);

  const en = renderOrderConfirmationPage({ ...CONFIRMATION, locale: '', rootPath: '' });
  assert.match(en, /href="\/"/);
});

test('the two catalogues hold the same key set', () => {
  /**
   * The guard that makes a second catalogue safe. A key added to `EN` and not
   * to `FR` falls back to English silently — which is exactly the state this
   * batch exists to end, arriving one string at a time.
   */
  const source = readFileSync(
    new URL('../application/shopper-messages.ts', import.meta.url),
    'utf8',
  );
  const block = (name) => (new RegExp(`const ${name}: Catalogue = \\{[\\s\\S]*?\\n\\};`).exec(source) ?? [''])[0];
  const keysIn = (text) => [...text.matchAll(/^\s{2}'([\w.]+)':/gm)].map((match) => match[1]);

  const en = keysIn(block('EN'));
  const fr = keysIn(block('FR'));

  assert.ok(en.length >= 55, `expected the full catalogue, found ${en.length}`);
  assert.deepEqual(
    en.filter((key) => !fr.includes(key)),
    [],
    'these keys have no French entry',
  );
  assert.deepEqual(
    fr.filter((key) => !en.includes(key)),
    [],
    'these French keys translate something English no longer has',
  );
  assert.deepEqual([...SHOPPER_MESSAGE_KEYS].sort(), [...en].sort());
});

test('every key resolves in both languages, and differs between them', () => {
  const skip = new Set(['checkout.total', 'confirmation.total']);

  for (const key of SHOPPER_MESSAGE_KEYS) {
    const en = shopperMessage('en', key, {});
    const fr = shopperMessage('fr-CA', key, {});
    assert.notEqual(en, key, `${key} has no English entry`);
    assert.notEqual(fr, key, `${key} has no French entry`);
    if (!skip.has(key)) {
      assert.notEqual(fr, en, `${key} is not translated, only copied`);
    }
  }
});

// --- the surfaces with no page and no store (B67-004) ------------------------

import { renderStoreNotFoundPage } from '../../../dist/storefront/application/index.js';
import { preferredLocale } from '../../../dist/storefront/api/storefront.handler.js';

test('the store-not-found page speaks the language the browser asked for', () => {
  /**
   * The hardest page on the platform to localise honestly: there is no store,
   * so there is no merchant's language to follow, and the visitor's own
   * `Accept-Language` is the only signal that exists. Everywhere else takes
   * its answer from the store or the path prefix, both of which are decisions
   * rather than preferences — this page has neither.
   */
  const fr = renderStoreNotFoundPage({ host: 'boutique.example', locale: 'fr-CA' });

  assert.match(fr, /<html lang="fr-ca">/);
  assert.ok(fr.includes('Il n’y a aucune boutique à cette adresse'));
  assert.ok(fr.includes('Rien n’est publié à l’adresse'));
  assert.ok(fr.includes('L’adresse est peut-être mal saisie'));
  assert.ok(!fr.includes('There’s no store at this address'));
});

test('and English when the browser said nothing', () => {
  const en = renderStoreNotFoundPage({ host: 'shop.example' });

  assert.match(en, /<html lang="en">/);
  assert.ok(en.includes('There’s no store at this address'));
});

test('the host keeps its <code> styling and its escaping', () => {
  /**
   * The template comes from our catalogue and is trusted; the hostname is
   * whatever somebody typed and is not. Escaping the assembled sentence would
   * have printed `&lt;code&gt;` at a visitor; escaping the value and leaving
   * the template is what keeps both true.
   */
  const html = renderStoreNotFoundPage({ host: '<script>x</script>.example', locale: 'fr-CA' });

  assert.ok(html.includes('<code>&lt;script&gt;'), 'the host is wrapped and escaped');
  assert.ok(!html.includes('<script>x</script>'), 'and never rendered as markup');
});

test('the no-theme page is a different page in both languages', () => {
  /**
   * Reached only for a host that DID resolve, so a store exists and its own
   * language is the better answer — the audience is almost always the merchant
   * looking at their own half-built shop.
   */
  const fr = renderStoreNotFoundPage({ host: 'demo.example', reason: 'no-theme', locale: 'fr-CA' });
  const en = renderStoreNotFoundPage({ host: 'demo.example', reason: 'no-theme' });

  assert.ok(fr.includes('Cette boutique n’a pas encore de thème'));
  assert.ok(en.includes('This store has no theme yet'));
  // Neither page ever suggests which stores exist.
  assert.ok(!fr.includes('did you mean') && !en.includes('did you mean'));
});

test('the checkout’s bare refusals are catalogue keys in both languages', () => {
  for (const key of [
    'checkout.error.noOrders',
    'checkout.error.nothingToCheckOut',
    'checkout.error.noSuchCheckout',
    'checkout.error.noSuchOrder',
  ]) {
    const en = shopperMessage('en', key, {});
    const fr = shopperMessage('fr-CA', key, {});
    assert.notEqual(en, key, `${key} has no English entry`);
    assert.notEqual(fr, key, `${key} has no French entry`);
    assert.notEqual(fr, en, `${key} is not translated, only copied`);
  }
});

test('an Accept-Language header is read narrowly, and never trusted as a locale', () => {
  /**
   * The first tag wins and quality values are ignored — a full negotiation
   * would be a library and a decision surface for the one page where the
   * platform knows least. Anything unparseable answers empty, which the
   * catalogue reads as English rather than as a key.
   */
  assert.equal(preferredLocale('fr-CA,fr;q=0.9,en;q=0.8'), 'fr-CA');
  assert.equal(preferredLocale('fr'), 'fr');
  assert.equal(preferredLocale('  en-GB , fr '), 'en-GB');
  assert.equal(preferredLocale(''), '');
  assert.equal(preferredLocale(null), '');
  assert.equal(preferredLocale('*'), '');
  assert.equal(preferredLocale('../../etc/passwd'), '', 'a path is not a language');
  assert.equal(preferredLocale('<script>'), '', 'nor is markup');
});

// --- the rest of the handler's shopper replies (B68-006) ---------------------

test('every storefront reply a shopper reads has both languages', () => {
  /**
   * The copy half of finishing this file. These are the sentences a person
   * meets when something goes wrong away from the checkout — a cross-site
   * POST, an unavailable product, a section a theme asked for and did not get.
   * Protocol-level `Not found` and `Method not allowed` are deliberately NOT
   * here: nobody reads those while shopping, and translating a 405 would be
   * translating a fact about HTTP.
   */
  for (const key of [
    'storefront.error.crossOrigin',
    'storefront.error.cartFields',
    'storefront.error.productUnavailable',
    'storefront.error.noSuchEndpoint',
    'storefront.error.noSuchSection',
    'storefront.error.sectionIdRequired',
    'storefront.error.productAndSectionRequired',
    'storefront.error.noRequests',
    'storefront.error.emailRequired',
    'storefront.error.requestEmpty',
    'storefront.error.tooMany',
  ]) {
    const en = shopperMessage('en', key, {});
    const fr = shopperMessage('fr-CA', key, {});
    assert.notEqual(en, key, `${key} has no English entry`);
    assert.notEqual(fr, key, `${key} has no French entry`);
    assert.notEqual(fr, en, `${key} is not translated, only copied`);
  }
});

test('the field names a theme posts are never translated', () => {
  /**
   * `section_id` and `product_id` are wire format — a theme sends them and a
   * developer reads them. Translating the NAMES would make the sentence
   * useless to the person it is for, which is the tenant-words rule
   * (**B67-003**) pointing the other way: the platform owns this sentence, and
   * the identifiers inside it belong to the protocol.
   */
  const fr = shopperMessage('fr-CA', 'storefront.error.productAndSectionRequired', {});
  assert.ok(fr.includes('product_id') && fr.includes('section_id'));
});

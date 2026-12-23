/**
 * apps/api · tests/storefront-purchase.e2e.test.mjs
 * Browse, add, change, check out, place — against a running storefront.
 *
 * This path had THREE independent faults on the night it was first driven end
 * to end, and every one of them returned a page-shaped response with a
 * plausible message: the product form posted to a route nothing handled, a
 * blank quantity read as zero, and multipart bodies were not parsed at all. Not
 * one was visible to a test that renders HTML and asserts on it.
 *
 * So this speaks HTTP the way a browser does — form encodings included — and
 * checks what came back, not what was rendered.
 *
 * SKIPPED, not failed, when `DF_STORE_ORIGIN` does not name a storefront that
 * answers. A developer running `pnpm test` without a server should not be told
 * their change broke commerce — and should not have carts, line items and
 * orders written into somebody else's stack either (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { skipNote, storeOrigin } from './stack.mjs';

/**
 * No default (**B82-017**).
 *
 * This was `?? 'http://demo.localhost:5100'` — a hostname AND a port, both
 * guessed. Everything below here POSTs: it adds to a cart, changes quantities
 * and places an order. A guessed origin means those land in whichever stack is
 * listening on 5100, and `demo.localhost` is not even a store this repository's
 * seed creates, so the guess was wrong about both halves.
 */
const ORIGIN = storeOrigin();

let reachable = false;
let variantId = null;
/**
 * The product this suite drives, discovered rather than named.
 *
 * It was `linen-shirt`, hardcoded — a handle NO seed in this repository creates.
 * So on any machine but the one it was written on, the variant scrape found
 * nothing and all six tests skipped themselves with "no variant on the demo
 * product", which reads as a missing fixture rather than as a suite that cannot
 * run anywhere (**B82-021**).
 *
 * Taken from the product sitemap, which the PLATFORM generates: a theme that
 * lists no products on its home page is a theme, not a broken storefront, and a
 * suite that crawls for links is a suite that depends on somebody's markup.
 */
let productPath = null;
/** The product's own title, read from the page rather than written in here. */
let productTitle = null;

/**
 * The money figures a page shows, as numbers.
 *
 * Tags are stripped first, so a `data-price="12900"` attribute a theme happens
 * to carry is not mistaken for a rendered price. Separators are dropped before
 * parsing, because `$2,249.85` and `$387.00` must compare as numbers — the
 * `money` filter's formatting is not what is under test here.
 */
function amountsIn(html) {
  const text = html.replace(/<[^>]*>/g, ' ');
  return [...text.matchAll(/\d[\d,]*\.\d{2}/g)].map((match) =>
    Number(match[0].replace(/,/g, '')),
  );
}

/** Follows nothing: a redirect is the answer, and its target is the assertion. */
const post = (path, body, cookie, type = 'application/x-www-form-urlencoded') =>
  fetch(`${ORIGIN}${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': type, ...(cookie ? { cookie } : {}) },
    body,
  });

const get = (path, cookie) =>
  fetch(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} });

const cookieFrom = (response) =>
  (response.headers.getSetCookie?.() ?? [])
    .map((entry) => entry.split(';')[0])
    .join('; ') || null;

before(async () => {
  if (ORIGIN === null) {
    console.log(skipNote('running storefront', 'DF_STORE_ORIGIN'));
    return;
  }
  try {
    const response = await fetch(`${ORIGIN}/`, { signal: AbortSignal.timeout(3000) });
    reachable = response.ok;
    if (reachable) {
      productPath = await discoverProduct();
      if (productPath) {
        // The variant a form would carry, taken from the page a shopper is on.
        const page = await (await fetch(`${ORIGIN}${productPath}`)).text();
        variantId = /name="id"\s+value="([^"]+)"/.exec(page)?.[1] ?? null;
        /**
         * The title from `<title>`, which the PLATFORM fills.
         *
         * `page_title` is set per page type by the handler, so every theme's
         * head carries it — unlike an `<h1>`, which is the theme's own choice.
         */
        // A theme may write the store's name after the product's.
        productTitle = /<title>([^<]*)<\/title>/.exec(page)?.[1]?.split(' – ')[0].trim() || null;
      }
    }
  } catch {
    reachable = false;
  }
  if (!reachable) console.log(`      (skipped — no storefront at ${ORIGIN})`);
  else if (!productPath) console.log(`      (skipped — ${ORIGIN} has no published product)`);
});

/**
 * A product path this store actually publishes.
 *
 * `DF_STORE_PRODUCT` first for the developer pointing this at one deliberately;
 * otherwise the first `<loc>` in the product sitemap. Only the PATH is taken
 * from it — the sitemap writes canonical absolute URLs on the store's own
 * domain, which is not the origin this suite was told to drive.
 */
async function discoverProduct() {
  const named = String(process.env.DF_STORE_PRODUCT ?? '').trim();
  if (named !== '') return named.startsWith('/') ? named : `/products/${named}`;

  const response = await fetch(`${ORIGIN}/sitemap_product_1.xml`);
  if (!response.ok) return null;
  return /<loc>[^<]*(\/products\/[^<\s?]+)<\/loc>/.exec(await response.text())?.[1] ?? null;
}

const ready = (t) => {
  if (!reachable) return t.skip(), false;
  if (!productPath) return t.skip('no published product on this store'), false;
  if (!variantId) return t.skip('the product page carries no variant id'), false;
  // Guarded rather than asserted inside each test: `includes(null)` coerces to
  // the string "null" and fails with a message about the wrong thing.
  if (!productTitle) return t.skip('the product page carries no <title>'), false;
  return true;
};

describe('a shopper filling a cart', () => {
  test('the product form posts to a route that exists', async (t) => {
    if (!ready(t)) return;

    // The action the theme renders — not a path this test made up.
    const page = await (await fetch(`${ORIGIN}${productPath}`)).text();
    const action = /<form[^>]+action="([^"]*cart[^"]*)"/.exec(page)?.[1];
    assert.equal(action, '/cart/add', 'the form must post where the handler listens');
  });

  test('a BLANK quantity means one, which is what every theme sends', async (t) => {
    if (!ready(t)) return;

    /**
     * The reference theme's quantity input is empty, so a browser posts
     * `quantity=`. That read as zero and the add was refused for missing the
     * quantity it had sent.
     */
    const response = await post('/cart/add', `id=${variantId}&quantity=`);
    assert.equal(response.status, 303, await response.clone().text());

    const cart = await (await get('/cart', cookieFrom(response))).text();
    assert.ok(
      cart.includes(productTitle),
      `the cart must name what was added — expected "${productTitle}"`,
    );
  });

  test('an explicit zero is still refused', async (t) => {
    if (!ready(t)) return;
    // Somebody who typed zero meant zero.
    const response = await post('/cart/add', `id=${variantId}&quantity=0`);
    assert.equal(response.status, 422);
  });

  test('a multipart body is read, because that is what FormData sends', async (t) => {
    if (!ready(t)) return;

    /**
     * A browser encodes `FormData` as multipart and offers no way to ask for
     * anything else. The platform parsed urlencoded and JSON only, so every
     * add made by a theme's JavaScript arrived with no fields at all.
     *
     * The boundary is deliberately mixed-case: reading it out of a lowercased
     * content-type matches nothing, which looks identical to not parsing
     * multipart, and cost a round of debugging once already.
     */
    const boundary = '----TestBoundaryMixedCase';
    const body =
      `--${boundary}\r\nContent-Disposition: form-data; name="id"\r\n\r\n${variantId}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="quantity"\r\n\r\n\r\n` +
      `--${boundary}--\r\n`;

    const response = await post('/cart/add', body, null, `multipart/form-data; boundary=${boundary}`);
    assert.equal(response.status, 303, await response.clone().text());
    const cart = await (await get('/cart', cookieFrom(response))).text();
    assert.ok(cart.includes(productTitle), 'a multipart add must reach the cart like any other');
  });

  test('an unknown variant is refused rather than silently ignored', async (t) => {
    if (!ready(t)) return;
    const response = await post('/cart/add', 'id=var_does_not_exist&quantity=1');
    assert.equal(response.status, 422);
  });
});

describe('the cart form', () => {
  test('posting the cart applies the quantities and can check out', async (t) => {
    if (!ready(t)) return;

    const added = await post('/cart/add', `id=${variantId}&quantity=`);
    const cookie = cookieFrom(added);
    assert.ok(cookie, 'adding must issue a cart cookie');

    /**
     * The unit price, taken from the cart holding ONE of them.
     *
     * The expected subtotal used to be the literal `135` — three at $45, from a
     * product no seed in this repository creates. Read from the quantity-one
     * cart instead: whatever the store's own product costs, the cart is already
     * showing it, so the next line can assert the multiplication rather than a
     * price somebody remembered.
     */
    const one = await (await get('/cart', cookie)).text();
    const unit = amountsIn(one).at(0);
    assert.ok(unit !== undefined, 'the cart must show a price for the line it holds');

    /**
     * `updates[]` is POSITIONAL — the nth value is the nth line. Collapsing
     * repeats to the first value would set line one and drop the rest, which is
     * the sort of half-working that is harder to notice than a refusal.
     */
    const updated = await post('/cart', 'updates[]=3&note=', cookie);
    assert.equal(updated.status, 303);

    const cart = await (await get('/cart', cookie)).text();
    assert.ok(
      amountsIn(cart).includes(unit * 3),
      `the subtotal must follow the new quantity — expected ${unit * 3}, saw ${amountsIn(cart).join(', ')}`,
    );

    // The exact path `/cart` used to fall through to the generic form handler,
    // which refused a store's own cart form for carrying no `form_type`.
    const checkout = await post('/cart', 'updates[]=3&checkout=', cookie);
    assert.equal(checkout.status, 303);
    assert.match(
      checkout.headers.get('location') ?? '',
      /^\/checkout\/[0-9a-f]+$/,
      'checking out must open a checkout',
    );
  });
});

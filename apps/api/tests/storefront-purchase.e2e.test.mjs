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
 * SKIPPED, not failed, when no storefront answers. A developer running
 * `pnpm test` without a server should not be told their change broke commerce.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

const ORIGIN = process.env.DF_STORE_ORIGIN ?? 'http://demo.localhost:5100';

let reachable = false;
let variantId = null;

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
  try {
    const response = await fetch(`${ORIGIN}/`, { signal: AbortSignal.timeout(3000) });
    reachable = response.ok;
    if (reachable) {
      // The variant a form would carry, taken from the page a shopper is on.
      const page = await (await fetch(`${ORIGIN}/products/linen-shirt`)).text();
      variantId = /name="id"\s+value="([^"]+)"/.exec(page)?.[1] ?? null;
    }
  } catch {
    reachable = false;
  }
  if (!reachable) console.log(`      (skipped — no storefront at ${ORIGIN})`);
});

const ready = (t) => {
  if (!reachable) return t.skip(), false;
  if (!variantId) return t.skip('no variant on the demo product'), false;
  return true;
};

describe('a shopper filling a cart', () => {
  test('the product form posts to a route that exists', async (t) => {
    if (!ready(t)) return;

    // The action the theme renders — not a path this test made up.
    const page = await (await fetch(`${ORIGIN}/products/linen-shirt`)).text();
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
    assert.match(cart, /Linen Shirt/);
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
    assert.match(await (await get('/cart', cookieFrom(response))).text(), /Linen Shirt/);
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
     * `updates[]` is POSITIONAL — the nth value is the nth line. Collapsing
     * repeats to the first value would set line one and drop the rest, which is
     * the sort of half-working that is harder to notice than a refusal.
     */
    const updated = await post('/cart', 'updates[]=3&note=', cookie);
    assert.equal(updated.status, 303);

    const cart = await (await get('/cart', cookie)).text();
    // Three at $45.
    assert.match(cart, /135/, 'the subtotal must follow the new quantity');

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

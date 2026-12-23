/**
 * apps/api · tests/seed-cart.e2e.test.mjs
 * A seeded variant can still be added to a cart.
 *
 * **B82-034**: a clean seed wrote products and no `product_variants` rows.
 * Every theme posts a VARIANT id, so `POST /cart/add` answered 422 and the
 * one shopper flow a clean checkout exists to perform could not be driven.
 * The seed now writes one default variant per product. This suite is the
 * lock: if those rows disappear again, a named storefront fails here rather
 * than in a hand proof nobody re-runs.
 *
 * The product form falls back to `product.id` when no variant is on the
 * page, so a missing variant still yields an `id` a scraper can post. The
 * assertion is the POST, not the presence of a hidden field.
 *
 * Speaks `node:http` and sets `Host` itself. `fetch` drops `Host`
 * (**B82-026**), so a suite that reached the storefront that way would
 * ask `127.0.0.1`, receive "no such store", and report a working seed as
 * broken.
 *
 * SKIPPED, not failed, when `DF_STORE_ORIGIN` does not name a storefront
 * that answers. This suite WRITES a cart (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { before, describe, test } from 'node:test';

import { skipNote, storeOrigin } from './stack.mjs';

/**
 * No default (**B82-017**).
 *
 * A guessed origin would add a line to whichever storefront answered, which
 * during one afternoon was another developer's stack.
 */
const ORIGIN = storeOrigin();

let reachable = false;
let productPath = null;
let productTitle = null;
let formId = null;

/**
 * Connect to loopback and name the store in `Host`.
 *
 * `*.localhost` is the seeded hostname. Resolving it is the OS's job and
 * sending it as `Host` is this suite's: that is the header `fetch` will
 * not carry.
 */
function connectHost(hostname) {
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return '127.0.0.1';
  return hostname;
}

function request(path, { method = 'GET', body, cookie } = {}) {
  const target = new URL(path, ORIGIN);
  const payload = body == null ? null : Buffer.from(body);
  return new Promise((resolve, reject) => {
    const headers = { host: target.host };
    if (payload) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      headers['content-length'] = payload.length;
    }
    if (cookie) headers.cookie = cookie;

    const req = http.request(
      {
        hostname: connectHost(target.hostname),
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error(`timed out ${method} ${path}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

const cookieFrom = (headers) =>
  (headers['set-cookie'] ?? [])
    .map((entry) => String(entry).split(';')[0])
    .join('; ') || null;

before(async () => {
  if (ORIGIN === null) {
    console.log(skipNote('running storefront', 'DF_STORE_ORIGIN'));
    return;
  }
  try {
    const home = await request('/');
    reachable = home.status === 200;
    if (reachable) {
      productPath = await discoverProduct();
      if (productPath) {
        const page = await request(productPath);
        formId = /name="id"\s+value="([^"]+)"/.exec(page.text)?.[1] ?? null;
        // A theme may write the store's name after the product's.
        productTitle = /<title>([^<]*)<\/title>/.exec(page.text)?.[1]?.split(' – ')[0].trim() || null;
      }
    }
  } catch {
    reachable = false;
  }
  if (!reachable) console.log(`      (skipped — no storefront at ${ORIGIN})`);
});

/**
 * A product path this store actually publishes.
 *
 * `DF_STORE_PRODUCT` first for a developer pointing this at one deliberately;
 * otherwise the first `<loc>` in the product sitemap. Only the PATH is taken
 * from it — the sitemap writes canonical absolute URLs on the store's own
 * domain, which is not the origin this suite was told to drive.
 */
async function discoverProduct() {
  const named = String(process.env.DF_STORE_PRODUCT ?? '').trim();
  if (named !== '') return named.startsWith('/') ? named : `/products/${named}`;

  const response = await request('/sitemap_product_1.xml');
  if (response.status !== 200) return null;
  return /<loc>[^<]*(\/products\/[^<\s?]+)<\/loc>/.exec(response.text)?.[1] ?? null;
}

const ready = (t) => {
  if (!reachable) return t.skip(), false;
  return true;
};

describe('a seeded variant can be added to a cart', () => {
  test('the storefront publishes a product whose form carries an id', async (t) => {
    if (!ready(t)) return;

    assert.ok(productPath, `${ORIGIN} published no product a cart can be filled from`);
    assert.ok(formId, `${productPath} carries no add-to-cart id`);
    assert.ok(productTitle, `${productPath} carries no <title>`);
  });

  test('POST /cart/add with that id is accepted', async (t) => {
    if (!ready(t)) return;
    assert.ok(productPath && formId, 'the previous case should already have failed');

    /**
     * The seed defect this locks: with no variant row the form still posts
     * an id — the product's — and the handler answers 422, because
     * `addToRequest` reads a VARIANT before it writes a line.
     */
    const added = await request('/cart/add', {
      method: 'POST',
      body: `id=${encodeURIComponent(formId)}&quantity=1`,
    });
    assert.equal(
      added.status,
      303,
      `POST /cart/add with seeded id ${formId} must stay possible — got ${added.status}: ${added.text.slice(0, 200)}`,
    );
    assert.equal(added.headers.location, '/cart');

    const cookie = cookieFrom(added.headers);
    assert.ok(cookie, 'adding must issue a cart cookie');

    const cart = await request('/cart', { cookie });
    assert.equal(cart.status, 200);
    assert.ok(
      cart.text.includes(productTitle),
      `the cart must name what was added — expected "${productTitle}"`,
    );
  });
});

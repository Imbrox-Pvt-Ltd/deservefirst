/**
 * apps/api · tests/seed-collections.e2e.test.mjs
 * Seeded collections a shopper can open actually hold products.
 *
 * The seed wrote Staff picks with `product_ids: []` and wrote the Sale
 * collection's rules without a single `products_tags` row. Snowboards
 * filled, because product type was already on the product; the other two
 * named collections answered "Nothing in this collection yet" on a store
 * whose catalogue was otherwise complete. Same class as **B82-034**: the
 * admin looked seeded and the shopper-facing half of the same data was
 * missing.
 *
 * Speaks `node:http` and sets `Host` itself. `fetch` drops `Host`
 * (**B82-026**).
 *
 * SKIPPED, not failed, when `DF_STORE_ORIGIN` does not name a storefront
 * that answers. Pointing this at `127.0.0.1` would exercise "no such
 * store" and call it a pass (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { before, describe, test } from 'node:test';

import { skipNote, storeOrigin } from './stack.mjs';

/**
 * No default (**B82-017**).
 *
 * A guessed origin would read whichever storefront answered, which is how
 * a suite ends up proving another developer's database.
 */
const ORIGIN = storeOrigin();

let reachable = false;

function connectHost(hostname) {
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return '127.0.0.1';
  return hostname;
}

function request(path) {
  const target = new URL(path, ORIGIN);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: connectHost(target.hostname),
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers: { host: target.host },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error(`timed out GET ${path}`)));
    req.end();
  });
}

function productPaths(html) {
  return [...new Set([...html.matchAll(/href="(\/products\/[^"]+)"/g)].map((match) => match[1]))];
}

before(async () => {
  if (ORIGIN === null) {
    console.log(skipNote('running storefront', 'DF_STORE_ORIGIN'));
    return;
  }
  try {
    const home = await request('/');
    reachable = home.status === 200;
  } catch {
    reachable = false;
  }
  if (!reachable) console.log(`      (skipped — no storefront at ${ORIGIN})`);
});

const ready = (t) => {
  if (!reachable) return t.skip(), false;
  return true;
};

describe('seeded collections a shopper can open', () => {
  test('Staff picks lists the products the seed put in it', async (t) => {
    if (!ready(t)) return;

    const page = await request('/collections/staff-picks');
    assert.equal(page.status, 200, page.text.slice(0, 200));
    const paths = productPaths(page.text);
    assert.ok(
      paths.length > 0,
      'Staff picks is a manual collection — an empty grid means the seed wrote no members',
    );
    assert.equal(
      page.text.includes('Nothing in this collection yet.'),
      false,
      'Staff picks still renders the empty-collection sentence',
    );
  });

  test('Sale lists tagged products and hides the Clearance exclusion', async (t) => {
    if (!ready(t)) return;

    const page = await request('/collections/sale');
    assert.equal(page.status, 200, page.text.slice(0, 200));
    const paths = productPaths(page.text);
    assert.ok(
      paths.length > 0,
      'Sale matches tag Sale — an empty grid means the seed wrote no product tags',
    );
    assert.equal(
      paths.includes('/products/selling-plans-ski-wax'),
      false,
      'Sale excludes Clearance, and the seed tags ski wax both Sale and Clearance',
    );
    assert.equal(
      page.text.includes('Nothing in this collection yet.'),
      false,
      'Sale still renders the empty-collection sentence',
    );
  });
});

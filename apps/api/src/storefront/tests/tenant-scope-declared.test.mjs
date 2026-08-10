/**
 * Storefront · tests/tenant-scope-declared.test.mjs
 * Every table the storefront reads is scoped to one store — by declaration or
 * by naming the column, never by omission.
 *
 * **B31-002.** The Query Adapter injects a tenant predicate for tables listed
 * in `storeScopedTables` and, quite correctly, refuses to guess for the rest.
 * The failure mode is what that means for a table nobody listed: no predicate,
 * no error, no guard — `SELECT * FROM products WHERE handle = ?`, across every
 * store on the platform. Batch 30 declared the two tables it migrated; Batch 31
 * migrated the other twelve and did not extend the list, so storefront search
 * returned a neighbour's products and the sitemap published their URLs.
 *
 * There are two honest ways for a statement to be safe, and this file insists
 * on one of them:
 *
 *   1. the table is DECLARED store-scoped, and the adapter injects; or
 *   2. the read says `scope: 'none'` and the method names `store_id` itself —
 *      which is what the aliased statements do, because an injected predicate
 *      is unqualified and `store_id` is ambiguous once a query joins.
 *
 * What it exists to reject is the third way: a table that is neither, which
 * reads exactly like a table that is fine.
 *
 * Source-level on purpose. This is a claim about the FILE — about the next
 * method somebody adds — and no single compiled statement can carry it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../infrastructure/sql-storefront-data.ts', import.meta.url),
  'utf8',
);

/**
 * `stores` is the one genuine exception, and it is not a loophole: the table
 * DEFINES a store rather than being scoped by one, so the id it is looked up by
 * is the tenant predicate. Anything else added here needs the same argument.
 */
const DEFINES_A_TENANT = new Set(['stores']);

/** Every `.table('name', …)` call, with the options text that followed it. */
function tableCalls() {
  const calls = [];
  const pattern = /\.table(?:<[^>]*>)?\(\s*'([a-z_]+)'\s*(,\s*\{[^}]*\})?/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    calls.push({
      table: match[1],
      unscoped: /scope:\s*'none'/.test(match[2] ?? ''),
      at: source.slice(0, match.index).split('\n').length,
    });
  }
  return calls;
}

/** The names inside the constructor's `storeScopedTables: [ … ]`. */
function declared() {
  const list = /storeScopedTables:\s*\[([^\]]*)\]/.exec(source);
  assert.ok(list, 'the constructor declares a store-scoped table list');
  return new Set([...list[1].matchAll(/'([a-z_]+)'/g)].map((entry) => entry[1]));
}

test('every table read without `scope: none` is declared store-scoped', () => {
  /**
   * The regression itself. Not "most tables" and not "the ones we remembered" —
   * a single omission is a whole table readable across every store.
   */
  const missing = tableCalls()
    .filter((call) => !call.unscoped && !declared().has(call.table))
    .map((call) => `${call.table} (line ${call.at})`);

  assert.deepEqual(
    missing,
    [],
    `read with no tenant predicate and no declaration: ${missing.join(', ')}`,
  );
});

test('a table that opts out of scope names its own store_id', () => {
  /**
   * The mirror image, and the more tempting mistake: `scope: 'none'` silences
   * the adapter, so a statement that opts out and then forgets the column is
   * unscoped in a way that LOOKS deliberate. The aliased reads opt out for a
   * real reason — an injected `store_id` is unqualified, and unqualified is
   * ambiguous the moment a statement joins — so they must say `p.store_id`
   * themselves.
   *
   * Matched per ALIAS, not per method. Asking only whether the method mentions
   * `store_id` somewhere is too weak to be worth writing: `tagCounts` opens
   * `products` as `p` and joins `products_tags` as `t`, and a method-wide check
   * passes on `p.store_id` alone while `t` reads every store's tags. Falsified
   * both ways — see the note at the foot of this file.
   *
   * An alias counts as confined if it names `store_id` ITSELF, or if it is tied
   * by an id equality to an alias that does. Both directions of that are real
   * and both are in this file: `productsOfCollection` scopes `p` and reaches
   * its tags through `t.owner_id = p.id`, while `tagsOfBlog` drives from the
   * tag rows and scopes the POSTS it joins, `a.id = t.owner_id`. Neither is a
   * leak — ids are unique platform-wide, so an id equality to a confined row
   * cannot arrive at another store's — and a check that demanded `store_id` on
   * every alias would reject the second and teach the next reader to silence
   * it. One hop is what the file uses; one hop is what is modelled.
   */
  for (const method of splitAtMethodBoundaries(source)) {
    const optOuts = [...method.matchAll(/\.table(?:<[^>]*>)?\(\s*'([a-z_]+)'\s*(,\s*\{[^}]*\})?/g)]
      .filter(([, table, options = '']) => /scope:\s*'none'/.test(options) && !DEFINES_A_TENANT.has(table));
    if (optOuts.length === 0) continue;

    for (const [, table, options = ''] of optOuts) {
      const alias = /alias:\s*'([a-z_]+)'/.exec(options)?.[1];
      if (!alias) {
        assert.ok(
          method.includes('store_id'),
          `"${table}" opts out of tenant scope and never names store_id:\n${method.slice(0, 240)}`,
        );
        continue;
      }

      assert.ok(
        confinedAliases(method).has(alias),
        `"${table}" opts out of tenant scope as "${alias}", and "${alias}" neither names ` +
          `${alias}.store_id nor joins by id to an alias that does:\n${method.slice(0, 300)}`,
      );
    }
  }
});

/**
 * The aliases a method has confined to one store: those naming `store_id`, plus
 * everything reachable from them through an id equality.
 */
function confinedAliases(method) {
  const confined = new Set(
    [...method.matchAll(/\b([a-z_]+)\.store_id\b/g)].map((match) => match[1]),
  );

  // `compare(col('a.id'), '=', col('t.owner_id'))` — one side must be an id, so
  // that a value equality (two prices, two handles) can never anchor anything.
  const ties = [
    ...method.matchAll(
      /col\('([a-z_]+)\.([a-z_]+)'\),\s*'=',\s*col\('([a-z_]+)\.([a-z_]+)'\)/g,
    ),
  ].filter(([, , left, , right]) => /(^|_)id$/.test(left) && /(^|_)id$/.test(right));

  // Reachability, not one step: a three-table chain is still one store's rows.
  for (let changed = true; changed; ) {
    changed = false;
    for (const [, left, , right] of ties) {
      if (confined.has(left) !== confined.has(right)) {
        confined.add(left);
        confined.add(right);
        changed = true;
      }
    }
  }

  return confined;
}

test('the declared list holds no table this file never reads', () => {
  /**
   * Not a safety property — a decay one. A name left behind after its reads
   * move away reads as coverage that is not there, and the next person adding
   * a table trusts the list.
   */
  const read = new Set(tableCalls().map((call) => call.table));
  const stale = [...declared()].filter((name) => !read.has(name));

  assert.deepEqual(stale, [], `declared store-scoped but never read: ${stale.join(', ')}`);
});

/**
 * Method boundaries, not a window around each match.
 *
 * B30-004 was exactly this: a window ran past the end of its own method, picked
 * up the NEXT method's predicate, and passed a deliberately broken read.
 */
function splitAtMethodBoundaries(text) {
  const methods = [];
  let current = null;

  for (const line of text.split('\n')) {
    if (/^  (?:async |private |private async )?[a-zA-Z][A-Za-z0-9]*[(<]/.test(line)) {
      if (current) methods.push(current.join('\n'));
      current = [line];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) methods.push(current.join('\n'));
  return methods;
}

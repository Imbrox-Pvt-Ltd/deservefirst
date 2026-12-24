/**
 * Storefront · infrastructure/one-redirect-spelling.ts
 * Brings redirects saved by an older version to the one spelling they are found by.
 *
 * A path used to be stored as it was typed or pasted, so `/été`, `/%c3%a9t%c3%a9`
 * and a mix of the two were three rules, and a lookup by index asks for the
 * common spellings only. Run once by migration 0037, over every store; running
 * it again changes nothing.
 *
 * Where two rules become one, the rule that answered a visitor before stays:
 * the one written the way a browser sends the address, since nothing was decoded
 * then, or else the first. The others are deleted softly, and can be read back.
 *
 * Scope: platform. No request runs this, and each store is asked by name.
 * Layer: infrastructure.
 */

import type { Query } from '../../core/query';
import {
  MAX_REDIRECT_PATH,
  asSent,
  assertRedirectValid,
  isReservedPath,
  normaliseRedirectPath,
  normaliseRedirectTarget,
} from '../domain/redirects';

interface Rule extends Record<string, unknown> {
  readonly id: string;
  readonly path: string;
  readonly target: string;
}

const AT_ONCE = 1000;

const answers = (rule: Rule, from: string): boolean => {
  try {
    assertRedirectValid({ from, to: normaliseRedirectTarget(rule.target) });
    return true;
  } catch {
    return false;
  }
};

/** The rule a visitor got before, among those for one address. In order of id. */
function answeredBefore(rules: readonly Rule[], from: string): Rule {
  const usable = rules.filter((rule) => answers(rule, from));
  const sent = asSent(from).toLowerCase();
  return usable.find((rule) => rule.path.toLowerCase() === sent) ?? usable[0] ?? rules[0]!;
}

export async function writeOneRedirectSpelling(
  query: Query,
): Promise<{ readonly rewritten: number; readonly retired: number }> {
  const table = () => query.table<Rule>('url_redirects', { scope: 'none' });
  const stores = await query
    .table<{ store_id: string }>('url_redirects', { scope: 'none' })
    .distinct()
    .select('store_id')
    .whereNull('deleted_at')
    .get();

  let rewritten = 0;
  let retired = 0;
  for (const { store_id: storeId } of stores) {
    const live = () => table().select('id', 'path', 'target').where('store_id', storeId).whereNull('deleted_at');

    const byAddress = new Map<string, Rule[]>();
    for (let after = ''; ; ) {
      const rules = await live().where('id', '>', after).orderBy('id', 'ASC').limit(AT_ONCE).get();
      for (const rule of rules) {
        const from = normaliseRedirectPath(rule.path);
        // Longer than the column once written out: left as it is. So is one for
        // an address the platform keeps, such as /cart: written out it would
        // begin to answer, and nobody could make that rule today. It stays in
        // the list, where the merchant can delete it.
        if (from === rule.path || from.length > MAX_REDIRECT_PATH || isReservedPath(from)) continue;
        byAddress.set(from, [...(byAddress.get(from) ?? []), rule]);
      }
      if (rules.length < AT_ONCE) break;
      after = rules[rules.length - 1]!.id;
    }

    const addresses = [...byAddress.keys()];
    for (let at = 0; at < addresses.length; at += AT_ONCE) {
      const part = addresses.slice(at, at + AT_ONCE);
      // Compared again: to some databases `/été` and `/ete` are equal.
      for (const rule of await live().whereIn('path', part).get()) {
        if (normaliseRedirectPath(rule.path) === rule.path) byAddress.get(rule.path)?.push(rule);
      }
    }

    for (const [from, rules] of byAddress) {
      rules.sort((a, b) => (a.id < b.id ? -1 : 1));
      const kept = answeredBefore(rules, from);
      const others = rules.filter((rule) => rule !== kept).map(({ id }) => id);
      if (others.length > 0) {
        retired += await table().where('store_id', storeId).whereIn('id', others).update({ deleted_at: new Date() });
      }
      if (kept.path !== from) {
        rewritten += await table().where('store_id', storeId).where('id', kept.id).update({ path: from });
      }
    }
  }
  return { rewritten, retired };
}

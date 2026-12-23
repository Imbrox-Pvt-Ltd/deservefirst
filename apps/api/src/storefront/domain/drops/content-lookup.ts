/**
 * Storefront · domain/drops/content-lookup.ts
 * `blogs['news']`, `pages['about']` and `articles['news/first-post']`.
 *
 * What lets a section on the home page list posts: the page's own route names
 * no blog, so the theme names one. Each answers with a PROMISE, which the
 * engine awaits when it reads the property; `lookupDrop` builds its drop
 * synchronously and so cannot be handed a query.
 *
 * Bounded by the same per-render budget as every other lookup, so a loop over
 * handles cannot turn one page into a hundred queries.
 * Layer: domain.
 */

import { handleize } from '../handles';
import { answersByName } from '../paged-lists';
import type { DropContext, DropFactory } from './define';
import type { LookupBudget } from './lookup';

export interface ContentLookup<Row> {
  /** Loads one PUBLISHED record. The key is already normalised. */
  readonly load: (key: string) => Promise<Row | null>;
  readonly factory: DropFactory<Row>;
  readonly budget: LookupBudget;
  /** Names the kind in the budget, so blog `news` and page `news` both count. */
  readonly kind: string;
}

/** Each segment is a handle; the slash between a blog and its post survives. */
function normaliseKey(key: string): string {
  return key.split('/').map(handleize).filter(Boolean).join('/');
}

/** Names the engine and the language probe for, which are never handles. */
const NOT_HANDLES: ReadonlySet<string> = new Set([
  'then', 'catch', 'finally', 'next', 'toLiquid', 'valueOf', 'toString', 'toJSON',
  'constructor', 'prototype', '__proto__', 'size', 'first', 'last',
]);

export function contentLookup<Row>(
  options: ContentLookup<Row>,
  context: DropContext,
): Readonly<Record<string, unknown>> {
  const found = new Map<string, Promise<unknown>>();

  const resolve = (key: string | symbol): Promise<unknown> | undefined => {
    if (typeof key !== 'string' || NOT_HANDLES.has(key)) return undefined;
    const handle = normaliseKey(key);
    if (handle === '') return undefined;

    const known = found.get(handle);
    if (known) return known;
    const loading = options.budget.spend(`${options.kind}:${handle}`)
      ? options.load(handle).then((row) => (row ? options.factory(row, context) : null))
      : Promise.resolve(null);
    found.set(handle, loading);
    return loading;
  };

  return answersByName(new Proxy({} as Record<string, unknown>, {
    get: (_target, key) => resolve(key),
    has: (_target, key) => resolve(key) !== undefined,
    ownKeys: () => [],
    getOwnPropertyDescriptor(_target, key) {
      const value = resolve(key);
      return value === undefined
        ? undefined
        : { configurable: true, enumerable: false, writable: false, value };
    },
    set: () => false,
  }));
}

/**
 * Storefront · engine/tags/layout.ts
 * `{% layout none %}` and `{% layout 'full-width' %}`.
 *
 * The page is wrapped after its template is drawn, so the tag only leaves word
 * of what was asked. The engine's own tag of this name reads the layout file
 * itself, and the page was then put in the usual layout all the same.
 * Layer: engine.
 */

import type { ThemeEngine } from '../types';
import { asLiteral, type TagDefinition } from './types';

/** By render: its set of escaped texts is made with it and goes with it. */
const asked = new WeakMap<object, string>();

/** The layout the drawn template named, `none`, or undefined for no word of it. */
export function layoutAskedOf(engine: Pick<ThemeEngine, 'escaped'>): string | undefined {
  return asked.get(engine.escaped);
}

export const layoutTag: TagDefinition = {
  name: 'layout',
  kind: 'inline',
  render: (args, context) => {
    const render = context.render.escaped;
    // A template's to say. A section is one part of a page.
    if (!render || context.get('section')) return '';
    const name = args.trim();
    const named = name === 'none' ? name : (asLiteral(name) ?? context.get(name));
    if (typeof named === 'string' && named.trim() !== '') asked.set(render, named);
    return '';
  },
};

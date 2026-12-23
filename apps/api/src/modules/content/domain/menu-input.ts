/**
 * Content · domain/menu-input.ts
 * Menu items as a caller sent them, read into the shape the rules expect.
 *
 * The rules in `menu.ts` say whether a menu makes sense and take for granted
 * that an item is an item. This is where that becomes true, so a missing field
 * is a refusal naming it and not a failure somewhere inside.
 * Layer: domain (pure).
 */

import { ContentInvariantError } from './content';
import { MAX_MENU_DEPTH, type MenuItem, type MenuItemTarget } from './menu';

const TARGETS: readonly string[] = [
  'home', 'collection', 'product', 'page', 'blog', 'article', 'policy', 'content_type', 'entry', 'search', 'http',
] satisfies readonly MenuItemTarget[];

function refuse(field: string, what: string): never {
  throw new ContentInvariantError(field, what, 'menu.error.itemInvalid', { field });
}

/** `at` is the path so far, so the refusal says which item: `items[0].children[1]`. */
export function readMenuItems(value: readonly unknown[], at = 'items', depth = 1): readonly MenuItem[] {
  return value.map((entry, index) => {
    const path = `${at}[${index}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return refuse(path, 'must be a menu item');
    }
    const { id, title, target, url, subjectId, children } = entry as Record<string, unknown>;

    if (typeof id !== 'string' || id.trim() === '') return refuse(`${path}.id`, 'is required');
    if (typeof title !== 'string') return refuse(`${path}.title`, 'is required');
    if (typeof target !== 'string' || !TARGETS.includes(target)) {
      return refuse(`${path}.target`, `must be one of ${TARGETS.join(', ')}`);
    }
    // Worked out by the platform for its own records, so it may be left out.
    if (url !== undefined && typeof url !== 'string') return refuse(`${path}.url`, 'must be text');
    if (subjectId !== undefined && subjectId !== null && typeof subjectId !== 'string') {
      return refuse(`${path}.subjectId`, 'must be text');
    }
    if (children !== undefined && !Array.isArray(children)) return refuse(`${path}.children`, 'must be a list');

    return {
      ...(entry as object),
      id,
      title,
      target: target as MenuItemTarget,
      url: url ?? '',
      subjectId: subjectId ?? null,
      // One level past the limit is enough for the rule that names it. Reading
      // on would let the sender choose how deep this function calls itself.
      children: depth > MAX_MENU_DEPTH ? [] : readMenuItems(children ?? [], `${path}.children`, depth + 1),
    };
  });
}

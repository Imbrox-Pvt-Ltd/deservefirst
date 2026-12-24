/**
 * UI · tests/admin-frame-rail.test.mjs
 * What the store rail is allowed to offer (**B82-006**).
 *
 * The rail is where a dead control hides best: every row looks equally real
 * until it is pressed, and a row pointing at a route that happens to resolve
 * does not even 404 to give itself away. The existing destination rules
 * (`partner-nav-destinations`, `developer-nav-destinations`) check nav DATA
 * against the route tree and so could never see this one — it was JSX the frame
 * wrote itself, with the destination spelled in the markup.
 *
 * These pin both halves of the fix: the row is gone and cannot come back
 * silently, and a heading with nothing under it is not drawn either.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { railSections } from '../dist/components/rail-sections.js';
import { composeNavigation, coreNavigation } from '../dist/navigation.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * One file's CODE, with its comments removed.
 *
 * The same trap Batch 74 recorded for `navigation-labels`, hit again on the
 * first run of this file: the rule below went red on the comment that EXPLAINS
 * the removed row, because that comment has to name the row to be worth
 * reading. A rule that fires on its own documentation gets satisfied by
 * deleting the documentation, which is the one outcome worth avoiding here.
 *
 * Only comments go. Strings stay, because strings are the subject: a
 * destination cannot be hidden by commenting it out — commented out, it no
 * longer navigates.
 */
function code(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const FRAME = code(readFileSync(join(ROOT, 'src/components/AdminFrame.tsx'), 'utf8'));

const HANDLE = 'acme-us';

/** A seat that can open the whole reference rail, so nothing is missing by grant. */
const GRANTS = new Set([
  'store.read', 'catalog.read', 'catalog.write', 'orders.read',
  'customers.read', 'inventory.read', 'content.read',
]);

test('the rail does not draw a heading with nothing under it', () => {
  /**
   * `coreNavigation` declares Apps with an empty `items` list and no module in
   * this install contributes into it, so the real composed rail carries a
   * section that leads nowhere. That is not a hypothetical shape invented for
   * a test — it is the section the "Add" row was pinned under.
   */
  const composed = composeNavigation(HANDLE, [], GRANTS);
  const apps = composed.find((section) => section.id === 'apps');

  assert.ok(apps, 'the reference IA still declares an Apps section');
  assert.equal(apps.items.length, 0, 'nothing in this install fills it');

  const drawn = railSections(composed).map((section) => section.id);
  assert.ok(!drawn.includes('apps'), 'an empty section is not drawn');
  // ...and the rule is about emptiness, not about Apps: everything that leads
  // somewhere survives, so this cannot pass by hiding the rail.
  assert.ok(drawn.includes('primary'), 'the primary section is still drawn');
  assert.ok(drawn.includes('sales-channels'), 'sales channels is still drawn');
  assert.equal(drawn.length, composed.length - 1);
});

test('a section the modules fill is drawn again, with no change to the frame', () => {
  /**
   * The heading comes back by itself. This is why the decision is taken at
   * render time rather than by deleting the section from `coreNavigation`:
   * deleting it would mean a module installing an apps surface has to edit
   * core to reveal its own section (R13).
   */
  const composed = composeNavigation(
    HANDLE,
    [
      {
        section: 'apps',
        position: 10,
        item: {
          id: 'installed-apps',
          label: 'Installed apps',
          path: `/store/${HANDLE}/settings/apps`,
          permission: 'store.read',
        },
      },
    ],
    GRANTS,
  );

  assert.ok(
    railSections(composed).some((section) => section.id === 'apps'),
    'a filled Apps section is drawn',
  );
});

test('the frame invents no destination of its own but the one it is handed', () => {
  /**
   * The removed row read `onClick={() => onNavigate('/')}` — the same literal
   * the store menu's "All stores" item uses one screen up, which is why it
   * looked like every other working control. That one is legitimate: `/` is
   * the store picker. So this does not ban the literal; it bans it in the
   * rail, where a row that leaves the store entirely is never what the row
   * says it does.
   */
  const [start, end] = [FRAME.indexOf('id="df-rail"'), FRAME.indexOf('<main className="df-main"')];
  assert.ok(start > 0 && end > start + 500, 'found the rail markup to read');
  const rail = FRAME.slice(start, end);

  const invented = [...rail.matchAll(/onNavigate\(\s*(['"`])([^'"`]*)\1\s*\)/g)].map((m) => m[2]);
  assert.deepEqual(invented, [], 'the rail spells a destination in its own markup');

  // And the key that labelled it is unused here, so the row cannot return by
  // having its sentence translated back into place.
  assert.ok(!FRAME.includes('nav.store.addApp'), 'the Add app row is back');

  /**
   * The frame still ASKS. Without this the two tests above pass a frame that
   * imports `railSections` and never calls it — a decision proved correct and
   * then not taken, which is this repo's own hard-won lesson about green tests
   * over a product that does not do the thing.
   */
  assert.ok(
    /railSections\(sections\)\s*\.map\(/.test(rail),
    'the rail maps the raw sections again, so an empty heading can come back',
  );
});

test('a row placed below nought stands above the parent’s own rows, in its order', () => {
  const row = (id, position) => ({ section: 'primary', parentId: 'content', position, item: { id, label: id, path: `/store/${HANDLE}/content/metaobjects/${id}`, permission: 'content.read' } });
  const composed = composeNavigation(HANDLE, [row('b', -9), row('last', 90), row('a', -10)], GRANTS);
  const ids = composed[0].items.find(({ id }) => id === 'content').children.map(({ id }) => id);
  assert.deepEqual([ids.slice(0, 3), ids.at(-1)], [['a', 'b', 'metaobjects'], 'last']);
});

/**
 * Platform CLI · tests/upgrade-guide.test.mjs
 * The publishing-only list in the upgrade guide leaves what a new install has.
 *
 * Read from the guide itself: a module added later, or one missed, fails here
 * rather than staying on for everybody who followed the page.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { ROOT } from '../../../apps/api/tests/stack.mjs';
import { manifestsOf } from '../src/manifests.mjs';

const guide = readFileSync(join(ROOT, 'docs/parity/fleet/cms-release/UPGRADE.md'), 'utf8');
const loop = /for m in ([\s\S]*?); do\s+P module:disable \$m/.exec(guide)?.[1].replaceAll('\\\n', ' ').trim().split(/\s+/);
const manifests = manifestsOf(ROOT);

test('it turns off every module a new install starts without, and no other', () => {
  const startsOff = manifests.filter((manifest) => manifest.initialRelease !== 'public').map((manifest) => manifest.id);
  assert.deepEqual([...loop].sort(), startsOff.sort());
});

test('nothing is turned off while something after it still needs it', () => {
  for (const [index, id] of loop.entries()) {
    const waiting = loop.slice(index + 1).filter((other) =>
      manifests
        .find((manifest) => manifest.id === other)
        .dependsOn.some((needed) => needed.type === 'required' && needed.module === id),
    );
    assert.deepEqual(waiting, [], `${id} is needed by ${waiting}`);
  }
});

test('it names every address the doctor asks for', () => {
  for (const name of ['DF_STOREFRONT_HOST', 'DF_PUBLIC_SITE_URL', 'DF_SUPPORT_EMAIL', 'DF_DOMAIN_CNAME', 'DF_DOMAIN_IPV4']) {
    assert.ok(guide.includes(`\`${name}`), name);
  }
});

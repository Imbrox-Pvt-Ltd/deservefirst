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
import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { OWNER_CONFIRMS, PERSON_CONFIRMS } from '../src/confirm-address.mjs';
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

test('confirming an address is told in the words of the screens', () => {
  const guideWords = guide.slice(guide.indexOf('**"Never confirmed".**'), guide.indexOf("- **Stores in somebody else's organization.**")).replace(/\s+/g, ' ');
  const quoted = (text, marks) => [...text.matchAll(marks)].map((found) => found[1]).sort();
  const said = (...keys) => keys.map((key) => en[key]).sort();
  assert.deepEqual(quoted(guideWords, /"([^"]+)"/g), [...said(
    'banner.email.confirm', 'banner.email.resend', 'auth.forgotPassword', 'auth.choice.question', 'auth.choice.keep',
    'auth.choice.fresh', 'access.review.allow',
  ), 'Never confirmed'].sort());
  const first = ['banner.email.confirm', 'banner.email.resend', 'auth.choice.keep'];
  assert.deepEqual(quoted(OWNER_CONFIRMS, /“([^”]+)”/g), said(...first));
  assert.deepEqual(quoted(PERSON_CONFIRMS, /“([^”]+)”/g), said(...first, 'auth.choice.fresh'));
  // Both commands that refuse such an account say it from there.
  for (const [command, words] of [['grant-owners', 'OWNER_CONFIRMS'], ['create-operator', 'PERSON_CONFIRMS']]) {
    const source = readFileSync(join(ROOT, `tools/platform-cli/src/${command}.mjs`), 'utf8');
    assert.ok(source.includes(`never confirmed. \${${words}}`), command);
  }

  // And the screens still say them by these keys.
  for (const [file, ...keys] of [
    ['account/VerifyEmailNotice.tsx', 'banner.email.confirm', 'banner.email.resend'], ['auth/PasswordStep.tsx', 'auth.forgotPassword'],
    ['auth/AddressChoice.tsx', 'auth.choice.question'], ['account/AccessReview.tsx', 'access.review.allow'],
  ]) {
    const screen = readFileSync(join(ROOT, 'apps/web/components', file), 'utf8');
    for (const key of keys) assert.ok(screen.includes(`'${key}'`), `${file} ${key}`);
  }
  const choice = readFileSync(join(ROOT, 'apps/web/components/auth/AddressChoice.tsx'), 'utf8');
  assert.match(choice, /CHOICES = \['keep', 'fresh'\][\s\S]*t\(`auth\.choice\.\$\{choice\}`\)/);
});

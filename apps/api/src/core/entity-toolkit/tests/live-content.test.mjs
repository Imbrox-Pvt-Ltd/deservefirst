/**
 * Core · entity-toolkit/tests/live-content.test.mjs
 * The one rule for who may change what readers see.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertMayChangeLive,
  BY_PLATFORM,
  LiveContentError,
  publishRight,
} from '../../../../dist/core/entity-toolkit/live-content.js';

const WRITER = publishRight({ permissions: ['content.read', 'content.manage'] });
const PUBLISHER = publishRight({ permissions: ['content.manage', 'content.publish'] });

test('a writer changes drafts, and nothing readers have or will get by itself', () => {
  assertMayChangeLive(WRITER, 'draft');
  for (const reach of ['live', 'scheduled', 'always']) {
    assert.throws(
      () => assertMayChangeLive(WRITER, reach),
      (error) =>
        error instanceof LiveContentError &&
        error.status === 403 &&
        error.code === 'forbidden' &&
        error.reason === `content.live.${reach}` &&
        /only somebody who may publish/.test(error.message),
      reach,
    );
  }
});

test('whoever may publish, and the platform itself, change all of it', () => {
  for (const actor of [PUBLISHER, BY_PLATFORM]) {
    for (const reach of ['draft', 'live', 'scheduled', 'always']) assertMayChangeLive(actor, reach);
  }
});

test('a right nobody stated is refused, and no request can claim to be the platform', () => {
  const fromRequest = JSON.parse('{"canPublish":"platform"}');
  for (const right of [undefined, null, {}, { canPublish: undefined }, { canPublish: 'true' }, { canPublish: 1 }, fromRequest]) {
    assert.throws(() => assertMayChangeLive(right, 'live'), LiveContentError, JSON.stringify(right));
    assertMayChangeLive(right, 'draft');
  }
  assert.equal(JSON.stringify(BY_PLATFORM), '{}', 'nor does it survive being stored with a job');
  assert.throws(() => assertMayChangeLive(JSON.parse(JSON.stringify(BY_PLATFORM)), 'live'), LiveContentError);
});

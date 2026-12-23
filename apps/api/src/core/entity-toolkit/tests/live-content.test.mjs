/**
 * Core · entity-toolkit/tests/live-content.test.mjs
 * The one rule for who may change what readers see.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertMayChangeLive,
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
  for (const actor of [PUBLISHER, {}]) {
    for (const reach of ['draft', 'live', 'scheduled', 'always']) assertMayChangeLive(actor, reach);
  }
});

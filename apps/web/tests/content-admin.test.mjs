/**
 * Web · tests/content-admin.test.mjs
 * Saving a post never moves its date, and Visible means what it says.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  handleFrom, isBlank, pageVisibility, plainText, postVisibility, postVisibilityPatch,
} from '../lib/content-admin.ts';

const ZONE = 'Asia/Kolkata';
const NOW = Date.parse('2027-01-01T00:00:00.000Z');
const scheduled = { status: 'published', publishedAt: '2027-01-15T03:30:42.000Z' };

test('a scheduled post is Hidden with its store time beside it', () => {
  assert.deepEqual(postVisibility(scheduled, ZONE, NOW), { state: 'hidden', at: '2027-01-15T09:00' });
  assert.deepEqual(
    pageVisibility({ status: 'draft', scheduledAt: scheduled.publishedAt }, ZONE),
    { state: 'hidden', at: '2027-01-15T09:00' },
  );
});

test('saving anything else sends no date, so the seconds it was stored with survive', () => {
  const value = postVisibility(scheduled, ZONE, NOW);
  assert.deepEqual(postVisibilityPatch(value, { ...value }, ZONE), {});
});

test('hide a scheduled post, then schedule the same time again: the same moment', () => {
  const value = postVisibility(scheduled, ZONE, NOW);
  const hidden = { state: 'hidden', at: '' };
  assert.deepEqual(postVisibilityPatch(value, hidden, ZONE), { status: 'draft' });
  assert.deepEqual(postVisibilityPatch(hidden, value, ZONE), {
    status: 'published',
    publishedAt: '2027-01-15T03:30:00.000Z',
  });
});

test('Visible over a schedule asks for now, and over a plain draft keeps the date it had', () => {
  const visible = { state: 'visible', at: '' };
  assert.deepEqual(postVisibilityPatch(postVisibility(scheduled, ZONE, NOW), visible, ZONE), {
    status: 'published',
    publishedAt: null,
  });
  assert.deepEqual(postVisibilityPatch({ state: 'hidden', at: '' }, visible, ZONE), { status: 'published' });
});

test('a preview reads as words, and an image alone is content', () => {
  assert.equal(plainText('<p>Fish &amp; chips</p><p>&lt;b&gt;</p>'), 'Fish & chips <b>');
  assert.equal(isBlank('<p><br></p>'), true);
  assert.equal(isBlank('<p><img src="/a.png" alt=""></p>'), false);
  assert.equal(handleFrom('Été à Paris!'), 'ete-a-paris');
});

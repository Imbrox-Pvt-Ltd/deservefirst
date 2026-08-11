/**
 * Content · tests/page-seo.test.mjs
 * The search listing: what is refused, and what a merchant is shown.
 *
 * The limits are advisory — a search engine truncates a long title rather than
 * rejecting it — so length produces a WARNING and not a refusal. What is
 * refused is what would store nonsense: a canonical URL that is not a URL.
 * Getting that distinction backwards is how a platform ends up blocking a
 * merchant from a title they chose on purpose.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * `assertSeoValid` moved to core in Batch 42 (**B42-001**): products needed the
 * same rule, and a module may not reach into another module's application.
 * The test follows the function rather than a re-export being left behind to
 * keep this line working — a second name for one thing is how two copies start.
 */
import { assertSeoValid } from '../../../../dist/core/entity-toolkit/index.js';
import {
  EMPTY_SEO,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  buildSeoPreview,
  redirectForHandleChange,
  redirectForRenameEvent,
} from '../../../../dist/core/entity-toolkit/index.js';

const seo = (over = {}) => ({ ...EMPTY_SEO, ...over });

test('an ordinary listing is accepted', () => {
  assert.doesNotThrow(() =>
    assertSeoValid(seo({ title: 'Wholesale terms', description: 'How we work with buyers.' })),
  );
});

test('a long title is a warning, not a refusal', () => {
  /**
   * The merchant may well mean it. The platform's job is to say what a search
   * engine will do with it, not to stop them.
   */
  const long = 'x'.repeat(SEO_TITLE_MAX + 20);
  assert.doesNotThrow(() => assertSeoValid(seo({ title: long })));

  const preview = buildSeoPreview({
    seo: seo({ title: long }),
    fallbackTitle: 'Page',
    fallbackDescription: 'Body',
    storefrontUrl: '/pages/x',
  });
  assert.ok(preview.warnings.some((w) => w.includes(`truncated near ${SEO_TITLE_MAX}`)));
});

test('text long enough to be a paste accident is refused', () => {
  assert.throws(() => assertSeoValid(seo({ title: 'x'.repeat(SEO_TITLE_MAX * 10 + 1) })), /too long/);
  assert.throws(
    () => assertSeoValid(seo({ description: 'y'.repeat(SEO_DESCRIPTION_MAX * 10 + 1) })),
    /too long/,
  );
});

test('a canonical URL must be a real http address', () => {
  assert.doesNotThrow(() => assertSeoValid(seo({ canonicalUrl: 'https://example.test/pages/a' })));
  assert.throws(() => assertSeoValid(seo({ canonicalUrl: 'not a url' })), /full http or https/);
  // A scheme that is not the web is the case a naive URL parse lets through.
  assert.throws(() => assertSeoValid(seo({ canonicalUrl: 'javascript:alert(1)' })), /full http or https/);
});

test('an empty listing falls back to the page, and says the description came from the body', () => {
  const preview = buildSeoPreview({
    seo: EMPTY_SEO,
    fallbackTitle: 'Wholesale terms',
    fallbackDescription: '<p>How we work with <b>buyers</b>.</p>',
    storefrontUrl: '/pages/wholesale',
  });
  assert.equal(preview.title, 'Wholesale terms');
  assert.equal(preview.description, 'How we work with buyers.', 'markup is stripped for the snippet');
  assert.ok(!preview.warnings.some((w) => w.includes('Title is empty')));
});

test('noindex is said out loud on the preview', () => {
  // The one setting whose effect a merchant cannot see anywhere else.
  const preview = buildSeoPreview({
    seo: seo({ title: 'Hidden', description: 'x', noIndex: true }),
    fallbackTitle: 'Page',
    fallbackDescription: 'Body',
    storefrontUrl: '/pages/x',
  });
  assert.ok(preview.warnings.some((w) => w.includes('noindex')));
});

test('a handle change produces the redirect the storefront reads', () => {
  /**
   * The storefront has read `url_redirects` since it was built and nothing
   * wrote it, so renaming a page silently broke every link to it. This is the
   * rule that fills the table.
   */
  const redirect = redirectForHandleChange('store-1', 'pages', 'about', 'about-us', new Date(0));
  assert.equal(redirect?.fromPath, '/pages/about');
  assert.equal(redirect?.toPath, '/pages/about-us');
  assert.equal(redirect?.statusCode, 301);
});

test('renaming to the same handle records nothing', () => {
  // Saving a page without touching its handle must not fill the table with
  // rules that point at themselves.
  assert.equal(redirectForHandleChange('store-1', 'pages', 'about', 'about', new Date(0)), null);
});

/**
 * A rename arriving as an EVENT.
 *
 * Products announce a rename rather than writing the redirect themselves, and
 * for a long time nothing was listening: renaming a page was safe while
 * renaming a product — the most-linked thing in a store — silently broke every
 * link to it. These are the decisions the subscriber makes on a payload that is
 * untyped by the time it reaches it.
 */
test('a rename event becomes the redirect the storefront reads', () => {
  const redirect = redirectForRenameEvent({
    storeId: 'store-1',
    payload: { handle: 'paper-notebook-a5', previousHandle: 'paper-notebook' },
    urlSegment: 'products',
    now: new Date(0),
  });
  assert.equal(redirect?.fromPath, '/products/paper-notebook');
  assert.equal(redirect?.toPath, '/products/paper-notebook-a5');
});

test('an update that is not a rename writes nothing', () => {
  // Most product updates are a price or a description. Recording a rule for
  // each would fill the table with redirects from a path to itself.
  assert.equal(
    redirectForRenameEvent({
      storeId: 'store-1',
      payload: { handle: 'linen-shirt', previousHandle: 'linen-shirt' },
      urlSegment: 'products',
      now: new Date(0),
    }),
    null,
  );
});

test('a payload with nothing useful in it is ignored rather than half-written', () => {
  for (const payload of [null, {}, { handle: 'a' }, { previousHandle: 'b' }, 'nonsense']) {
    assert.equal(
      redirectForRenameEvent({ storeId: 'store-1', payload, urlSegment: 'products', now: new Date(0) }),
      null,
      `payload ${JSON.stringify(payload)} should record nothing`,
    );
  }
});

test('a platform-scoped event has no store, so it records nothing', () => {
  // Writing this without a store would put a redirect in whichever tenant the
  // executor happened to be pointed at.
  assert.equal(
    redirectForRenameEvent({
      storeId: null,
      payload: { handle: 'b', previousHandle: 'a' },
      urlSegment: 'products',
      now: new Date(0),
    }),
    null,
  );
});

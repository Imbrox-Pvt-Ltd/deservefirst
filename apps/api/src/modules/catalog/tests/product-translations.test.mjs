/**
 * Catalog · tests/product-translations.test.mjs
 * A product in the store's other languages (**B51-004**).
 *
 * The panel this backs was the last invented one on the product screen, and the
 * only one with nothing behind it: two hardcoded locales belonging to no store,
 * a source line reading the literal "Source description", a "Needs review"
 * badge nothing set, and `onChange: () => {}`. `products_translations` has been
 * provisioned since the entity declared translatable fields and held zero rows.
 *
 * So what is tested here is mostly the things a panel can fake: that the
 * languages are the STORE'S, that the source text is the PRODUCT'S, that a
 * language the store does not publish in is refused rather than stored where
 * nothing will read it, and that "needs review" is set by the product's own
 * write path rather than by a literal `true`.
 *
 * The SQL those last two produce is tested a layer down, in
 * `translation-writes.test.mjs` — B51-002's lesson, which is that a test on the
 * caller proves nothing about the callee.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PRODUCT_TRANSLATABLE_FIELDS,
  ProductService,
} from '../../../../dist/modules/catalog/application/index.js';
import { catalogManifest } from '../../../../dist/modules/catalog/catalog.manifest.js';

const PRODUCT = {
  id: 'prd_1',
  handle: 'linen-shirt',
  title: 'Linen Shirt',
  description: 'Soft and breathable.',
  status: 'active',
  vendor: null,
  productType: null,
  price: { amountMinor: 1000n, currency: 'USD' },
  compareAtPrice: null,
  costPerItem: null,
  variants: [],
  optionNames: [],
  publishedChannels: [],
  version: 1,
};

/** A translation port that keeps rows the way the table does: per field, per locale. */
function translationPort(initial = {}) {
  const rows = { ...initial };
  const outdated = [];
  return {
    rows,
    outdated,
    forOwner: async (_ownerId, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_productId, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_productId, locale, field) => {
      const forLocale = { ...(rows[locale] ?? {}) };
      delete forLocale[field];
      rows[locale] = forLocale;
    },
    markOutdated: async (_productId, fields) => {
      outdated.push(...fields);
    },
  };
}

const productWithTranslations = (port, locales, recordRedirect) => {
  const repository = {
    findById: async (id) => (id === 'prd_1' ? { ...PRODUCT } : null),
    findByHandle: async () => null,
    takenHandles: async () => new Set(),
    list: async () => ({ nodes: [], pageInfo: {} }),
    insert: async (product) => product,
    update: async (product) => product,
    replaceVariants: async () => {},
    softDelete: async () => {},
    translations: port,
  };

  return new ProductService(
    repository,
    {
      slugify: (value) => value,
      newId: () => 'x',
      disambiguate: (base) => base,
      recordTimeline: async () => {},
      emit: async () => {},
    },
    'store_1',
    undefined,
    async () => locales,
    recordRedirect,
  );
};

// --- what the panel is offered ----------------------------------------------

test('the languages offered are the store’s, and never the one it is written in', async () => {
  /**
   * The panel used to offer `fr-CA` and `hi` to every store on the platform.
   * The default is excluded from the targets deliberately: the source text IS
   * the default language, so offering it would be a form for translating
   * English into English.
   */
  const answer = await productWithTranslations(translationPort(), [
    'en-US',
    'fr-CA',
    'de-DE',
  ]).translationsFor('prd_1');

  assert.deepEqual(answer.locales, ['en-US', 'fr-CA', 'de-DE']);
  assert.deepEqual(answer.translatable, ['fr-CA', 'de-DE']);
  assert.equal(answer.locale, 'fr-CA', 'opens on the first language it can translate into');
});

test('a store publishing in one language gets an honest nothing, not an empty form', async () => {
  /**
   * The state the old panel could not express. There is nothing to translate
   * INTO until the merchant adds a language, and a form with two blank boxes
   * over an empty table is exactly the lie this batch is closing.
   */
  const answer = await productWithTranslations(translationPort(), ['en-US']).translationsFor('prd_1');

  assert.equal(answer.locale, null);
  assert.deepEqual(answer.entries, []);
  assert.deepEqual(answer.translatable, []);
});

test('the source text is the product’s own, field by field', async () => {
  /** The old panel's source read the literal string "Source description". */
  const answer = await productWithTranslations(translationPort(), [
    'en-US',
    'fr-CA',
  ]).translationsFor('prd_1');

  const source = Object.fromEntries(answer.entries.map((entry) => [entry.field, entry.source]));
  assert.equal(source.title, 'Linen Shirt');
  assert.equal(source.description, 'Soft and breathable.');
  assert.equal(source.handle, 'linen-shirt');
});

test('what is stored for that language is what comes back, needs-review included', async () => {
  const port = translationPort({
    'fr-CA': { title: { value: 'Chemise en lin', outdated: true } },
  });

  const answer = await productWithTranslations(port, ['en-US', 'fr-CA']).translationsFor('prd_1');
  const title = answer.entries.find((entry) => entry.field === 'title');

  assert.equal(title.value, 'Chemise en lin');
  assert.equal(title.outdated, true, 'the badge is a stored fact, not a hardcoded true');

  const description = answer.entries.find((entry) => entry.field === 'description');
  assert.equal(description.value, '', 'untranslated is empty rather than absent from the panel');
  assert.equal(description.outdated, false);
});

// --- what may be written ----------------------------------------------------

test('a language the store does not publish in is refused, on both paths', async () => {
  /**
   * Not pedantry: a translation is stored against its locale, so a row under
   * `hi-IN` in a store that publishes English and French sits below a language
   * switcher that will never offer it. The read refuses too, so a panel cannot
   * be talked into showing a language the merchant did not choose.
   */
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await assert.rejects(
    () => service.saveTranslations('prd_1', 'hi-IN', { title: 'x' }),
    (error) =>
      error.status === 422 &&
      error.reason === 'translation.locale.notPublished' &&
      error.params.locale === 'hi-IN',
  );
  await assert.rejects(
    () => service.translationsFor('prd_1', 'hi-IN'),
    (error) => error.status === 422,
  );

  /**
   * **Refused BEFORE anything is written, and this line is why the test says
   * so.** Disabling the locale guard left every test here green: the read at
   * the end of the save refuses the same locale a second time, so the rejection
   * still arrived — after three rows had been stored under a language the store
   * does not publish in. Asserting the rejection proved nothing; asserting the
   * table does.
   */
  assert.deepEqual(port.rows, {}, 'nothing stored under a language the store does not publish in');
});

test('the store’s own language is refused, and told the truth about why', async () => {
  /**
   * Same rule, different reason — and the first version of this refusal told a
   * merchant "this store does not publish in en-US", which is false for a store
   * whose default language is English. Found by reading the response, not by a
   * test, which is why there is one now.
   */
  const service = productWithTranslations(translationPort(), ['en-US', 'fr-CA']);

  await assert.rejects(
    () => service.saveTranslations('prd_1', 'en-US', { title: 'x' }),
    (error) => error.status === 422 && error.reason === 'translation.locale.isSource',
  );
});

test('a refused field takes the whole save down with it, before anything lands', async () => {
  /**
   * A payload of `{title, price}` used to store the title and then refuse — a
   * 422 the merchant reads as "nothing happened" over a product that had in
   * fact changed. Every field is checked before any is written.
   */
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await assert.rejects(
    () => service.saveTranslations('prd_1', 'fr-CA', { title: 'Chemise', price: '9.99' }),
    (error) => error.status === 422,
  );
  assert.deepEqual(port.rows, {}, 'the valid field did not land either');
});

test('a field the entity does not declare translatable is refused', async () => {
  /**
   * `products_translations` is provisioned FROM the declaration, and a field
   * outside it has no source to fall back to and no reader that asks for it.
   */
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await assert.rejects(
    () => service.saveTranslations('prd_1', 'fr-CA', { price: '9.99' }),
    (error) =>
      error.status === 422 &&
      error.reason === 'translation.field.notTranslatable' &&
      error.params.field === 'price',
  );
});

test('a blank CLEARS the translation rather than storing an empty string', async () => {
  /**
   * Core's `resolveTranslation` falls back to the SOURCE when a field has no
   * record. A stored `''` is therefore not "untranslated" — it is a product
   * whose title is blank for every customer reading in that language.
   */
  const port = translationPort({
    'fr-CA': { title: { value: 'Chemise en lin', outdated: false } },
  });

  await productWithTranslations(port, ['en-US', 'fr-CA']).saveTranslations('prd_1', 'fr-CA', {
    title: '   ',
  });

  assert.equal(port.rows['fr-CA'].title, undefined);
});

test('a save answers with the stored state, so a cleared field comes back cleared', async () => {
  const port = translationPort();
  const answer = await productWithTranslations(port, ['en-US', 'fr-CA']).saveTranslations(
    'prd_1',
    'fr-CA',
    { title: 'Chemise en lin', description: '' },
  );

  assert.equal(answer.locale, 'fr-CA');
  assert.equal(answer.entries.find((entry) => entry.field === 'title').value, 'Chemise en lin');
  assert.equal(answer.entries.find((entry) => entry.field === 'description').value, '');
});

test('another store’s product is refused before its translations are touched', async () => {
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await assert.rejects(() => service.translationsFor('prd_somebody_else'));
  await assert.rejects(() => service.saveTranslations('prd_somebody_else', 'fr-CA', { title: 'x' }));
});

// --- what makes a translation stale -----------------------------------------

test('editing a translated field marks every language’s copy for review', async () => {
  /**
   * Core has carried this rule since the toolkit was written — `markOutdated` —
   * as a pure function over records nothing loaded, which is why the panel's
   * badge was a literal `true`. The product's own write path is the only place
   * that knows a title moved.
   */
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await service.update({ id: 'prd_1', expectedVersion: 1, title: 'Linen Shirt (Relaxed)' });

  assert.deepEqual(port.outdated, ['title']);
});

test('an edit that changes nothing translatable leaves the badges alone', async () => {
  /**
   * Driven off the diff rather than the input: flagging every French field on a
   * price edit — or on a PATCH that sends the same title back — teaches
   * merchants to ignore the badge, which is worse than not having it.
   */
  const port = translationPort();
  const service = productWithTranslations(port, ['en-US', 'fr-CA']);

  await service.update({ id: 'prd_1', expectedVersion: 1, title: 'Linen Shirt' });
  await service.update({ id: 'prd_1', expectedVersion: 1, vendor: 'Acme' });

  assert.deepEqual(port.outdated, []);
});

// --- the two lists that have to agree ---------------------------------------

test('the fields the service accepts are the fields the manifest declares', () => {
  /**
   * The satellite TABLE is provisioned from the manifest's `translatableFields`
   * — so a field the service accepted and the manifest did not declare would be
   * written to a table whose existence depends on the other list. This is the
   * "one shape written, another read" class (B47-001, B49-002) caught by a test
   * rather than by a merchant.
   */
  const declared = catalogManifest.entities.find((entity) => entity.name === 'Product')
    .translatableFields;

  assert.deepEqual([...PRODUCT_TRANSLATABLE_FIELDS].sort(), [...declared].sort());
});

// --- a translated address moves like an address (B57-004) --------------------

test('correcting a translated handle leaves a redirect behind', async () => {
  /**
   * The same rule a source rename has followed since Batch 44, one language
   * along. Every link a French customer holds — a share, a newsletter, a search
   * result — points at the handle the merchant is about to correct.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancienne-chemise', outdated: false } },
  });
  const recorded = [];
  const service = productWithTranslations(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await service.saveTranslations('prd_1', 'fr-CA', { handle: 'chemise-en-lin' });

  assert.deepEqual(recorded, [
    { from: '/fr-ca/products/ancienne-chemise', to: '/fr-ca/products/chemise-en-lin' },
  ]);
});

test('translating a handle for the FIRST time records nothing', async () => {
  /**
   * There is no old address to keep alive — the source handle keeps working
   * under the prefix by the router's own rule, and a redirect from a URL that
   * never existed is a rule a merchant has to read past forever.
   */
  const recorded = [];
  const service = productWithTranslations(translationPort(), ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await service.saveTranslations('prd_1', 'fr-CA', { handle: 'chemise-en-lin' });

  assert.deepEqual(recorded, []);
});

test('clearing a translated handle records nothing either', async () => {
  /**
   * Clearing means "this product has no French address" — the prefix falls back
   * to the source handle, which already resolves. A redirect to an address that
   * no longer exists would be worse than none.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'chemise-en-lin', outdated: false } },
  });
  const recorded = [];
  const service = productWithTranslations(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await service.saveTranslations('prd_1', 'fr-CA', { handle: '   ' });

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle, undefined);
});

test('a store with no redirect writer still saves the translation', async () => {
  /**
   * The port is optional, and a service built without it must not refuse the
   * save — the address still works under the source handle, which is exactly
   * the state every store was in before this batch.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancienne', outdated: false } },
  });
  await productWithTranslations(port, ['en-US', 'fr-CA']).saveTranslations('prd_1', 'fr-CA', {
    handle: 'chemise-en-lin',
  });

  assert.equal(port.rows['fr-CA'].handle.value, 'chemise-en-lin');
});

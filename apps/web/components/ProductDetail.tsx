'use client';

/**
 * Web · components/ProductDetail.tsx
 * Product detail from the DetailScreen template. The toolkit panels — tags,
 * metafields, SEO, translations, timeline — are rendered from the entity's
 * declaration, not implemented here (§12.1). This file holds the product's own
 * fields and nothing else.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import {
  archiveProduct,
  commentOnProduct,
  publishProduct,
  saveProduct,
  readProductTranslations,
  saveProductMetafields,
  saveProductSeo,
  saveProductTranslations,
} from '../app/actions/products';


import { ProductVariants } from './ProductVariants';
import type {
  ProductDto,
  ProductHistoryEntryDto,
  ProductMetafieldsDto,
  ProductTranslationsDto,
} from '../lib/types';
import {
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  DetailScreen,
  FieldPair,
  InlineStack,
  MetafieldsPanel,
  Select,
  SeoPanel,
  TagsPanel,
  Text,
  TextField,
  TimelinePanel,
  TranslationsPanel,
  type DetailSection,
  useTranslate,
} from '@deservefirst/ui';

/** Panels this entity earned, in the order detailPanelsFor() returns them. */
const PANELS = ['tags', 'metafields', 'seo', 'translations', 'timeline'] as const;

export function ProductDetail({
  handle,
  product,
  seo,
  metafields,
  history = [],
  translations,
}: {
  handle: string;
  product: ProductDto;
  /**
   * The merchant's stored search listing, or null when it could not be read.
   *
   * Null rather than a default object: "we do not know" and "they left it
   * blank" look identical once both are empty strings, and only the first
   * means the panel should not offer to save over something.
   */
  seo?: {
    readonly title: string | null;
    readonly description: string | null;
  } | null;
  /**
   * The store's custom-field definitions and this product's values
   * (**B49-003**), or null when they could not be read.
   *
   * Null rather than empty: "this store has no custom fields" and "we could not
   * ask" look identical once both are empty, and only the first should show an
   * empty state rather than nothing at all.
   */
  metafields?: ProductMetafieldsDto | null;
  /**
   * What has happened to this product (**B51-001**).
   *
   * The panel used to render one invented entry — "Seed created this product ·
   * just now" — whatever the product and whatever had been done to it, beside a
   * table the toolkit has been writing to since the module was built.
   */
  history?: readonly ProductHistoryEntryDto[];
  /**
   * The store's languages and this product's text in the first of them
   * (**B51-004**), or null when they could not be read.
   *
   * The panel used to render two hardcoded locales that belonged to no store, a
   * source line reading the literal "Source description", a "Needs review"
   * badge nothing set, and `onChange: () => {}`. Unlike the SEO and metafields
   * panels before it, there was no data behind it at all:
   * `products_translations` has been provisioned since the entity declared
   * translatable fields and held zero rows.
   */
  translations?: ProductTranslationsDto | null;
}) {
  const t = useTranslate();
  const router = useRouter();

  const [saved, setSaved] = useState(product);
  const [draft, setDraft] = useState(product);
  const [pending, startTransition] = useTransition();
  const [banner, setBanner] = useState<{ tone: 'critical' | 'warning' | 'success'; message: string } | null>(null);
  const [tags, setTags] = useState<readonly string[]>([]);
  /**
   * The search listing, seeded from what the server already sent.
   *
   * **B41-005.** These were `useState('')` with no save path and no initial
   * value: the panel opened blank whatever the merchant had stored, they typed,
   * the preview updated, and pressing save wrote the product without them. Now
   * they start from the record and go back to the API.
   */
  const [seoTitle, setSeoTitle] = useState(seo?.title ?? '');
  const [seoDescription, setSeoDescription] = useState(seo?.description ?? '');
  const [seoSaved, setSeoSaved] = useState({
    title: seo?.title ?? '',
    description: seo?.description ?? '',
  });

  const seoDirty =
    seoTitle !== seoSaved.title || seoDescription !== seoSaved.description;

  /**
   * Saved on its own button, not with the product.
   *
   * The same separation the API enforces and pages already have: a merchant
   * editing a price must not silently rewrite a meta description they tuned
   * last week, and a form that posts everything is how that happens.
   */
  const saveSeo = () =>
    startTransition(async () => {
      const result = await saveProductSeo(handle, product.id, {
        title: seoTitle.trim() === '' ? null : seoTitle,
        description: seoDescription.trim() === '' ? null : seoDescription,
        canonicalUrl: null,
        noIndex: false,
        noFollow: false,
      });

      if (!result.ok) {
        setBanner({ tone: 'critical', message: result.error ?? t('product.seo.failed') });
        return;
      }

      // From the RESPONSE, so a value the API normalised — a blank becoming
      // null — is what the panel shows next, rather than what was typed.
      const stored = {
        title: result.data?.title ?? '',
        description: result.data?.description ?? '',
      };
      setSeoSaved(stored);
      setSeoTitle(stored.title);
      setSeoDescription(stored.description);
      setBanner({ tone: 'success', message: t('product.seo.saved') });
    });
  /**
   * The custom fields, seeded from what the server sent (**B49-003**).
   *
   * This panel used to render two hardcoded fields — `taxonomy.color` and
   * `taxonomy.fabric` — with invented choice lists and `onChange: () => {}`.
   * They were not this store's definitions and they saved nowhere: B41-005's
   * dead control, on the screen whose data Batch 49's import made real.
   */
  const [customValues, setCustomValues] = useState<Record<string, string>>(
    () => ({ ...(metafields?.values ?? {}) }),
  );
  const [customSaved, setCustomSaved] = useState<Record<string, string>>(
    () => ({ ...(metafields?.values ?? {}) }),
  );

  const customDirty = (metafields?.definitions ?? []).some((definition) => {
    const name = `${definition.namespace}.${definition.key}`;
    return (customValues[name] ?? '') !== (customSaved[name] ?? '');
  });

  const saveCustomFields = () =>
    startTransition(async () => {
      /**
       * Only the fields this store defines. A value whose definition was
       * deleted is still in the table — deliberately, so removing a definition
       * is survivable — and posting it back would be refused, because the API
       * will not store a value it cannot describe.
       */
      const payload = Object.fromEntries(
        (metafields?.definitions ?? []).map((definition) => {
          const name = `${definition.namespace}.${definition.key}`;
          return [name, customValues[name] ?? ''];
        }),
      );

      const result = await saveProductMetafields(handle, product.id, payload);
      if (!result.ok || !result.data) {
        setBanner({ tone: 'critical', message: result.error ?? t('product.metafields.failed') });
        return;
      }

      // From the response, so a value the platform normalised is what shows.
      setCustomValues({ ...result.data.values });
      setCustomSaved({ ...result.data.values });
      setBanner({ tone: 'success', message: t('product.metafields.saved') });
    });

  const [entries, setEntries] = useState<readonly ProductHistoryEntryDto[]>(history);

  /**
   * Leaving a note (**B51-001**).
   *
   * The Post button called `() => {}`: a merchant could type a comment, press
   * it, and watch the box empty with nothing kept. The response is the whole
   * history, so the note appears in its place among the changes.
   */
  const comment = (message: string) =>
    startTransition(async () => {
      const result = await commentOnProduct(handle, product.id, message);
      if (!result.ok || !result.data) {
        setBanner({ tone: 'critical', message: result.error ?? t('product.timeline.failed') });
        return;
      }
      setEntries(result.data);
    });

  /**
   * The store's languages, and this product in the one being edited
   * (**B51-004**).
   *
   * Held as the whole answer rather than as a locale plus a values map: the
   * source text, the stored translation and whether it needs review all arrive
   * together and all change together when the language does, and three states
   * that must agree is three chances for the panel to show a French value
   * beside a German source.
   */
  const [languages, setLanguages] = useState<ProductTranslationsDto | null>(translations ?? null);
  const [translated, setTranslated] = useState<Record<string, string>>(() =>
    Object.fromEntries((translations?.entries ?? []).map((entry) => [entry.field, entry.value])),
  );
  const [translationsSaved, setTranslationsSaved] = useState<Record<string, string>>(() =>
    Object.fromEntries((translations?.entries ?? []).map((entry) => [entry.field, entry.value])),
  );

  const translationsDirty = (languages?.entries ?? []).some(
    (entry) => (translated[entry.field] ?? '') !== (translationsSaved[entry.field] ?? ''),
  );

  /**
   * Switching language re-reads rather than filtering something already held.
   *
   * The screen only ever loaded one language, so "switch to German" is a
   * question for the API — and a panel that switched locally would show the
   * French text under a German heading until somebody reloaded.
   */
  const switchLocale = (next: string) =>
    startTransition(async () => {
      const result = await readProductTranslations(product.id, next);
      if (!result.ok || !result.data) {
        setBanner({ tone: 'critical', message: result.error ?? t('product.translations.failed') });
        return;
      }
      setLanguages(result.data);
      const values = Object.fromEntries(
        result.data.entries.map((entry) => [entry.field, entry.value]),
      );
      setTranslated(values);
      setTranslationsSaved(values);
    });

  const saveTranslations = () =>
    startTransition(async () => {
      if (!languages?.locale) return;

      const result = await saveProductTranslations(
        handle,
        product.id,
        languages.locale,
        Object.fromEntries(
          languages.entries.map((entry) => [entry.field, translated[entry.field] ?? '']),
        ),
      );

      if (!result.ok || !result.data) {
        setBanner({ tone: 'critical', message: result.error ?? t('product.translations.failed') });
        return;
      }

      // From the response: a field the merchant blanked comes back cleared, and
      // "needs review" is cleared by the save the merchant just made.
      setLanguages(result.data);
      const values = Object.fromEntries(
        result.data.entries.map((entry) => [entry.field, entry.value]),
      );
      setTranslated(values);
      setTranslationsSaved(values);
      setBanner({ tone: 'success', message: t('product.translations.saved') });
    });

  // "Dirty" is a comparison against what was loaded, not a flag someone sets —
  // a flag drifts out of sync with reality the moment a field resets.
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(saved) || tags.length > 0,
    [draft, saved, tags],
  );

  const commit = () =>
    startTransition(async () => {
      const result = await saveProduct(handle, {
        id: draft.id,
        version: saved.version,
        title: draft.title,
        description: draft.description,
        handle: draft.handle,
        status: draft.status,
        vendor: draft.vendor,
        productType: draft.productType,
        price: draft.price,
      });

      if (result.ok && result.data) {
        setSaved(result.data);
        setDraft(result.data);
        setTags([]);
        setBanner({ tone: 'success', message: 'Saved.' });
        return;
      }

      // A conflict is recoverable and a validation failure is the merchant's to
      // fix; neither should read like a crash.
      setBanner({
        tone: result.conflict ? 'warning' : 'critical',
        message: result.conflict
          ? `${result.error} Reload to see the current version, then reapply your change.`
          : (result.error ?? 'Could not save.'),
      });
    });

  const set = <K extends keyof ProductDto>(key: K, value: ProductDto[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const storefrontUrl = `https://${handle}.example.test/products/${draft.handle}`;

  const sections: DetailSection[] = [
    {
      id: 'basics',
      content: (
        <BlockStack gap="300">
          <TextField
            label={t('product.field.title')}
            autoComplete="off"
            value={draft.title}
            onChange={(value) => set('title', value)}
          />
          <TextField
            label={t('product.field.description')}
            autoComplete="off"
            multiline={5}
            value={draft.description}
            onChange={(value) => set('description', value)}
          />
        </BlockStack>
      ),
    },
    {
      id: 'variants',
      title: 'Variants',
      // Rendered from `saved`, not `draft`: options and variants have their own
      // saves, so showing them against unsaved edits to the title would suggest
      // the two commit together.
      content: <ProductVariants handle={handle} product={saved} />,
    },
    {
      id: 'pricing',
      title: 'Pricing',
      content: (
        <BlockStack gap="300">
          <FieldPair>
            <TextField
              label={t('product.field.price')}
              autoComplete="off"
              prefix={draft.price.currency}
              value={draft.price.amount}
              onChange={(value) => set('price', { ...draft.price, amount: value })}
            />
            <TextField
              label={t('product.field.compareAt')}
              autoComplete="off"
              prefix={draft.price.currency}
              value={draft.compareAtPrice?.amount ?? ''}
              onChange={(value) =>
                set('compareAtPrice', value ? { amount: value, currency: draft.price.currency } : null)
              }
            />
          </FieldPair>
          <Text as="p" tone="subdued" variant="bodySm">
            Amounts are stored as exact integer minor units in {draft.price.currency}; what you
            type is parsed, never rounded through a float.
          </Text>
        </BlockStack>
      ),
    },
    {
      id: 'organization',
      title: 'Product organization',
      placement: 'aside',
      content: (
        <BlockStack gap="300">
          <TextField
            label={t('product.field.productType')}
            autoComplete="off"
            value={draft.productType ?? ''}
            onChange={(value) => set('productType', value || null)}
          />
          <TextField
            label={t('product.field.vendor')}
            autoComplete="off"
            value={draft.vendor ?? ''}
            onChange={(value) => set('vendor', value || null)}
          />
          <TextField
            label={t('product.field.handle')}
            autoComplete="off"
            helpText={t('product.field.handle.help')}
            value={draft.handle}
            onChange={(value) => set('handle', value)}
          />
        </BlockStack>
      ),
    },
    {
      id: 'status',
      title: 'Status',
      placement: 'aside',
      content: (
        <BlockStack gap="300">
          <Select
            label={t('product.field.status')}
            options={[
              { label: 'Draft', value: 'draft' },
              { label: 'Active', value: 'active' },
              { label: 'Archived', value: 'archived' },
            ]}
            value={draft.status}
            onChange={(value) => set('status', value as ProductDto['status'])}
          />
          <Text as="p" variant="bodySm" tone="subdued">
            Publishing is a rule-checked transition: archived products must be unarchived first,
            and a product with no price cannot go live.
          </Text>
          <Checkbox
            label={t('product.field.onlineStore')}
            checked={draft.publishedChannels.includes('online-store')}
            onChange={(checked) =>
              set(
                'publishedChannels',
                checked
                  ? [...draft.publishedChannels, 'online-store']
                  : draft.publishedChannels.filter((channel) => channel !== 'online-store'),
              )
            }
          />
        </BlockStack>
      ),
    },
  ];

  return (
    <DetailScreen
      title={draft.title}
      subtitle={`${draft.price.currency} · version ${saved.version}`}
      backAction={{ onAction: () => router.push(`/store/${handle}/products`) }}
      sections={sections}
      dirty={dirty}
      saving={pending}
      onSave={commit}
      onDiscard={() => {
        setDraft(saved);
        setTags([]);
        setBanner(null);
      }}
      secondaryActions={[
        {
          label: 'Publish',
          onAction: () =>
            startTransition(async () => {
              const result = await publishProduct(handle, saved.id, saved.version);
              if (result.ok && result.data) {
                setSaved(result.data);
                setDraft(result.data);
                setBanner({ tone: 'success', message: 'Published to Online Store.' });
              } else {
                setBanner({ tone: 'critical', message: result.error ?? 'Could not publish.' });
              }
            }),
        },
        {
          label: 'Archive',
          destructive: true,
          onAction: () =>
            startTransition(async () => {
              const result = await archiveProduct(handle, saved.id, saved.version);
              if (result.ok) router.push(`/store/${handle}/products`);
              else setBanner({ tone: 'critical', message: result.error ?? 'Could not archive.' });
            }),
        },
      ]}
      slotContent={{
        header: banner ? (
          <Banner tone={banner.tone} onDismiss={() => setBanner(null)}>
            <p>{banner.message}</p>
          </Banner>
        ) : null,
        // Everything below is inherited from the entity declaration — none of it
        // is product-specific code.
        sidebar: PANELS.includes('tags') ? (
          <TagsPanel tags={tags} onChange={setTags} />
        ) : null,
        tabs: (
          <BlockStack gap="400">
            {/**
              * The store's own custom fields (**B49-003**).
              *
              * Two hardcoded fields with invented choices and a no-op onChange
              * used to live here. What replaced them is the merchant's own
              * definitions, their own labels, and a save button — and when a
              * store has defined none, an empty state that says so rather than
              * a panel that implies there is something to fill in.
              */}
            {metafields && metafields.definitions.length > 0 ? (
              <BlockStack gap="200">
                <MetafieldsPanel
                  title={t('product.metafields.title')}
                  fields={metafields.definitions.map((definition) => {
                    const name = `${definition.namespace}.${definition.key}`;
                    return {
                      definitionId: definition.id,
                      label: definition.name ?? definition.key,
                      namespace: definition.namespace,
                      key: definition.key,
                      type: definition.valueType,
                      // Every definition a store holds is the merchant's own;
                      // `category` is for taxonomy fields this platform does
                      // not have yet, and claiming it would be the old lie in
                      // a new place.
                      source: 'merchant' as const,
                      description: definition.description ?? null,
                      value: customValues[name] ?? '',
                      onChange: (value: string) =>
                        setCustomValues((current) => ({ ...current, [name]: value })),
                    };
                  })}
                />
                <InlineStack>
                  <Button
                    variant="primary"
                    loading={pending}
                    disabled={!customDirty}
                    onClick={saveCustomFields}
                  >
                    {t('product.metafields.save')}
                  </Button>
                </InlineStack>
              </BlockStack>
            ) : (
              <Card>
                <BlockStack gap="100">
                  <Text as="h2" variant="headingMd">
                    {t('product.metafields.title')}
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('product.metafields.none')}
                  </Text>
                </BlockStack>
              </Card>
            )}

            <SeoPanel
              preview={{
                title: seoTitle || draft.title,
                url: storefrontUrl,
                description: seoDescription || draft.description.replace(/<[^>]*>/g, ' ').trim(),
                warnings: [],
              }}
              title={seoTitle}
              description={seoDescription}
              onTitleChange={setSeoTitle}
              onDescriptionChange={setSeoDescription}
            />
            <InlineStack>
              <Button variant="primary" loading={pending} disabled={!seoDirty} onClick={saveSeo}>
                {t('product.seo.save')}
              </Button>
            </InlineStack>

            {/**
              * This product in the store's other languages (**B51-004**).
              *
              * Three states, and the middle one is the whole reason this panel
              * was a lie: the store's real languages when it has more than one,
              * an honest sentence pointing at Settings when it does not, and
              * nothing at all when the read failed — because a store that
              * publishes in one language and a store we could not ask about are
              * different things.
              */}
            {languages && languages.locale !== null ? (
              <BlockStack gap="300">
                <TranslationsPanel
                  locales={languages.translatable.map((value) => ({
                    value,
                    label: localeName(value),
                  }))}
                  activeLocale={languages.locale}
                  entries={languages.entries.map((entry) => ({
                    field: entry.field,
                    label: t(`product.field.${entry.field}`),
                    source: entry.source,
                    value: translated[entry.field] ?? '',
                    outdated: entry.outdated,
                  }))}
                  onLocaleChange={switchLocale}
                  onChange={(field, value) =>
                    setTranslated((current) => ({ ...current, [field]: value }))
                  }
                />
                <InlineStack>
                  <Button
                    variant="primary"
                    loading={pending}
                    disabled={!translationsDirty}
                    onClick={saveTranslations}
                  >
                    {t('product.translations.save')}
                  </Button>
                </InlineStack>
              </BlockStack>
            ) : languages ? (
              <Card>
                <BlockStack gap="100">
                  <Text as="h2" variant="headingMd">
                    {t('product.translations.title')}
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('product.translations.none', {
                      language: localeName(languages.locales[0] ?? ''),
                    })}
                  </Text>
                </BlockStack>
              </Card>
            ) : null}

            {/**
              * What actually happened to this product (**B51-001**).
              *
              * One hardcoded entry used to live here. What replaced it is the
              * rows the toolkit has written on every create, option change and
              * field edit — with the actor resolved to a person's name rather
              * than the user id the column stores.
              */}
            <TimelinePanel
              entries={entries.map((entry) => ({
                id: entry.id,
                actorLabel: entry.actorLabel,
                message:
                  entry.changes.length > 0
                    ? `${entry.message} (${entry.changes.map((change) => change.field).join(', ')})`
                    : entry.message,
                occurredAt: formatWhen(entry.at),
                kind: entry.kind,
              }))}
              onComment={comment}
            />
          </BlockStack>
        ),
      }}
    />
  );
}

/**
 * A language, named rather than coded (**B51-004**).
 *
 * `Intl` rather than a table of names: the platform already ships a closed list
 * of the locales an install offers, and a second list of what to CALL them
 * would be a translation of its own to maintain — one that is wrong the day a
 * locale is added. The runtime knows "fr-CA" is French (Canada) in every
 * language this admin renders in.
 *
 * The code itself is the fallback. An environment without `DisplayNames`, or a
 * tag it cannot parse, shows `fr-CA` — which a merchant can still act on, and
 * which is honest about what is stored.
 */
function localeName(locale: string): string {
  if (locale === '') return '';
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(locale) ?? locale;
  } catch {
    return locale;
  }
}

/**
 * When something happened, as a person would say it.
 *
 * Relative for the recent past, because "2 hours ago" is what a merchant is
 * actually asking, and an absolute date once it stops being useful — nobody
 * reads "4,213 hours ago". Computed in the browser deliberately: the server
 * sends an instant and the reader's own clock and locale decide the words.
 */
function formatWhen(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';

  const minutes = Math.round((Date.now() - at.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.round(hours / 24);
  if (days <= 7) return `${days}d ago`;

  return at.toLocaleDateString();
}

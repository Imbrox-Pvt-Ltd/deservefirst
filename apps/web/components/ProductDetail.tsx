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
import { useMemo, useState } from 'react';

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
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { useStoreTime } from './StoreTime';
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
  type DetailSection,
  useTranslate,
} from '@deservefirst/ui';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/** Panels this entity earned, in the order detailPanelsFor() returns them. */
const PANELS = ['tags', 'metafields', 'seo', 'translations', 'timeline'] as const;

export function ProductDetail({
  handle,
  storeAddress,
  product,
  seo,
  metafields,
  history = [],
  translations,
}: {
  handle: string;
  /** Where the store answers, or null while the operator has not said. */
  storeAddress: string | null;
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
  const when = useStoreTime();
  const router = useRouter();
  const go = useGuardedPush();

  const [saved, setSaved] = useState(product);
  const [draft, setDraft] = useState(product);
  const [banner, setBanner] = useState<{ tone: 'critical' | 'warning' | 'success'; message: string } | null>(null);
  const [pending, startTransition] = useFormWork((message) => setBanner({ tone: 'critical', message }));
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

  // "Dirty" is a comparison against what was loaded, not a flag someone sets —
  // a flag drifts out of sync with reality the moment a field resets.
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(saved) || tags.length > 0,
    [draft, saved, tags],
  );
  useUnsavedChanges(dirty || seoDirty || customDirty);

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
        setBanner({ tone: 'success', message: t('state.saved') });
        return;
      }

      // A conflict is recoverable and a validation failure is the merchant's to
      // fix; neither should read like a crash.
      setBanner({
        tone: result.conflict ? 'warning' : 'critical',
        message: result.conflict
          ? t('product.conflict', { error: result.error ?? '' })
          : (result.error ?? t('state.saveFailed')),
      });
    });

  const set = <K extends keyof ProductDto>(key: K, value: ProductDto[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const storefrontUrl = `${storeAddress ? `https://${storeAddress}` : ''}/products/${draft.handle}`;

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
      title: t('variants.title'),
      // Rendered from `saved`, not `draft`: options and variants have their own
      // saves, so showing them against unsaved edits to the title would suggest
      // the two commit together.
      content: <ProductVariants handle={handle} product={saved} />,
    },
    {
      id: 'pricing',
      title: t('product.section.pricing'),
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
            {t('product.pricing.help', { currency: draft.price.currency })}
          </Text>
        </BlockStack>
      ),
    },
    {
      id: 'organization',
      title: t('product.section.organization'),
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
      title: t('product.field.status'),
      placement: 'aside',
      content: (
        <BlockStack gap="300">
          <Select
            label={t('product.field.status')}
            options={[
              { label: t('products.status.draft'), value: 'draft' },
              { label: t('products.status.active'), value: 'active' },
              { label: t('products.status.archived'), value: 'archived' },
            ]}
            value={draft.status}
            onChange={(value) => set('status', value as ProductDto['status'])}
          />
          <Text as="p" variant="bodySm" tone="subdued">
            {t('product.status.help')}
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
      subtitle={t('page.currencyVersion.sub', { currency: draft.price.currency, version: saved.version })}
      backAction={{ onAction: () => go(`/store/${handle}/products`) }}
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
          label: t('page.visibility.publish'),
          onAction: () =>
            startTransition(async () => {
              const result = await publishProduct(handle, saved.id, saved.version);
              if (result.ok && result.data) {
                setSaved(result.data);
                setDraft(result.data);
                setBanner({ tone: 'success', message: t('state.publishedOnlineStore') });
              } else {
                setBanner({ tone: 'critical', message: result.error ?? t('state.saveFailed') });
              }
            }),
        },
        {
          label: t('products.archive.action'),
          destructive: true,
          onAction: () =>
            startTransition(async () => {
              const result = await archiveProduct(handle, saved.id, saved.version);
              if (result.ok) router.push(`/store/${handle}/products`);
              else setBanner({ tone: 'critical', message: result.error ?? t('state.saveFailed') });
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
              * The panel moved into a shared component in **B53-005**, when
              * collections needed exactly it — one implementation, so "a blank
              * clears" and "needs review is a stored fact" cannot come to mean
              * two things. Null means the read failed and the section is
              * absent, which is different from a store that publishes in one
              * language.
              */}
            {translations ? (
              <TranslationsEditorPanel
                translations={translations}
                labelFor={(field) => t(`product.field.${field}`)}
                read={(locale) => readProductTranslations(product.id, locale)}
                save={(locale, values) =>
                  saveProductTranslations(handle, product.id, locale, values)
                }
              />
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
                occurredAt: formatWhen(entry.at, t, when),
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
 * When something happened, as a person would say it.
 *
 * Relative for the recent past, because "2 hours ago" is what a merchant is
 * actually asking, and an absolute date once it stops being useful — nobody
 * reads "4,213 hours ago". Computed in the browser deliberately: the server
 * sends an instant and the reader's own clock and locale decide the words.
 */
function formatWhen(
  iso: string,
  t: (key: string, values?: Record<string, string | number>) => string,
  onDate: (iso: string) => string,
): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';

  const minutes = Math.round((Date.now() - at.getTime()) / 60000);
  if (minutes < 1) return t('product.when.now');
  if (minutes < 60) return t('product.when.minutes', { count: minutes });

  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('product.when.hours', { count: hours });

  const days = Math.round(hours / 24);
  if (days <= 7) return t('product.when.days', { count: days });

  return onDate(iso);
}

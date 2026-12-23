'use client';

/**
 * Web · components/CollectionDetail.tsx
 * The condition builder. Exclusions are a separate, clearly-labelled set rather
 * than a "not" operator inside the inclusion list — because "everything tagged
 * sale, except clearance" is how a merchant thinks about it, and burying the
 * except inside the same list makes the precedence invisible.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Select,
  Text,
  TextField,
} from '@deservefirst/ui';
import { useState } from 'react';

import { DetailScreen, useTranslate, type DetailSection } from '@deservefirst/ui';

import {
  readCollectionTranslations,
  saveCollectionDetails,
  saveCollectionRules,
  saveCollectionSeo,
  saveCollectionTranslations,
} from '../app/actions/collections';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { SeoEditorPanel } from './SeoEditorPanel';
import type { CollectionDto, CollectionSeoDto, ConditionDto, ProductTranslationsDto } from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/**
 * The vocabularies this builder offers, as KEYS rather than as words
 * (**B82-038**).
 *
 * A condition row is three selects, and every option in them was an English
 * literal declared in this file — so a French merchant read `Vendor`,
 * `does not contain` and `all conditions` on a screen whose title, badge and
 * refusals were already French. The values are wire tokens and stay exactly as
 * they are; only the words a person reads became keys.
 *
 * Two reuses rather than two new keys, on the rule the list pack set: the same
 * word for the same reason resolves the same key. `Vendor` and `Price` are
 * asking for the words `products.*` already holds for the product list's own
 * filter and column, and writing `collection.condition.field.vendor` beside
 * `products.filters.vendor` would be two keys for one word — and the second one
 * drifts.
 */
const FIELDS = [
  { labelKey: 'collection.condition.field.title', value: 'title' },
  { labelKey: 'collection.condition.field.type', value: 'type' },
  { labelKey: 'products.filters.vendor', value: 'vendor' },
  { labelKey: 'collection.condition.field.tag', value: 'tag' },
  { labelKey: 'products.column.price', value: 'price' },
  { labelKey: 'collection.condition.field.compareAtPrice', value: 'compareAtPrice' },
  { labelKey: 'collection.condition.field.inventoryQuantity', value: 'inventoryQuantity' },
];

const TEXT_OPERATORS = [
  { labelKey: 'collection.operator.equals', value: 'equals' },
  { labelKey: 'collection.operator.notEquals', value: 'notEquals' },
  { labelKey: 'collection.operator.contains', value: 'contains' },
  { labelKey: 'collection.operator.notContains', value: 'notContains' },
  { labelKey: 'collection.operator.startsWith', value: 'startsWith' },
  { labelKey: 'collection.operator.endsWith', value: 'endsWith' },
];

const NUMERIC_OPERATORS = [
  { labelKey: 'collection.operator.equals', value: 'equals' },
  { labelKey: 'collection.operator.notEquals', value: 'notEquals' },
  { labelKey: 'collection.operator.greaterThan', value: 'greaterThan' },
  { labelKey: 'collection.operator.lessThan', value: 'lessThan' },
];

const NUMERIC_FIELDS = new Set(['price', 'compareAtPrice', 'inventoryQuantity']);

/** Tags are a set, so substring operators would mislead. */
const TAG_OPERATORS = TEXT_OPERATORS.filter((operator) =>
  ['equals', 'notEquals'].includes(operator.value),
);

function operatorsFor(field: string) {
  if (NUMERIC_FIELDS.has(field)) return NUMERIC_OPERATORS;
  if (field === 'tag') return TAG_OPERATORS;
  return TEXT_OPERATORS;
}

const blank: ConditionDto = { field: 'tag', operator: 'equals', value: '' };

export function CollectionDetail({
  handle,
  collection,
  seo,
  translations,
}: {
  handle: string;
  collection: CollectionDto;
  /**
   * The stored search listing (**B42-003**), or null when it could not be read.
   *
   * Null rather than a blank default: "we could not read it" and "they left it
   * empty" look identical once both are empty strings, and only the first means
   * the panel must not offer to save over something. A collection with no panel
   * at all was the honest state until this batch — a panel that saved nowhere
   * would have been worse.
   */
  seo?: CollectionSeoDto | null;
  /**
   * The store's languages and this collection's text in the first of them
   * (**B53-005**), or null when they could not be read.
   *
   * Absent rather than blank for the reason `seo` is: a panel a merchant can
   * type into and cannot save is the shape B41-005 named.
   */
  translations?: ProductTranslationsDto | null;
}) {
  const t = useTranslate();
  const go = useGuardedPush();
  const [saved, setSaved] = useState(collection);
  const [title, setTitle] = useState(collection.title);
  const [description, setDescription] = useState(collection.description);
  const [match, setMatch] = useState(collection.match);
  const [conditions, setConditions] = useState<ConditionDto[]>([...collection.conditions]);
  const [exclusions, setExclusions] = useState<ConditionDto[]>([...collection.exclusions]);
  const [banner, setBanner] = useState<{ tone: 'critical' | 'warning' | 'success'; message: string } | null>(null);
  const [pending, startTransition] = useFormWork((message) => setBanner({ tone: 'critical', message }));

  const detailsDirty = title !== saved.title || description !== saved.description;
  const rulesDirty =
    match !== saved.match ||
    JSON.stringify(conditions) !== JSON.stringify(saved.conditions) ||
    JSON.stringify(exclusions) !== JSON.stringify(saved.exclusions);
  useUnsavedChanges(detailsDirty || rulesDirty);

  const apply = (result: { ok: boolean; data?: CollectionDto; error?: string; conflict?: boolean }, message: string) => {
    if (result.ok && result.data) {
      setSaved(result.data);
      setConditions([...result.data.conditions]);
      setExclusions([...result.data.exclusions]);
      setMatch(result.data.match);
      setBanner({ tone: 'success', message });
      return;
    }
    setBanner({
      tone: result.conflict ? 'warning' : 'critical',
      message: result.conflict
        ? t('state.staleWrite')
        : (result.error ?? t('state.saveFailed')),
    });
  };

  const save = () =>
    startTransition(async () => {
      if (detailsDirty) {
        const result = await saveCollectionDetails(handle, {
          id: saved.id,
          version: saved.version,
          title,
          description,
        });
        if (!result.ok) return apply(result, '');
        setSaved(result.data!);
      }

      if (rulesDirty) {
        const current = detailsDirty ? saved.version + 1 : saved.version;
        const result = await saveCollectionRules(handle, {
          id: saved.id,
          version: current,
          match,
          // Empty rows are a UI artefact of adding a condition before filling it;
          // sending them would fail validation for something the merchant has not
          // finished typing.
          conditions: conditions.filter((condition) => condition.value.trim() !== ''),
          exclusions: exclusions.filter((condition) => condition.value.trim() !== ''),
        });
        return apply(result, t('state.saved'));
      }

      setBanner({ tone: 'success', message: t('state.saved') });
    });

  const sections: DetailSection[] = [
    {
      id: 'basics',
      content: (
        <BlockStack gap="300">
          <TextField
            label={t('collection.field.title')}
            autoComplete="off"
            value={title}
            onChange={setTitle}
          />
          <TextField
            label={t('collection.field.description')}
            autoComplete="off"
            multiline={4}
            value={description}
            onChange={setDescription}
          />
        </BlockStack>
      ),
    },
    {
      id: 'conditions',
      title: t('collection.section.conditions'),
      content: (
        <BlockStack gap="300">
          <Select
            label=""
            labelHidden
            options={[
              { label: t('collection.match.all'), value: 'all' },
              { label: t('collection.match.any'), value: 'any' },
            ]}
            value={match}
            onChange={(value) => setMatch(value as 'all' | 'any')}
          />

          {conditions.map((condition, index) => (
            <ConditionRow
              key={`condition-${index}`}
              condition={condition}
              onChange={(next) =>
                setConditions((all) => all.map((entry, i) => (i === index ? next : entry)))
              }
              onRemove={() => setConditions((all) => all.filter((_, i) => i !== index))}
            />
          ))}

          <InlineStack>
            <Button onClick={() => setConditions((all) => [...all, { ...blank }])}>
              {t('collection.condition.add')}
            </Button>
          </InlineStack>

          {conditions.length === 0 && (
            <Text as="p" tone="subdued" variant="bodySm">
              {t('collection.condition.none')}
            </Text>
          )}
        </BlockStack>
      ),
    },
  ];

  if (conditions.length > 0) {
    sections.push({
      id: 'exclusions',
      title: t('collection.section.exclusions'),
      content: (
        <BlockStack gap="300">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('collection.exclusion.precedence')}
          </Text>

          {exclusions.map((condition, index) => (
            <ConditionRow
              key={`exclusion-${index}`}
              condition={condition}
              onChange={(next) =>
                setExclusions((all) => all.map((entry, i) => (i === index ? next : entry)))
              }
              onRemove={() => setExclusions((all) => all.filter((_, i) => i !== index))}
            />
          ))}

          <InlineStack>
            <Button onClick={() => setExclusions((all) => [...all, { ...blank }])}>
              {t('collection.exclusion.add')}
            </Button>
          </InlineStack>
        </BlockStack>
      ),
    });
  }

  if (seo) {
    /**
     * Only when the listing was read. The section is absent rather than
     * disabled when the fetch failed: a form a merchant can type into and
     * cannot save is the shape B41-005 named, and an absent panel says less
     * but says it truthfully.
     */
    sections.push({
      id: 'seo',
      title: t('panel.seo'),
      content: (
        <SeoEditorPanel
          seo={seo}
          untitled={t('collection.untitled')}
          titleLabelKey="collection.seo.fieldTitle"
          save={(fields) => saveCollectionSeo(handle, saved.id, fields)}
        />
      ),
    });
  }

  if (translations) {
    /**
     * This collection in the store's other languages (**B53-005**).
     *
     * The gap Batch 53 left visible: French product cards under an English
     * collection title. The panel is the product screen's, unchanged — one
     * implementation, so "a blank clears" cannot mean two things.
     */
    sections.push({
      id: 'translations',
      title: t('panel.translations'),
      content: (
        <TranslationsEditorPanel
          translations={translations}
          emptyKey="collection.translations.none"
          labelFor={(field) => t(`collection.field.${field}`)}
          read={(locale) => readCollectionTranslations(saved.id, locale)}
          save={(locale, values) =>
            saveCollectionTranslations(handle, saved.id, locale, values)
          }
        />
      ),
    });
  }

  sections.push({
    id: 'type',
    title: t('collections.filters.type'),
    placement: 'aside',
    content: (
      <BlockStack gap="200">
        <InlineStack>
          <Badge tone={saved.type === 'automated' ? 'info' : undefined}>
            {t(`collections.type.${saved.type}`)}
          </Badge>
        </InlineStack>
        <Text as="p" tone="subdued" variant="bodySm">
          {t(`collection.type.${saved.type}.note`)}
        </Text>
      </BlockStack>
    ),
  });

  return (
    <DetailScreen
      title={saved.title}
      subtitle={t('page.handleVersion.sub', { handle: saved.handle, version: saved.version })}
      backAction={{ onAction: () => go(`/store/${handle}/collections`) }}
      sections={sections}
      dirty={detailsDirty || rulesDirty}
      saving={pending}
      onSave={save}
      onDiscard={() => {
        setTitle(saved.title);
        setDescription(saved.description);
        setMatch(saved.match);
        setConditions([...saved.conditions]);
        setExclusions([...saved.exclusions]);
        setBanner(null);
      }}
      slotContent={{
        header: banner ? (
          <Banner tone={banner.tone} onDismiss={() => setBanner(null)}>
            <p>{banner.message}</p>
          </Banner>
        ) : null,
      }}
    />
  );
}

function ConditionRow({
  condition,
  onChange,
  onRemove,
}: {
  condition: ConditionDto;
  onChange(next: ConditionDto): void;
  onRemove(): void;
}) {
  const t = useTranslate();
  const operators = operatorsFor(condition.field);
  const numeric = NUMERIC_FIELDS.has(condition.field);

  /**
   * The declared keys resolved, here rather than in the table.
   *
   * `Select` takes `{ label, value }` and has no translator of its own — the
   * table above declares `labelKey` and this is the render edge that reads it,
   * which is the same shape the rail uses and the same reason it exists: the
   * words have to resolve where a hook is in scope, and a table is not.
   */
  const options = (entries: { labelKey: string; value: string }[]) =>
    entries.map((entry) => ({ label: t(entry.labelKey), value: entry.value }));

  return (
    <Card>
      <InlineStack gap="200" blockAlign="end" wrap>
        <Select
          label={t('collection.condition.field')}
          options={options(FIELDS)}
          value={condition.field}
          onChange={(field) => {
            // Switching field can invalidate the operator — "greater than" does
            // not apply to a vendor name — so reset rather than save something
            // the API will refuse.
            const allowed = operatorsFor(field);
            const operator = allowed.some((entry) => entry.value === condition.operator)
              ? condition.operator
              : allowed[0]!.value;
            onChange({ ...condition, field, operator });
          }}
        />
        <Select
          label={t('collection.condition.operator')}
          options={options(operators)}
          value={condition.operator}
          onChange={(operator) => onChange({ ...condition, operator })}
        />
        <TextField
          label={t('collection.condition.value')}
          autoComplete="off"
          type={numeric ? 'number' : 'text'}
          helpText={numeric ? t('collection.condition.minorUnits') : undefined}
          value={condition.value}
          onChange={(value) => onChange({ ...condition, value })}
        />
        <Button tone="critical" variant="tertiary" onClick={onRemove}>
          {t('collection.condition.remove')}
        </Button>
      </InlineStack>
    </Card>
  );
}

'use client';

/**
 * Web · components/MetaobjectDefinitionDetail.tsx
 * A content type: the fields it has, and the entries that use them.
 *
 * The field list is deliberately conservative about editing. The API refuses to
 * remove a field, change its type, or add a required one while entries exist —
 * so this screen says so up front rather than letting someone build a change the
 * save will reject.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, Checkbox, InlineStack, Page, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { saveDefinition } from '../app/actions/content';
import type {
  MetaobjectDefinitionDto,
  MetaobjectEntryDto,
  MetaobjectFieldDto,
  MetaobjectFieldType,
} from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/**
 * The field types this definition can hold, as KEYS (**B82-038**).
 *
 * Declared here and resolved at the render edge, like the rail: a module-level
 * table has no hook in scope. `URL` keeps its own key rather than being left a
 * literal — it is the same three letters in French, but a literal in this table
 * is a literal whatever it spells, and the next type somebody adds would be
 * written beside it.
 */
const FIELD_TYPES: { labelKey: string; value: MetaobjectFieldType }[] = [
  { labelKey: 'metaobject.fieldType.single_line_text', value: 'single_line_text' },
  { labelKey: 'metaobject.fieldType.multi_line_text', value: 'multi_line_text' },
  { labelKey: 'metaobject.fieldType.rich_text', value: 'rich_text' },
  { labelKey: 'metaobject.fieldType.integer', value: 'integer' },
  { labelKey: 'metaobject.fieldType.decimal', value: 'decimal' },
  { labelKey: 'metaobject.fieldType.boolean', value: 'boolean' },
  { labelKey: 'metaobject.fieldType.date', value: 'date' },
  { labelKey: 'metaobject.fieldType.url', value: 'url' },
];

/**
 * The seed name of a field nobody has named yet — and the one literal on this
 * screen that is deliberately NOT a key (**B67-003**).
 *
 * `Field 3` is not chrome. It is written into the merchant's own definition and
 * saved there, and the next person to open the store reads it back as data
 * whatever language they chose. Keying it would mean a French admin seeding
 * « Champ 3 » and an English colleague reading « Champ 3 » for ever after,
 * which is the platform writing one tenant's language into another's records.
 *
 * Named as a function rather than exempted from a rule, which is the same move
 * `RichTextEditor`'s sample text made: a rule that arrives with an exemption
 * list is a rule nobody believes, so the POSITION says what the value is and no
 * rule has to be told about it. The `key` beside it is machine identity and was
 * never in question.
 */
const seedFieldName = (position: number) => `Field ${position}`;

export interface MetaobjectDefinitionDetailProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  readonly entries: readonly MetaobjectEntryDto[];
}

export function MetaobjectDefinitionDetail({
  handle,
  definition,
  entries,
}: MetaobjectDefinitionDetailProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const [fields, setFields] = useState<MetaobjectFieldDto[]>([...definition.fields]);
  const t = useTranslate();
  const [name, setName] = useState(definition.name);
  const [displayKey, setDisplayKey] = useState(definition.displayNameKey ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const locked = entries.length > 0;
  const dirty =
    name !== definition.name ||
    displayKey !== (definition.displayNameKey ?? '') ||
    JSON.stringify(fields) !== JSON.stringify(definition.fields);
  useUnsavedChanges(dirty);

  const save = () =>
    startTransition(async () => {
      const result = await saveDefinition(handle, definition.id, definition.version, {
        name,
        fields,
        displayNameKey: displayKey || null,
      });
      if (result.ok) {
        setError(null);
        router.refresh();
      } else {
        setError(result.error ?? t('state.saveFailed'));
      }
    });

  const addField = () =>
    setFields((current) => [
      ...current,
      {
        key: `field_${current.length + 1}`,
        name: seedFieldName(current.length + 1),
        type: 'single_line_text',
        // New fields start optional. The API refuses a required one while
        // entries exist, and offering it here would be offering a rejection.
        required: false,
        description: null,
      },
    ]);

  const patchField = (index: number, patch: Partial<MetaobjectFieldDto>) =>
    setFields((current) =>
      current.map((field, at) => (at === index ? { ...field, ...patch } : field)),
    );

  return (
    <Page
      title={definition.name}
      titleMetadata={<Badge>{definition.type}</Badge>}
      backAction={{
        content: t('nav.store.metaobjects'),
        onAction: () => go(`/store/${handle}/content/metaobjects`),
      }}
      primaryAction={{
        content: t('kit.save'),
        disabled: !dirty,
        loading: pending,
        onAction: save,
      }}
      secondaryActions={[
        {
          content: t('metaobject.entry.add'),
          onAction: () =>
            go(`/store/${handle}/content/metaobjects/${definition.id}/entries/new`),
        },
      ]}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {locked ? (
          <Banner tone="info" title={t(entries.length === 1 ? 'metaobject.entriesUsing.one' : 'metaobject.entriesUsing.many', { count: entries.length })}>
            <Text as="p">{t('metaobject.locked.note')}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="400">
              <TextField
                label={t('metaobjects.column.name')}
                value={name}
                autoComplete="off"
                onChange={setName}
                disabled={pending}
              />
              <Select
                label={t('metaobject.displayName')}
                /**
                 * The merchant's own field names, unchanged.
                 *
                 * `field.name` is a value they typed (or the seed above, which
                 * they then rename) and travels as a value — the catalogue
                 * translates the platform's words and never the tenant's
                 * (**B67-003**).
                 */
                options={fields.map((field) => ({ label: field.name, value: field.key }))}
                value={displayKey}
                onChange={setDisplayKey}
                disabled={pending}
                helpText={t('metaobject.displayName.help')}
              />
            </BlockStack>
          </Box>
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingSm">{t('metaobject.fields')}</Text>
              <Button size="slim" onClick={addField} disabled={pending}>
                {t('metaobject.field.add')}
              </Button>
            </InlineStack>
          </Box>

          {fields.map((field, index) => {
            const existing = definition.fields.some((entry) => entry.key === field.key);
            return (
              <Box key={field.key} padding="400" borderBlockEndWidth="025" borderColor="border">
                <BlockStack gap="300">
                  <InlineStack gap="300" blockAlign="start">
                    <Box minWidth="240px">
                      <TextField
                        label={t('metaobject.field.name')}
                        value={field.name}
                        autoComplete="off"
                        disabled={pending}
                        onChange={(value) => patchField(index, { name: value })}
                      />
                    </Box>
                    <Box minWidth="200px">
                      <TextField
                        label={t('metaobject.field.key')}
                        value={field.key}
                        autoComplete="off"
                        // Renaming a key on a saved field orphans every stored
                        // value under the old name.
                        disabled={pending || existing}
                        onChange={(value) => patchField(index, { key: value })}
                        /**
                         * `lower_snake_case` is the SHAPE the key must take, not
                         * a sentence — it stays exactly as it is in French,
                         * because the rule it states is about the characters
                         * allowed and does not change with the reader.
                         */
                        helpText={existing ? t('metaobject.field.key.fixed') : 'lower_snake_case'}
                      />
                    </Box>
                    <Box minWidth="220px">
                      <Select
                        label={t('metaobjects.column.type')}
                        options={FIELD_TYPES.map((entry) => ({
                          label: t(entry.labelKey),
                          value: entry.value,
                        }))}
                        value={field.type}
                        disabled={pending || (locked && existing)}
                        onChange={(value) =>
                          patchField(index, { type: value as MetaobjectFieldType })
                        }
                      />
                    </Box>
                  </InlineStack>

                  <Checkbox
                    label={t('metaobject.field.required')}
                    checked={field.required}
                    disabled={pending || (locked && !existing)}
                    onChange={(value) => patchField(index, { required: value })}
                  />
                </BlockStack>
              </Box>
            );
          })}
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <Text as="h2" variant="headingSm">{t('metaobject.entries')}</Text>
          </Box>

          {entries.length === 0 ? (
            <Box padding="500">
              <Text as="p" tone="subdued">{t('metaobject.entries.none')}</Text>
            </Box>
          ) : (
            entries.map((entry) => (
              <Box key={entry.id} padding="400" borderBlockEndWidth="025" borderColor="border">
                <InlineStack align="space-between" blockAlign="center">
                  <BlockStack gap="50">
                    <Button
                      variant="tertiary"
                      onClick={() =>
                        go(
                          `/store/${handle}/content/metaobjects/${definition.id}/entries/${entry.id}`,
                        )
                      }
                    >
                      {entry.displayName}
                    </Button>
                    <Text as="span" tone="subdued" variant="bodySm">{entry.handle}</Text>
                  </BlockStack>
                  <Badge tone={entry.status === 'published' ? 'success' : 'info'}>
                    {t(`metaobject.status.${entry.status}`)}
                  </Badge>
                </InlineStack>
              </Box>
            ))
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}

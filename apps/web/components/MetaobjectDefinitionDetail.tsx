'use client';

/**
 * Web · components/MetaobjectDefinitionDetail.tsx
 * A content type: the fields it has, and the entries that use them.
 *
 * The field list is deliberately conservative about editing. The API refuses to
 * change a field's type or add a required one while entries exist, so this screen says so up front rather than letting someone build a change the
 * save will reject.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { CUSTOM_FIELD_TYPES, holdsEntries, type Connection, type CustomFieldType } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Box, Button, Card, Checkbox, InlineStack, Page, Pagination, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { deleteContentType } from '../app/actions/content-types';
import { saveContentType } from '../app/actions/custom-fields';
import { attempt } from '../lib/content-attempt';
import { settingsPatch } from '../lib/content-type-form';
import type {
  MetaobjectDefinitionDto,
  MetaobjectEntryDto,
  MetaobjectFieldDto,
} from '../lib/types';
import { ConfirmDelete } from './content/ConfirmDelete';
import { ReadOnlyNote, useRefusalText, type Refusal } from './content/SaveFrame';
import { TypeSettingsCard } from './content-types/TypeSettingsCard';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';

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
  /** One page of them. */
  readonly entries: readonly MetaobjectEntryDto[];
  readonly pageInfo: Connection<unknown>['pageInfo'];
  /** How many there are on every page together. */
  readonly total: number;
  /** Whether this person may change the fields, and whether they may write entries. */
  readonly canDefine: boolean;
  readonly canAdd: boolean;
  /** Every content type here, for a field that points at an entry. */
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
}

export function MetaobjectDefinitionDetail({
  handle,
  definition,
  entries,
  pageInfo,
  total,
  contentTypes,
  canDefine,
  canAdd,
}: MetaobjectDefinitionDetailProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const [fields, setFields] = useState<MetaobjectFieldDto[]>([...definition.fields]);
  const t = useTranslate();
  const [name, setName] = useState(definition.name);
  const [displayKey, setDisplayKey] = useState(definition.displayNameKey ?? '');
  const [settings, setSettings] = useState(definition.settings);
  const [redirects, setRedirects] = useState(true);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();

  const refusalText = useRefusalText();
  const [deleting, setDeleting] = useState(false);
  const here = `/store/${handle}/content/metaobjects`;
  const fixed = pending || !canDefine;
  const locked = total > 0;
  const dirty =
    name !== definition.name ||
    displayKey !== (definition.displayNameKey ?? '') ||
    JSON.stringify(fields) !== JSON.stringify(definition.fields) ||
    JSON.stringify(settings) !== JSON.stringify(definition.settings);
  useUnsavedChanges(dirty);
  /** Said beside the setting it is about, as well as at the top. */
  const settingError = (name: string) =>
    refusal?.field === `settings.${name}` && !refusal.conflict ? refusalText(refusal) : undefined;

  const save = () =>
    startTransition(async () => {
      const result = await attempt(() =>
        saveContentType(definition, { name, fields, displayNameKey: displayKey || null, ...settingsPatch(definition.settings, settings), createRedirects: redirects }),
      );
      setRefusal(result.ok ? null : result);
      if (result.ok) router.refresh();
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
        disabled: !dirty || !canDefine,
        loading: pending,
        onAction: save,
      }}
      secondaryActions={[
        ...(canAdd
          ? [{ content: t('metaobject.entry.add'), onAction: () => go(`${here}/${definition.id}/entries/new`) }]
          : []),
        ...(canDefine ? [{ content: t('metaobject.type.delete'), onAction: () => setDeleting(true) }] : []),
      ]}
    >
      <BlockStack gap="400">
        {refusal ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{refusalText(refusal)}</Text>
          </Banner>
        ) : null}

        {canDefine ? null : <ReadOnlyNote />}
        {locked ? (
          <Banner tone="info" title={t(total === 1 ? 'metaobject.entriesUsing.one' : 'metaobject.entriesUsing.many', { count: total })}>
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
                disabled={fixed}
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
                options={fields
                  .filter(({ key, type }) => key === displayKey || !(type === 'file_reference' || holdsEntries(type)))
                  .map((field) => ({ label: field.name, value: field.key }))}
                value={displayKey}
                onChange={setDisplayKey}
                disabled={fixed}
                helpText={t('metaobject.displayName.help')}
              />
            </BlockStack>
          </Box>
        </Card>

        <TypeSettingsCard
          typeName={name}
          fields={fields}
          saved={definition.settings}
          value={settings}
          disabled={fixed}
          redirects={redirects}
          onChange={setSettings}
          onRedirects={setRedirects}
          errorFor={settingError}
        />

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingSm">{t('metaobject.fields')}</Text>
              <Button size="slim" onClick={addField} disabled={fixed}>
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
                        disabled={fixed}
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
                        disabled={fixed || existing}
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
                        options={CUSTOM_FIELD_TYPES.map((value) => ({
                          label: t(`metaobject.fieldType.${value}`),
                          value,
                        }))}
                        value={field.type}
                        disabled={fixed || (locked && existing)}
                        onChange={(value) =>
                          patchField(index, { type: value as CustomFieldType })
                        }
                      />
                    </Box>
                    {holdsEntries(field.type) ? (
                      <Box minWidth="220px">
                        <Select
                          label={t('customField.contentType')}
                          options={[
                            ...(field.contentTypeId ? [] : [{ value: '', label: t('customField.contentType.choose') }]),
                            ...contentTypes.map(({ id, name: label }) => ({ value: id, label })),
                          ]}
                          value={field.contentTypeId ?? ''}
                          disabled={fixed || (locked && existing && Boolean(field.contentTypeId))}
                          onChange={(contentTypeId) => patchField(index, { contentTypeId })}
                        />
                      </Box>
                    ) : null}
                  </InlineStack>

                  <Checkbox
                    label={t('metaobject.field.required')}
                    checked={field.required}
                    disabled={fixed || (locked && !existing)}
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
          {pageInfo.hasNextPage || pageInfo.hasPreviousPage ? (
            <Box padding="300">
              <Pagination
                hasPrevious={pageInfo.hasPreviousPage}
                hasNext={pageInfo.hasNextPage}
                onPrevious={() => go(`${here}/${definition.id}?before=${encodeURIComponent(pageInfo.startCursor ?? '')}`)}
                onNext={() => go(`${here}/${definition.id}?after=${encodeURIComponent(pageInfo.endCursor ?? '')}`)}
              />
            </Box>
          ) : null}
        </Card>
      </BlockStack>

      <ConfirmDelete
        open={deleting}
        title={t('metaobject.type.delete.title', { name: definition.name })}
        body={t(total === 0 ? 'metaobject.type.delete.none' : total === 1 ? 'metaobject.type.delete.one' : 'metaobject.type.delete.many', { count: total })}
        run={() => deleteContentType(definition.id, total)}
        onClose={() => setDeleting(false)}
        onDone={() => router.push(here)}
      />
    </Page>
  );
}

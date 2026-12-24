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
import { useRef, useState, useTransition } from 'react';

import { isListKind, pointsAt, type Connection } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Pagination, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { deleteContentType } from '../app/actions/content-types';
import { saveContentType } from '../app/actions/custom-fields';
import { attempt } from '../lib/content-attempt';
import { isSavedRow, newRow, rulePlace, savedRow, settingPlace, settingsPatch, type FieldRow } from '../lib/content-type-form';
import type { LockedReach } from '../lib/content-admin';
import type {
  MetaobjectDefinitionDto,
  MetaobjectEntryDto,
  MetaobjectFieldDto,
  ProductTranslationsDto,
} from '../lib/types';
import { ConfirmDelete } from './content/ConfirmDelete';
import { ReadOnlyNote, useRefusalText, type Refusal } from './content/SaveFrame';
import { TypeFieldRow } from './content-types/TypeFieldRow';
import { TypeSettingsCard } from './content-types/TypeSettingsCard';
import { TypeTranslations } from './content-types/TypeTranslations';
import { ErasedFields, type ErasedFieldDto } from './custom-fields/ErasedFields';
import { HiddenFields, type HiddenFieldDto } from './custom-fields/HiddenFields';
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

/** One that is to be shown on a later day is not visible yet. */
const statusOf = ({ status, publishedAt }: MetaobjectEntryDto) =>
  status === 'published' && publishedAt !== null && new Date(publishedAt).getTime() > Date.now() ? 'scheduled' : status;

export interface MetaobjectDefinitionDetailProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  /** One page of them. */
  readonly entries: readonly MetaobjectEntryDto[];
  readonly pageInfo: Connection<unknown>['pageInfo'];
  /** How many there are on every page together. */
  readonly total: number;
  /** Whether this person may change the fields, and whether they may write entries. */
  /** The live theme's templates for its list. Null when they cannot be read. */
  readonly listTemplates?: readonly string[] | null;
  readonly canDefine: boolean;
  readonly canAdd: boolean;
  /** Whether readers have entries of it, or will, and whether this person may decide what readers see. */
  readonly reach: Exclude<LockedReach, 'always'> | 'draft';
  readonly canPublish: boolean;
  /** Every content type here, for a field that points at an entry. */
  readonly contentTypes: readonly { readonly id: string; readonly name: string }[];
  /** Fields that were taken away and still hold values. */
  readonly hidden?: readonly HiddenFieldDto[];
  readonly erased?: readonly ErasedFieldDto[];
  /** Its names in the store's other languages. Null when they could not be read. */
  readonly translations?: ProductTranslationsDto | null;
}

export function MetaobjectDefinitionDetail({
  handle,
  definition,
  entries,
  pageInfo,
  total,
  contentTypes,
  hidden = [],
  erased = [],
  translations = null,
  listTemplates = null,
  canDefine,
  canAdd,
  reach,
  canPublish,
}: MetaobjectDefinitionDetailProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const [rows, setRows] = useState<readonly FieldRow[]>(() => definition.fields.map(savedRow));
  const fields = rows.map(({ field }) => field);
  /** How many fields were added here, so that each row keeps its identity while its key is typed. */
  const made = useRef(0);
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
  /** What readers see of it stays as it is. A type with live entries has no draft, so it is `always`. */
  const held = canDefine && !canPublish && reach !== 'draft' ? (reach === 'live' ? 'always' : reach) : null;
  const fixedForReaders = fixed || held !== null;
  const dirty =
    name !== definition.name ||
    displayKey !== (definition.displayNameKey ?? '') ||
    JSON.stringify(fields) !== JSON.stringify(definition.fields) ||
    JSON.stringify(settings) !== JSON.stringify(definition.settings);
  useUnsavedChanges(dirty);
  /** Said beside what it is about, as well as at the top. */
  const errorAt = (place: string) => (refusal?.field === place && !refusal.conflict ? refusalText(refusal) : undefined);
  /** Saved fields that will be gone from the form once this is saved. */
  const removed = definition.fields.filter(({ key }) => !rows.some((one) => isSavedRow(one, key)));

  const save = () =>
    startTransition(async () => {
      const result = await attempt(() =>
        saveContentType(definition, { name, fields, displayNameKey: displayKey || null, ...settingsPatch(definition.settings, settings), createRedirects: redirects }),
      );
      setRefusal(result.ok ? null : result);
      if (!result.ok || !result.data) return;
      // Rules come back as they were read, so what is on the screen is what is stored.
      setRows(result.data.fields.map(savedRow));
      setSettings(result.data.settings);
      setRedirects(true);
      setDisplayKey(result.data.displayNameKey ?? '');
      router.refresh();
    });

  const addField = () => {
    // Counting is not enough once fields can be taken away: `field_3` may still be there.
    const taken = new Set([...fields, ...definition.fields, ...definition.hiddenFields].map(({ key }) => key));
    let at = fields.length + 1;
    while (taken.has(`field_${at}`)) at += 1;
    setRows((current) => [
      ...current,
      {
        ...newRow((made.current += 1)),
        field: {
          key: `field_${at}`,
          name: seedFieldName(at),
          type: 'single_line_text',
          // New fields start optional. The API refuses a required one while
          // entries exist, and offering it here would be offering a rejection.
          required: false,
          description: null,
        },
      },
    ]);
  };
  const putBack = (field: MetaobjectFieldDto) => setRows((current) => [...current, savedRow(field)]);
  const patchField = (row: string, patch: Partial<MetaobjectFieldDto>) =>
    setRows((current) => current.map((one) => (one.row === row ? { ...one, field: { ...one.field, ...patch } } : one)));
  const move = (from: number, to: number) =>
    setRows((current) => {
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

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
        { content: t('fieldList.open'), onAction: () => go(`${here}/${definition.id}/entries`) },
        ...(canAdd
          ? [{ content: t('metaobject.entry.add'), onAction: () => go(`${here}/${definition.id}/entries/new`) }]
          : []),
        ...(canDefine ? [{ content: t('metaobject.type.delete'), disabled: held !== null, onAction: () => setDeleting(true) }] : []),
      ]}
    >
      <BlockStack gap="400">
        {refusal ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{refusalText(refusal)}</Text>
          </Banner>
        ) : null}

        {canDefine ? null : <ReadOnlyNote />}
        {held ? (
          <Banner tone="info" title={t('contentType.held.title')}>
            <Text as="p">{t(`content.live.${held}`)}</Text>
            <Text as="p">{t('contentType.held.still')}</Text>
          </Banner>
        ) : null}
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
                disabled={fixedForReaders}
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
                  .filter(({ key, type }) => key === displayKey || !(pointsAt(type) !== null || isListKind(type)))
                  .map((field) => ({ label: field.name, value: field.key }))}
                value={displayKey}
                onChange={setDisplayKey}
                disabled={fixedForReaders}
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
          disabled={fixedForReaders}
          redirects={redirects}
          listTemplates={listTemplates}
          onChange={setSettings}
          onRedirects={setRedirects}
          errorFor={(setting) => errorAt(settingPlace(setting))}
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

          {removed.map((field) => (
            <Box key={field.key} padding="300" borderBlockEndWidth="025" borderColor="border">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <Text as="span">{t('contentType.field.removed', { name: field.name })}</Text>
                <Button size="slim" disabled={fixed} accessibilityLabel={t('hiddenField.back.named', { name: field.name })} onClick={() => putBack(field)}>
                  {t('hiddenField.back')}
                </Button>
              </InlineStack>
            </Box>
          ))}
          {rows.map(({ row, saved, field }, index) => (
            <TypeFieldRow
              key={row}
              field={field}
              saved={saved}
              locked={locked}
              held={held !== null}
              shown={definition.fields.some(({ key }) => isSavedRow({ row, saved, field }, key))}
              disabled={fixed}
              first={index === 0}
              last={index === rows.length - 1}
              contentTypes={contentTypes}
              onChange={(patch) => patchField(row, patch)}
              onMove={(by) => move(index, index + by)}
              onRemove={() => setRows((current) => current.filter((one) => one.row !== row))}
              errorFor={(rule) => errorAt(rulePlace(field.key, rule))}
            />
          ))}
        </Card>

        {canDefine ? (
          <HiddenFields
            from={{ contentTypeId: definition.id }}
            fields={hidden.filter(({ key }) => !fields.some((field) => field.key === key))}
            disabled={pending}
            held={held !== null}
            onBringBack={(key) => {
              const field = definition.hiddenFields.find((one) => one.key === key);
              if (field) putBack(field);
            }}
          />
        ) : null}
        <ErasedFields erased={erased} />
        {definition.settings.translatable && translations ? (
          <TypeTranslations definition={definition} translations={translations} readOnly={!canDefine || held !== null} />
        ) : null}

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
                  <Badge tone={statusOf(entry) === 'published' ? 'success' : 'info'}>
                    {t(`metaobject.status.${statusOf(entry)}`)}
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

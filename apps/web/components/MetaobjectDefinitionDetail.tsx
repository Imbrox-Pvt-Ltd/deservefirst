'use client';

/**
 * Web · components/MetaobjectDefinitionDetail.tsx
 * A content type: the fields it has, and what it does. Its entries are a list of their own.
 *
 * The field list is deliberately conservative about editing. The API refuses to
 * change a field's type or add a required one while entries exist, so this screen says so up front rather than letting someone build a change the
 * save will reject.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

import { storePaths } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, TextField, toast, useTranslate } from '@deservefirst/ui';

import { deleteContentType } from '../app/actions/content-types';
import { saveContentType } from '../app/actions/custom-fields';
import { attempt } from '../lib/content-attempt';
import { followKey, followKeys, isSavedRow, newRow, rulePlace, savedRow, settingPlace, settingsPatch, type FieldRow } from '../lib/content-type-form';
import type { LockedReach } from '../lib/content-admin';
import type {
  MetaobjectDefinitionDto,
  MetaobjectFieldDto,
  ProductTranslationsDto,
} from '../lib/types';
import { ConfirmDelete } from './content/ConfirmDelete';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { TypeFields } from './content-types/TypeFields';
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

export interface MetaobjectDefinitionDetailProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  /** How many entries there are. */
  readonly total: number;
  /** The live theme's templates for its list. Null when they cannot be read. */
  readonly listTemplates?: readonly string[] | null;
  /** Whether this person may change the type. */
  readonly canDefine: boolean;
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
  total,
  contentTypes,
  hidden = [],
  erased = [],
  translations = null,
  listTemplates = null,
  canDefine,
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
  const [description, setDescription] = useState(definition.description ?? '');
  const [displayKey, setDisplayKey] = useState(definition.displayNameKey ?? '');
  const [settings, setSettings] = useState(definition.settings);
  const [redirects, setRedirects] = useState(true);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();

  const refusalText = useRefusalText();
  const [deleting, setDeleting] = useState(false);
  const list = storePaths.metaobjects(handle);
  const entries = storePaths.metaobjectEntries(handle, definition.type);
  const fixed = pending || !canDefine;
  const locked = total > 0;
  /** What readers see of it stays as it is. A type with live entries has no draft, so it is `always`. */
  const held = canDefine && !canPublish && reach !== 'draft' ? (reach === 'live' ? 'always' : reach) : null;
  const fixedForReaders = fixed || held !== null;
  const dirty =
    name !== definition.name ||
    description !== (definition.description ?? '') ||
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
        saveContentType(definition, {
          name, fields, ...(description === (definition.description ?? '') ? {} : { description: description.trim() || null }),
          displayNameKey: displayKey || null, ...settingsPatch(definition.settings, settings), createRedirects: redirects,
        }),
      );
      setRefusal(result.ok ? null : result);
      if (!result.ok || !result.data) return;
      toast(t('state.saved'));
      // Rules come back as they were read, so what is on the screen is what is stored.
      setRows(result.data.fields.map(savedRow));
      setSettings(result.data.settings);
      setDescription(result.data.description ?? '');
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
  /** What names a field by its key keeps naming it when the key is typed. */
  const change = (next: readonly FieldRow[]) => {
    setRows(next);
    setDisplayKey(followKey(displayKey, rows, next) ?? '');
    setSettings(followKeys(settings, rows, next));
  };
  const patchField = (row: string, patch: Partial<MetaobjectFieldDto>) =>
    change(rows.map((one) => (one.row === row ? { ...one, field: { ...one.field, ...patch } } : one)));
  const move = (from: number, to: number) =>
    setRows((current) => {
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const discard = () => {
    setRows(definition.fields.map(savedRow));
    setName(definition.name);
    setDescription(definition.description ?? '');
    setDisplayKey(definition.displayNameKey ?? '');
    setSettings(definition.settings);
    setRedirects(true);
    setRefusal(null);
  };

  return (
    <Page
      title={definition.name}
      narrowWidth
      titleMetadata={<Badge>{definition.type}</Badge>}
      backAction={{ content: t('nav.store.metaobjects'), onAction: () => go(list) }}
      secondaryActions={[{ content: t('fieldList.open'), onAction: () => go(entries) }]}
      moreActions={canDefine
        ? [{ content: t('metaobject.type.delete'), destructive: true, icon: 'delete', disabled: held !== null, onAction: () => setDeleting(true) }]
        : []}
    >
      <SaveFrame
        dirty={dirty && canDefine}
        saving={pending}
        refusal={refusal}
        readOnly={!canDefine}
        onSave={save}
        onDiscard={discard}
        onReload={() => {
          discard();
          setTimeout(() => window.location.reload());
        }}
      >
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
          <BlockStack gap="400">
            <TextField
              label={t('metaobjects.column.name')}
              value={name}
              maxLength={255}
              autoComplete="off"
              onChange={setName}
              disabled={fixedForReaders}
            />
            <TextField
              label={t('metaobjects.column.description')}
              helpText={t('contentType.description.help')}
              value={description}
              multiline={2}
              autoComplete="off"
              error={errorAt('description')}
              onChange={setDescription}
              disabled={fixed}
            />
          </BlockStack>
        </Card>

        <TypeFields
          rows={rows}
          locked={locked}
          held={held !== null}
          isShown={(row) => definition.fields.some(({ key }) => isSavedRow(row, key))}
          disabled={fixed}
          contentTypes={contentTypes}
          onAdd={addField}
          onChange={patchField}
          onMove={move}
          onRemove={(row) => change(rows.filter((one) => one.row !== row))}
          errorFor={(key, rule) => errorAt(rulePlace(key, rule))}
        >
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
        </TypeFields>

        <TypeSettingsCard
          typeName={name}
          fields={fields}
          saved={definition.settings}
          value={settings}
          displayKey={displayKey}
          disabled={fixedForReaders}
          redirects={redirects}
          listTemplates={listTemplates}
          onChange={setSettings}
          onDisplayKey={setDisplayKey}
          onRedirects={setRedirects}
          errorFor={(setting) => errorAt(settingPlace(setting))}
        />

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
      </SaveFrame>

      <ConfirmDelete
        open={deleting}
        title={t('metaobject.type.delete.title', { name: definition.name })}
        body={t(total === 0 ? 'metaobject.type.delete.none' : total === 1 ? 'metaobject.type.delete.one' : 'metaobject.type.delete.many', { count: total })}
        run={() => deleteContentType(definition.id, total)}
        onClose={() => setDeleting(false)}
        onDone={() => router.push(list)}
      />
    </Page>
  );
}

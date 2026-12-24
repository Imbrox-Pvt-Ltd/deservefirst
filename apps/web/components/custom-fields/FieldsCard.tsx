'use client';

/**
 * Web · components/custom-fields/FieldsCard.tsx
 * The store's own fields on a post, a page or a blog.
 *
 * Part of the editor's one form: its Save sends them, its Discard puts them
 * back. Without fields only somebody who may add them sees it. When they could
 * not be read the card says so, since an empty form would look like lost work.
 * Layer: web.
 */

import { useMemo, useState } from 'react';

import { settingsPaths, type FieldOwner } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { readFieldForm } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import {
  fieldLines, fieldName, withField, type EntryChoice, type FieldFormData, type FieldValues, type FileChoice,
} from '../../lib/custom-field-form';
import { namesToCome, valuePart } from '../../lib/entry-draft';
import { useStoreTime } from '../StoreTime';
import { UnreadPart } from '../UnreadPart';
import { FieldInput } from './FieldInput';

/** Null when the fields could not be read; undefined from a caller that has none. */
export type FieldData = FieldFormData | null | undefined;

const byId = <T extends { readonly id: string }>(list: readonly T[]) => new Map(list.map((item) => [item.id, item]));

/** What an editor keeps beside its form: the definitions, and names for what they point at. */
/** `id`: the record's, or nothing for a new one. */
export function useFieldData(owner: FieldOwner, given: FieldData, id?: string) {
  const t = useTranslate();
  const [data, setData] = useState<FieldData>(given);
  const [kept, setKept] = useState<readonly string[]>([]);
  const moment = useStoreTime();
  /** Whether something put back is still waiting for its name. */
  const [unnamed, setUnnamed] = useState(false);
  const read = async (id: string) => {
    const result = await attempt(() => readFieldForm(owner, id));
    if (result.data) setData(result.data);
  };
  return {
    owner,
    data,
    kept,
    /** Asks for the fields a screen opened without. */
    readAgain: () => readFieldForm(owner, id),
    take: (next: FieldFormData) => setData(next),
    picked: ({ entry, file }: { entry?: EntryChoice; file?: FileChoice }) =>
      setData((current) =>
        current
          ? {
              ...current,
              entries: entry ? [...current.entries.filter(({ id }) => id !== entry.id), entry] : current.entries,
              files: file ? [...current.files.filter(({ id }) => id !== file.id), file] : current.files,
            }
          : current,
      ),
    /** After a restore: names for what came back, and the fields that did not. */
    restored: async (id: string, fieldsKept: readonly string[] = []) => {
      setKept(fieldsKept);
      await read(id);
    },
    /** Text put back from this device holds ids alone; the names are read after the next save. */
    putBack: (values: FieldValues) => {
      if (!data) return;
      const known = new Set([...data.entries, ...(data.records ?? []), ...data.files].map(({ id }) => id));
      const toCome = namesToCome(
        data.definitions.map((field) => ({ key: fieldName(field), type: field.type })),
        Object.fromEntries(Object.entries(values).map(([name, value]) => [valuePart(name), value])),
        (id) => known.has(id),
        t('customField.entry.nameToCome'),
      );
      if (toCome.entries.length + toCome.files.length === 0) return;
      setUnnamed(true);
      setData({ ...data, entries: [...data.entries, ...toCome.entries], files: [...data.files, ...toCome.files] });
    },
    saved: (id: string) => {
      setKept([]);
      if (!unnamed) return;
      setUnnamed(false);
      void read(id);
    },
    lines: (values: FieldValues | undefined) =>
      fieldLines(data, values, {
        yes: t('customField.yes'), no: t('customField.no'), missing: t('customField.entry.gone'),
        moment: (iso) => moment(iso, { withTime: true }),
      }),
  };
}

export function FieldsCard({
  handle,
  fields,
  value,
  disabled,
  onChange,
  errorFor,
  held = false,
  mayDefine = false,
}: {
  readonly handle: string;
  readonly fields: ReturnType<typeof useFieldData>;
  readonly value: FieldValues;
  readonly disabled: boolean;
  onChange(value: FieldValues): void;
  errorFor(field: string): string | undefined;
  /** Text for this form is kept on the device, and waits for the fields. */
  readonly held?: boolean;
  /** Whether this person may add fields, and so is shown where. */
  readonly mayDefine?: boolean;
}) {
  const t = useTranslate();
  const { data, kept, picked } = fields;
  const entries = useMemo(() => byId([...(data?.records ?? []), ...(data?.entries ?? [])]), [data]);
  const [all, setAll] = useState(false);
  const files = useMemo(() => byId(data?.files ?? []), [data]);
  if (data === undefined || (data?.definitions.length === 0 && !mayDefine)) return null;
  if (data === null) {
    return <UnreadPart title={t('customField.title')} kept={held} read={fields.readAgain} onRead={fields.take} />;
  }
  const definitions = data.definitions;
  const pinned = definitions.filter((field) => field.pinned);
  // A refusal beside a field nobody can see would be no refusal at all.
  const open = all || pinned.length === 0 || definitions.some((field) => !field.pinned && errorFor(`fields.${fieldName(field)}`));
  const more = definitions.length - pinned.length;

  return (
    <Card>
      <BlockStack gap="400">
        <Text as="h2" variant="headingSm">{t('customField.title')}</Text>
        {kept.length > 0 ? (
          <Banner tone="warning" title={t('customField.kept.title')}>
            <Text as="p">{t('customField.kept.body', { fields: kept.join(', ') })}</Text>
          </Banner>
        ) : null}
        {(open ? [...pinned, ...definitions.filter((field) => !field.pinned)] : pinned).map((field) => {
          const name = fieldName(field);
          return (
            <div key={field.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
              <div style={{ flex: '1 1 160px', minWidth: 0 }} aria-hidden>
                <Text as="span" fontWeight="medium" breakWord>{field.name}</Text>
              </div>
              <div style={{ flex: '3 1 260px', minWidth: 0 }}>
                <FieldInput
                  handle={handle}
                  field={field}
                  labelHidden
                  value={value[name]}
                  entries={entries}
                  files={files}
                  disabled={disabled}
                  error={errorFor(`fields.${name}`)}
                  onPicked={picked}
                  onChange={(next) => onChange(withField(value, name, next))}
                />
              </div>
            </div>
          );
        })}
        {definitions.length === 0 ? <Text as="p" tone="subdued">{t('customField.none')}</Text> : null}
        <InlineStack gap="200">
          {more > 0 && !open ? (
            <Button size="slim" onClick={() => setAll(true)}>
              {t(more === 1 ? 'customField.more.one' : 'customField.more.many', { count: more })}
            </Button>
          ) : null}
          {mayDefine ? (
            <Button size="slim" external url={settingsPaths.createMetafieldDefinition(handle, fields.owner)}>
              {t('customField.addDefinition')}
            </Button>
          ) : null}
        </InlineStack>
      </BlockStack>
    </Card>
  );
}

'use client';

/**
 * Web · components/custom-fields/FieldsCard.tsx
 * The store's own fields on a post, a page or a blog.
 *
 * Part of the editor's one form: its Save sends them, its Discard puts them
 * back. A store that has defined none sees nothing here. When the fields could
 * not be read the card says so, since an empty form would look like lost work.
 * Layer: web.
 */

import { useMemo, useState } from 'react';

import type { FieldOwner } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, Card, Text, useTranslate } from '@deservefirst/ui';

import { readFieldForm } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import {
  fieldLines, fieldName, withField, type EntryChoice, type FieldFormData, type FieldValues, type FileChoice,
} from '../../lib/custom-field-form';
import { useStoreTime } from '../StoreTime';
import { FieldInput } from './FieldInput';

/** Null when the fields could not be read; undefined from a caller that has none. */
export type FieldData = FieldFormData | null | undefined;

const byId = <T extends { readonly id: string }>(list: readonly T[]) => new Map(list.map((item) => [item.id, item]));

/** What an editor keeps beside its form: the definitions, and names for what they point at. */
export function useFieldData(owner: FieldOwner, given: FieldData) {
  const t = useTranslate();
  const [data, setData] = useState<FieldData>(given);
  const [kept, setKept] = useState<readonly string[]>([]);
  const moment = useStoreTime();
  return {
    data,
    kept,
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
      const result = await attempt(() => readFieldForm(owner, id));
      if (result.data) setData(result.data);
    },
    saved: () => setKept([]),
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
}: {
  readonly handle: string;
  readonly fields: ReturnType<typeof useFieldData>;
  readonly value: FieldValues;
  readonly disabled: boolean;
  onChange(value: FieldValues): void;
  errorFor(field: string): string | undefined;
}) {
  const t = useTranslate();
  const { data, kept, picked } = fields;
  const entries = useMemo(() => byId([...(data?.records ?? []), ...(data?.entries ?? [])]), [data]);
  const [all, setAll] = useState(false);
  const files = useMemo(() => byId(data?.files ?? []), [data]);
  if (data === undefined || data?.definitions.length === 0) return null;
  const definitions = data?.definitions ?? [];
  const pinned = definitions.filter((field) => field.pinned);
  // A refusal beside a field nobody can see would be no refusal at all.
  const open = all || pinned.length === 0 || definitions.some((field) => !field.pinned && errorFor(`fields.${fieldName(field)}`));
  const more = definitions.length - pinned.length;

  return (
    <Card>
      <BlockStack gap="400">
        <Text as="h2" variant="headingSm">{t('customField.title')}</Text>
        {data === null ? <Text as="p">{t('customField.unread.record')}</Text> : null}
        {kept.length > 0 ? (
          <Banner tone="warning" title={t('customField.kept.title')}>
            <Text as="p">{t('customField.kept.body', { fields: kept.join(', ') })}</Text>
          </Banner>
        ) : null}
        {(open ? [...pinned, ...definitions.filter((field) => !field.pinned)] : pinned).map((field) => {
          const name = fieldName(field);
          return (
            <FieldInput
              key={field.id}
              handle={handle}
              field={field}
              value={value[name]}
              entries={entries}
              files={files}
              disabled={disabled}
              error={errorFor(`fields.${name}`)}
              onPicked={picked}
              onChange={(next) => onChange(withField(value, name, next))}
            />
          );
        })}
        {more > 0 && !open ? (
          <div>
            <Button size="slim" onClick={() => setAll(true)}>
              {t(more === 1 ? 'customField.more.one' : 'customField.more.many', { count: more })}
            </Button>
          </div>
        ) : null}
      </BlockStack>
    </Card>
  );
}

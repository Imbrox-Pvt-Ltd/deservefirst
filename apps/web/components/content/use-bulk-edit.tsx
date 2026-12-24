'use client';

/**
 * Web · components/content/use-bulk-edit.tsx
 * What a selection of entries, posts or pages can have done to it at once.
 *
 * Each record is changed or refused by itself, so the answer names the ones
 * that were not, with the reason.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';

import type { CustomFieldType } from '@deservefirst/contracts';
import { Banner, BlockStack, Modal, Select, Text, toast, useTranslate, type BulkAction } from '@deservefirst/ui';

import { bulkEdit, type BulkEditRequest } from '../../app/actions/bulk-edit';
import type { ContentRights } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import type { EntryChoice, FileChoice } from '../../lib/custom-field-form';
import { FieldInput } from '../custom-fields/FieldInput';
import { useRefusalText } from './SaveFrame';

/** A field as a bulk edit names it: an entry's key, or `namespace.key`. */
export interface EditableField {
  readonly name: string;
  readonly label: string;
  readonly type: CustomFieldType;
  readonly description: string | null;
  readonly contentTypeId: string | null;
}

type Row = { readonly id: string; readonly version: number };
type Note = { readonly tone: 'warning' | 'critical'; readonly text: string; readonly details: readonly string[] };

export function useBulkEdit<T extends Row>({ kind, handle, rows, fields, rights, nameOf }: {
  readonly kind: BulkEditRequest['kind'];
  readonly handle: string;
  readonly rows: readonly T[];
  readonly fields: readonly EditableField[];
  readonly rights: ContentRights;
  readonly nameOf: (row: T) => string;
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<{ action: 'set' | 'delete'; ids: readonly string[] } | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  /** Changing it starts the list again with nothing ticked. */
  const [round, setRound] = useState(0);

  const run = (edit: Pick<BulkEditRequest, 'action' | 'field' | 'value'>, ids: readonly string[]) =>
    startTransition(async () => {
      const items = rows.filter((row) => ids.includes(row.id)).map(({ id, version }) => ({ id, version }));
      const result = await attempt(() => bulkEdit({ kind, ...edit, items }));
      setAsking(null);
      if (!result.ok || !result.data) {
        setNote({ tone: 'critical', text: refusalText(result), details: [] });
        return;
      }
      const { succeeded, failed } = result.data;
      const details = failed.map(({ id, reason, message, params }) => {
        const row = rows.find((candidate) => candidate.id === id);
        return t('kit.about', { name: row ? nameOf(row) : id, value: reason ? t(reason, params) : message });
      });
      const counts = { done: succeeded.length, failed: failed.length };
      if (failed.length === 0) toast(t('cms.bulk.done', counts));
      setNote(failed.length === 0 ? null : {
        tone: succeeded.length === 0 ? 'critical' : 'warning', text: t('cms.bulk.partial', counts), details,
      });
      setRound((current) => current + 1);
      router.refresh();
    });

  const when = (allowed: boolean, action: BulkAction): readonly BulkAction[] => (allowed ? [action] : []);
  const chosen = (act: (ids: readonly string[]) => void) => (ids: readonly string[]) => {
    if (ids.length > 0) act(ids);
  };

  const dialogs: ReactNode = (
    <>
      {asking?.action === 'set' ? (
        <SetField
          handle={handle}
          fields={fields}
          count={asking.ids.length}
          pending={pending}
          onClose={() => setAsking(null)}
          onSet={(field, value) => run({ action: 'set', field, value }, asking.ids)}
        />
      ) : null}
      <Modal
        open={asking?.action === 'delete'}
        destructive
        title={t('cms.bulk.delete.title', { count: asking?.ids.length ?? 0 })}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('cms.delete.confirm'),
          loading: pending,
          disabled: pending,
          onAction: () => asking && run({ action: 'delete' }, asking.ids),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        <Text as="p">{t('cms.bulk.delete.body')}</Text>
      </Modal>
    </>
  );

  return {
    round,
    dialogs,
    setField: when(rights.manage && fields.length > 0, {
      id: 'set', label: t('bulkEdit.set'), onAction: chosen((ids) => setAsking({ action: 'set', ids })),
    }),
    publish: when(rights.publish, { id: 'publish', label: t(kind === 'entry' ? 'cms.bulk.active' : 'cms.bulk.visible'), onAction: chosen((ids) => run({ action: 'publish' }, ids)) }),
    hide: when(rights.publish, { id: 'hide', label: t(kind === 'entry' ? 'cms.bulk.draft' : 'cms.bulk.hidden'), onAction: chosen((ids) => run({ action: 'hide' }, ids)) }),
    remove: when(rights.manage, {
      id: 'delete', label: t('cms.bulk.delete'), destructive: true, onAction: chosen((ids) => setAsking({ action: 'delete', ids })),
    }),
    note: (
      <div role="status" style={note ? { padding: '16px 16px 0' } : undefined}>
        {note ? (
          <Banner tone={note.tone} title={note.text} onDismiss={() => setNote(null)}>
            {note.details.map((line) => <Text key={line} as="p">{line}</Text>)}
          </Banner>
        ) : null}
      </div>
    ),
  };
}

function SetField({ handle, fields, count, pending, onClose, onSet }: {
  readonly handle: string;
  readonly fields: readonly EditableField[];
  readonly count: number;
  readonly pending: boolean;
  onClose(): void;
  onSet(field: string, value: unknown): void;
}) {
  const t = useTranslate();
  const [field, setField] = useState(fields[0]!);
  const [value, setValue] = useState<unknown>(null);
  const [entries, setEntries] = useState<ReadonlyMap<string, EntryChoice>>(new Map());
  const [files, setFiles] = useState<ReadonlyMap<string, FileChoice>>(new Map());
  const empty = value === null || value === '' || (Array.isArray(value) && value.length === 0);

  return (
    <Modal
      open
      title={t('bulkEdit.set.title', { count })}
      onClose={onClose}
      primaryAction={{
        content: t(empty ? 'bulkEdit.set.clear' : 'cms.bulk.apply'),
        loading: pending,
        disabled: pending,
        onAction: () => onSet(field.name, empty ? null : value),
      }}
      secondaryAction={{ content: t('cms.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        <Select
          label={t('fieldList.field')}
          value={field.name}
          disabled={pending}
          options={fields.map(({ name, label }) => ({ value: name, label }))}
          onChange={(name) => {
            setField(fields.find((candidate) => candidate.name === name)!);
            setValue(null);
          }}
        />
        <FieldInput
          key={field.name}
          handle={handle}
          field={{ ...field, name: field.label }}
          value={value}
          entries={entries}
          files={files}
          disabled={pending}
          onChange={setValue}
          onPicked={({ entry, file }) => {
            if (entry) setEntries((known) => new Map(known).set(entry.id, entry));
            if (file) setFiles((known) => new Map(known).set(file.id, file));
          }}
        />
        <Text as="p" tone="subdued" variant="bodySm">{t('bulkEdit.set.help')}</Text>
      </BlockStack>
    </Modal>
  );
}

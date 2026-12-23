'use client';

/**
 * Web · components/MetaobjectEntryForm.tsx
 * The form for one entry, generated from its definition.
 *
 * There is no per-type form and there cannot be one: the types are invented by
 * merchants at runtime. This renders whatever the definition declares, which is
 * the whole point of storing definitions as data (§17.4) — a new content type
 * gets a working editor without anyone shipping code.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, Checkbox, Page, Text, TextField, useTranslate } from '@deservefirst/ui';

import { saveEntry, type ActionResult } from '../app/actions/content';
import { saveLongText } from '../lib/save-long-text';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto, MetaobjectFieldDto } from '../lib/types';
import { useDeviceDraft } from './platform/DeviceDraft';
import { useGuardedPush } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface MetaobjectEntryFormProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  /** Absent when creating. */
  readonly entry?: MetaobjectEntryDto;
}

export function MetaobjectEntryForm({ handle, definition, entry }: MetaobjectEntryFormProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const stored = Object.fromEntries(
    definition.fields.map((field) => [field.key, entry?.values[field.key] ?? defaultFor(field)]),
  );
  const [values, setValues] = useState<Record<string, unknown>>(stored);
  const form = useMemo(
    () => Object.fromEntries(definition.fields.map((field) => [field.key, values[field.key] ?? ''])),
    [definition.fields, values],
  );
  const { offer, forget } = useDeviceDraft<Record<string, unknown>>({
    kind: 'entry',
    // A new entry has no id, and its text is only right for its own type.
    record: entry?.id ?? `new ${definition.id}`,
    base: stored,
    form,
    onRestore: (fields) => setValues((current) => ({ ...current, ...fields })),
  });
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();
  const [conflict, setConflict] = useState(false);
  const [pending, startTransition] = useFormWork(setError);

  const backPath = `/store/${handle}/content/metaobjects/${definition.id}`;

  const submit = () =>
    startTransition(async () => {
      const result: ActionResult<MetaobjectEntryDto> = entry
        ? await saveLongText(handle, 'entry', definition.id, entry.id, entry.version, { values })
        : await saveLongText(handle, 'createEntry', definition.id, values);

      if (result.ok) {
        forget();
        setError(null);
        setConflict(false);
        router.push(entry ? backPath : `${backPath}/entries/${result.data?.id}`);
        router.refresh();
        return;
      }
      setError(result.reason ? t(result.reason, result.params) : (result.error ?? t('state.saveFailed')));
      setConflict(Boolean(result.conflict));
    });

  const toggleStatus = () =>
    entry &&
    startTransition(async () => {
      const result = await saveEntry(handle, definition.id, entry.id, entry.version, {
        status: entry.status === 'published' ? 'draft' : 'published',
      });
      if (result.ok) router.refresh();
      else setError(result.error ?? t('state.saveFailed'));
    });

  return (
    <Page
      title={entry ? entry.displayName : t('page.newOfType', { name: definition.name.toLowerCase() })}
      titleMetadata={
        entry ? (
          <Badge tone={entry.status === 'published' ? 'success' : 'info'}>
            {t(`metaobject.status.${entry.status}`)}
          </Badge>
        ) : undefined
      }
      backAction={{ content: definition.name, onAction: () => go(backPath) }}
      primaryAction={{ content: t(entry ? 'kit.save' : 'metaobject.entry.create'), loading: pending, onAction: submit }}
      secondaryActions={
        entry
          ? [{ content: t(entry.status === 'published' ? 'metaobject.entry.unpublish' : 'metaobject.entry.publish'), onAction: toggleStatus }]
          : []
      }
    >
      <BlockStack gap="400">
        {offer}
        {error ? (
          <Banner
            tone={conflict ? 'warning' : 'critical'}
            title={conflict ? t('banner.metaobject.conflict') : t('state.saveFailed')}
          >
            <Text as="p">{error}</Text>
            {conflict ? (
              <Box paddingBlockStart="200">
                <Button onClick={() => router.refresh()}>{t('page.reload')}</Button>
              </Box>
            ) : null}
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="400">
              {definition.fields.map((field) => (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={values[field.key]}
                  disabled={pending}
                  onChange={(value) =>
                    setValues((current) => ({ ...current, [field.key]: value }))
                  }
                />
              ))}
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}

function FieldInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: MetaobjectFieldDto;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const t = useTranslate();
  const label = field.required ? t('field.required', { label: field.name }) : field.name;
  const help = field.description ?? undefined;

  if (field.type === 'boolean') {
    return (
      <Checkbox
        label={label}
        helpText={help}
        checked={value === true}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (field.type === 'multi_line_text' || field.type === 'rich_text') {
    return (
      <TextField
        label={label}
        helpText={help}
        value={String(value ?? '')}
        multiline={6}
        autoComplete="off"
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  const numeric = field.type === 'integer' || field.type === 'decimal';

  return (
    <TextField
      label={label}
      helpText={help}
      type={numeric ? 'number' : field.type === 'date' ? 'date' : 'text'}
      value={String(value ?? '')}
      autoComplete="off"
      disabled={disabled}
      onChange={(next) => {
        // Numbers cross the wire as numbers: the API validates integer and
        // decimal by type, so sending "12" as a string fails validation with a
        // message about the value not being a number, which reads as nonsense
        // next to a field showing 12.
        if (!numeric) return onChange(next);
        if (next.trim() === '') return onChange(null);
        const parsed = Number(next);
        onChange(Number.isNaN(parsed) ? next : parsed);
      }}
    />
  );
}

/** An empty value of the right shape, so the first render is not "undefined". */
function defaultFor(field: MetaobjectFieldDto): unknown {
  if (field.type === 'boolean') return false;
  return '';
}

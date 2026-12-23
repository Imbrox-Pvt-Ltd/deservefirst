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
import { useMemo, useState, useTransition } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, Modal, Page, Text, useTranslate } from '@deservefirst/ui';

import { saveEntryForm } from '../app/actions/custom-fields';
import { attempt } from '../lib/content-attempt';
import { fieldForm, withField, type EntryChoice, type FieldValues, type FileChoice } from '../lib/custom-field-form';
import { saveLongText } from '../lib/save-long-text';
import type { FileUsageDto } from '../lib/media';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../lib/types';
import { useRefusalText, type Refusal } from './content/SaveFrame';
import { FieldInput } from './custom-fields/FieldInput';
import { UsageList } from './FileParts';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';

export interface MetaobjectEntryFormProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  /** Absent when creating. */
  readonly entry?: MetaobjectEntryDto;
  /** What points at this entry. Null when it could not be read. */
  readonly usedIn?: readonly FileUsageDto[] | null;
  /** Names for the entries and files it points at. */
  readonly entries?: readonly EntryChoice[];
  readonly files?: readonly FileChoice[];
}

const byId = <T extends { readonly id: string }>(list: readonly T[]) => new Map(list.map((item) => [item.id, item]));
const NONE: readonly never[] = [];

export function MetaobjectEntryForm({ handle, definition, entry, usedIn = null, entries = NONE, files = NONE }: MetaobjectEntryFormProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const stored = useMemo(() => fieldForm(entry?.values), [entry]);
  const [values, setValues] = useState<FieldValues>(stored);
  const [picked, setPicked] = useState<{ entries: readonly EntryChoice[]; files: readonly FileChoice[] }>({ entries: [], files: [] });
  const entryNames = useMemo(() => byId([...entries, ...picked.entries]), [entries, picked]);
  const fileNames = useMemo(() => byId([...files, ...picked.files]), [files, picked]);
  useUnsavedChanges(JSON.stringify(values) !== JSON.stringify(stored));
  const t = useTranslate();
  const refusalText = useRefusalText();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();
  const [takingDown, setTakingDown] = useState(false);

  const backPath = `/store/${handle}/content/metaobjects/${definition.id}`;

  const target = entry ? { id: entry.id, version: entry.version } : null;
  const submit = () =>
    startTransition(async () => {
      const result = await attempt(() =>
        saveLongText(handle, 'entryForm', target, target ? { values } : { definitionId: definition.id, values }),
      );
      setRefusal(result.ok ? null : result);
      if (!result.ok) return;
      router.push(entry ? backPath : `${backPath}/entries/${result.data?.id}`);
      router.refresh();
    });

  const toggleStatus = () =>
    startTransition(async () => {
      const result = await attempt(() =>
        saveEntryForm(target, { status: entry?.status === 'published' ? 'draft' : 'published' }),
      );
      setRefusal(result.ok ? null : result);
      if (result.ok) router.refresh();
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
          ? [{ content: t(entry.status === 'published' ? 'metaobject.entry.unpublish' : 'metaobject.entry.publish'), onAction: entry.status === 'published' && usedIn?.length !== 0 ? () => setTakingDown(true) : toggleStatus }]
          : []
      }
    >
      <BlockStack gap="400">
        {refusal ? (
          <Banner
            tone={refusal.conflict ? 'warning' : 'critical'}
            title={refusal.conflict ? t('banner.metaobject.conflict') : t('state.saveFailed')}
          >
            <Text as="p">{refusalText(refusal)}</Text>
            {refusal.conflict ? (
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
                  handle={handle}
                  field={{
                    ...field,
                    name: field.required ? t('field.required', { label: field.name }) : field.name,
                    contentTypeId: field.contentTypeId ?? null,
                  }}
                  value={values[field.key]}
                  entries={entryNames}
                  files={fileNames}
                  disabled={pending}
                  error={refusal?.field === `values.${field.key}` && !refusal.conflict ? refusalText(refusal) : undefined}
                  onPicked={({ entry: chosen, file }) =>
                    setPicked((current) => ({
                      entries: chosen ? [...current.entries, chosen] : current.entries,
                      files: file ? [...current.files, file] : current.files,
                    }))
                  }
                  onChange={(value) => setValues((current) => withField(current, field.key, value))}
                />
              ))}
            </BlockStack>
          </Box>
        </Card>

        {entry ? (
          <Card>
            <Box padding="400">
              <BlockStack gap="200">
                <Text as="h2" variant="headingSm">{t('files.used.title')}</Text>
                {usedIn === null ? (
                  <Text as="p">{t('metaobject.used.unread')}</Text>
                ) : usedIn.length === 0 ? (
                  <Text as="p">{t('files.used.nowhere')}</Text>
                ) : (
                  <UsageList handle={handle} usedIn={usedIn} />
                )}
              </BlockStack>
            </Box>
          </Card>
        ) : null}
      </BlockStack>

      <Modal
        open={takingDown}
        title={t('metaobject.takeDown.title')}
        onClose={() => setTakingDown(false)}
        primaryAction={{
          content: t('metaobject.entry.unpublish'),
          onAction: () => {
            setTakingDown(false);
            toggleStatus();
          },
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setTakingDown(false) }}
      >
        <BlockStack gap="200">
          <Text as="p">{t(usedIn === null ? 'metaobject.takeDown.unknown' : 'metaobject.takeDown.body')}</Text>
          {usedIn ? <UsageList handle={handle} usedIn={usedIn} /> : null}
        </BlockStack>
      </Modal>
    </Page>
  );
}

'use client';

/**
 * Web · components/content-types/NewTypeForm.tsx
 * A new content type: its name, and as many fields as it needs, in one save.
 *
 * Keys are made from the names as those are typed, and stay as somebody typed
 * them once they did. While it cannot be saved, the form says what is missing.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

import { storePaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, TextField, useTranslate } from '@deservefirst/ui';

import { createContentType } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import { keyFor, namingKey, newRow, rulePlace, whyNot, withKeys, type NewFieldRow } from '../../lib/content-type-form';
import { useRefusalText, type Refusal } from '../content/SaveFrame';
import { useGuardedPush, useUnsavedChanges } from '../platform/UnsavedGuard';
import { TypeFieldRow } from './TypeFieldRow';

const FORM_ID = 'new-content-type';

const emptyRow = (at: number, required = false): NewFieldRow => ({
  ...newRow(at),
  ownKey: false,
  field: { key: '', name: '', type: 'single_line_text', required, description: null },
});

export function NewTypeForm({
  handle,
  contentTypes,
}: {
  readonly handle: string;
  /** The types there are, whose keys are taken and whose entries a field may point at. */
  readonly contentTypes: readonly { readonly id: string; readonly name: string; readonly type: string }[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const refusalText = useRefusalText();
  const [name, setName] = useState('');
  const [ownKey, setOwnKey] = useState<string | null>(null);
  const made = useRef(1);
  // Entries need a name, so the first field starts as a required one.
  const [typed, setTyped] = useState<readonly NewFieldRow[]>(() => [emptyRow(1, true)]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();

  const taken = contentTypes.map(({ type }) => type);
  const type = ownKey ?? keyFor(name, 'content_type', taken);
  const rows = withKeys(typed);
  const missing = whyNot({ name, type, taken, rows });
  useUnsavedChanges(name !== '' || ownKey !== null || typed.length > 1 || typed[0]?.field.name !== '');

  const list = storePaths.metaobjects(handle);
  const patch = (row: string, change: Partial<NewFieldRow['field']>) =>
    setTyped((current) =>
      current.map((one) =>
        one.row === row ? { ...one, ownKey: change.key === undefined ? one.ownKey : change.key !== '', field: { ...one.field, ...change } } : one));
  const move = (from: number, to: number) =>
    setTyped((current) => {
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  const save = () => {
    if (missing || pending) return;
    startTransition(async () => {
      const result = await attempt(() =>
        createContentType({ type, name: name.trim(), fields: rows.map(({ field }) => field), displayNameKey: namingKey(rows) }));
      setRefusal(result.ok ? null : result);
      if (result.data) router.push(storePaths.metaobject(handle, result.data.id));
    });
  };

  return (
    <Page
      title={t('metaobjects.add')}
      backAction={{ content: t('nav.store.metaobjects'), onAction: () => go(list) }}
      primaryAction={{ content: t('kit.save'), formId: FORM_ID, disabled: missing !== null, loading: pending, onAction: save }}
      secondaryActions={[{ content: t('createForm.cancel'), onAction: () => go(list) }]}
    >
      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <BlockStack gap="400">
          <div role="alert">
            {refusal ? (
              <Banner tone="critical" title={t('state.saveFailed')}>
                <Text as="p">{refusalText(refusal)}</Text>
              </Banner>
            ) : null}
          </div>
          <div role="status">
            {missing ? <Text as="p" tone="subdued">{t(missing.reason, missing.params)}</Text> : null}
          </div>

          <Card>
            <BlockStack gap="400">
              <TextField
                label={t('metaobjects.column.name')}
                placeholder={t('createForm.metaobject-definition.name.example')}
                value={name}
                maxLength={255}
                autoComplete="off"
                disabled={pending}
                onChange={setName}
              />
              <TextField
                label={t('newType.key')}
                helpText={t('newType.key.help')}
                value={type}
                autoComplete="off"
                disabled={pending}
                // Emptied, it is made from the name again.
                onChange={(value) => setOwnKey(value === '' ? null : value)}
              />
            </BlockStack>
          </Card>

          <Card padding="0">
            <Box padding="400" borderBlockEndWidth="025" borderColor="border">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <BlockStack gap="50">
                  <Text as="h2" variant="headingSm">{t('metaobject.fields')}</Text>
                  <Text as="p" tone="subdued" variant="bodySm">{t('newType.fields.help')}</Text>
                </BlockStack>
                <Button
                  size="slim"
                  disabled={pending}
                  onClick={() => {
                    const next = (made.current += 1);
                    setTyped((current) => [...current, emptyRow(next)]);
                  }}
                >
                  {t('metaobject.field.add')}
                </Button>
              </InlineStack>
            </Box>
            {rows.map(({ row, field }, index) => (
              <TypeFieldRow
                key={row}
                field={field}
                saved={false}
                locked={false}
                disabled={pending}
                first={index === 0}
                last={index === rows.length - 1}
                contentTypes={contentTypes}
                onChange={(change) => patch(row, change)}
                onMove={(by) => move(index, index + by)}
                onRemove={() => setTyped((current) => current.filter((one) => one.row !== row))}
                errorFor={(rule) => (refusal?.field === rulePlace(field.key, rule) && !refusal.conflict ? refusalText(refusal) : undefined)}
              />
            ))}
          </Card>
        </BlockStack>
      </form>
    </Page>
  );
}

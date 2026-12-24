'use client';

/**
 * Web · components/custom-fields/ReferenceInput.tsx
 * What a field points at: entries, pages, posts, blogs or files, one or several.
 *
 * Something chosen that is gone since, or that this person may not see, is
 * still listed and can be taken off, because it is still what is stored.
 * Layer: web.
 */

import { useState } from 'react';

import {
  CUSTOM_FIELD_LIMITS, REFERENCE_KINDS, holdsEntries, isListKind, pointsAt, referencesIn,
  type FieldReference, type FileKind, type ReferenceKind,
} from '@deservefirst/contracts';
import { Badge, BlockStack, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { referenceValue } from '../../lib/custom-field-form';
import { FilePicker } from '../FilePicker';
import { EntryPicker } from './EntryPicker';
import type { FieldInputProps } from './FieldInput';
import { ItemButtons, Said } from './field-parts';

const ACCEPTS: Readonly<Record<FileKind, string>> = {
  image: 'image/*', video: 'video/*', audio: 'audio/*', document: 'application/*,text/*',
};

export function ReferenceInput({
  handle, field, value, labelHidden, entries, files, disabled, error, helpText, onChange, onPicked,
}: FieldInputProps & { readonly helpText: string }) {
  const t = useTranslate();
  /** What is being chosen just now, or null. */
  const [choosing, setChoosing] = useState<ReferenceKind | null>(null);
  const several = isListKind(field.type);
  const target = pointsAt(field.type);
  const chosen = referencesIn(field.type, value);
  const kinds: readonly ReferenceKind[] =
    target === 'mixed' ? (field.rules?.kinds?.length ? field.rules.kinds : REFERENCE_KINDS) : [target ?? 'entry'];
  const max = field.rules?.listMax ?? CUSTOM_FIELD_LIMITS.list;
  const full = several && chosen.length >= max;
  // A field made before the question was asked does not say which entries.
  const unnamed = holdsEntries(field.type) && !field.contentTypeId;

  const put = (next: readonly FieldReference[]) => onChange(referenceValue(field.type, next));
  const add = (one: FieldReference) => {
    if (chosen.some(({ kind, id }) => kind === one.kind && id === one.id)) return;
    if (!full) put(several ? [...chosen, one] : [one]);
  };
  const say = (kind: ReferenceKind) =>
    chosen.length > 0 && !several && target !== 'mixed' ? t('customField.change') : t(`customField.${several ? 'add' : 'choose'}.${kind}`);
  const accept = field.rules?.fileKinds?.map((kind) => ACCEPTS[kind]).join(',');

  return (
    <div role="group" aria-label={field.name}>
      <BlockStack gap="200">
        {labelHidden ? null : <Text as="p" fontWeight="medium">{field.name}</Text>}
        {chosen.map((one, at) => {
          const file = one.kind === 'file' ? files.get(one.id) : undefined;
          const entry = one.kind === 'file' ? undefined : entries.get(one.id);
          const known = file ?? entry;
          const name = known?.name ?? t(one.kind === 'file' ? 'customField.file.unknown' : 'customField.entry.gone');
          return (
            <InlineStack key={`${one.kind}:${one.id}`} gap="200" blockAlign="center">
              {file?.mimeType.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file.url} alt={file.alt} style={{ maxWidth: '100%', maxHeight: several ? 48 : 140, objectFit: 'contain', borderRadius: 8 }} />
              ) : null}
              <Text as="span" breakWord tone={known ? undefined : 'subdued'}>{name}</Text>
              {target === 'mixed' ? <Badge>{t(`fieldRule.kinds.${one.kind}`)}</Badge> : null}
              {entry?.status === 'draft' ? <Badge tone="info">{t('metaobject.status.draft')}</Badge> : null}
              {several ? (
                <ItemButtons name={name} at={at} items={chosen} disabled={disabled} onChange={(next) => put(next as readonly FieldReference[])} />
              ) : (
                <Button size="slim" disabled={disabled} accessibilityLabel={t('customField.entry.remove', { name })} onClick={() => onChange(null)}>
                  {t('customField.remove')}
                </Button>
              )}
            </InlineStack>
          );
        })}
        <InlineStack gap="200">
          {kinds.map((kind) => (
            <Button
              key={kind}
              size="slim"
              disabled={disabled || full || unnamed}
              accessibilityLabel={t('kit.about', { name: field.name, value: say(kind) })}
              onClick={() => setChoosing(kind)}
            >
              {say(kind)}
            </Button>
          ))}
        </InlineStack>
        {unnamed ? <Text as="p">{t('customField.entry.noType')}</Text> : null}
        <Said helpText={full ? `${helpText} ${t('customField.error.listTooLong', { max })}` : helpText} error={error} />
        {choosing === 'file' ? (
          <FilePicker
            open
            accept={accept || undefined}
            onClose={() => setChoosing(null)}
            onSelect={({ id, name, url, alt, mimeType }) => {
              onPicked({ file: { id, name, url, alt, mimeType } });
              add({ kind: 'file', id });
            }}
          />
        ) : null}
        {choosing !== null && choosing !== 'file' ? (
          <EntryPicker
            handle={handle}
            title={field.name}
            kind={choosing}
            contentTypeId={field.contentTypeId}
            contentTypeIds={field.rules?.contentTypeIds}
            chosen={chosen.map(({ id }) => id)}
            several={several}
            onClose={() => setChoosing(null)}
            onChoose={(entry) => {
              onPicked({ entry });
              add({ kind: choosing, id: entry.id });
            }}
          />
        ) : null}
      </BlockStack>
    </div>
  );
}

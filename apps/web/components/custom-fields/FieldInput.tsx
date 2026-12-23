'use client';

/**
 * Web · components/custom-fields/FieldInput.tsx
 * One of the store's own fields, drawn as what it holds.
 *
 * Every field says who can see it. A private one is marked, because the same
 * form holds both and the difference is not visible any other way.
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';

import { CUSTOM_FIELD_LIMITS, type CustomFieldDefinition } from '@deservefirst/contracts';
import {
  Badge, BlockStack, Button, InlineStack, RichTextEditor, Select, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { entryIds, type EntryChoice, type FileChoice } from '../../lib/custom-field-form';
import { ImageChooser } from '../content/ImageChooser';
import { FilePicker } from '../FilePicker';
import { EntryPicker } from './EntryPicker';

export interface FieldInputProps {
  readonly handle: string;
  /** A post's own field, or one of an entry's, which has no switch of its own. */
  readonly field: Pick<CustomFieldDefinition, 'name' | 'type' | 'description' | 'contentTypeId'> & {
    readonly onStorefront?: boolean;
  };
  readonly value: unknown;
  readonly entries: ReadonlyMap<string, EntryChoice>;
  readonly files: ReadonlyMap<string, FileChoice>;
  readonly disabled: boolean;
  readonly error?: string;
  onChange(value: unknown): void;
  /** Something was picked, so it can be named from now on. */
  onPicked(picked: { readonly entry?: EntryChoice; readonly file?: FileChoice }): void;
}

export function FieldInput(props: FieldInputProps) {
  const { field, value, disabled, error, onChange } = props;
  const t = useTranslate();
  const [picking, setPicking] = useState(false);
  const seen =
    field.onStorefront === undefined
      ? null
      : t(field.onStorefront ? 'customField.seen.public' : 'customField.seen.private');
  const helpText = [field.description, seen].filter(Boolean).join(' ');
  const text = typeof value === 'string' ? value : '';
  const common = { label: field.name, value: text, disabled, error, helpText, autoComplete: 'off', onChange };

  switch (field.type) {
    case 'boolean':
      return (
        <Select
          label={field.name}
          value={value === true ? 'yes' : value === false ? 'no' : ''}
          disabled={disabled}
          error={error}
          helpText={helpText}
          onChange={(next) => onChange(next === '' ? null : next === 'yes')}
          options={[
            { value: '', label: t('customField.unset') },
            { value: 'yes', label: t('customField.yes') },
            { value: 'no', label: t('customField.no') },
          ]}
        />
      );
    case 'rich_text':
      return (
        <RichTextEditor
          label={field.name}
          value={text}
          disabled={disabled}
          error={error}
          helpText={helpText}
          onChange={onChange}
          renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
        />
      );
    case 'multi_line_text':
      return <TextField {...common} multiline={4} maxLength={CUSTOM_FIELD_LIMITS.value} />;
    case 'integer':
    case 'decimal':
      return <TextField {...common} type="number" />;
    case 'date':
      return <TextField {...common} type="date" />;
    case 'url':
      return <TextField {...common} type="url" maxLength={CUSTOM_FIELD_LIMITS.url} />;
    case 'file_reference':
      return (
        <Chosen {...props} helpText={helpText} onAdd={() => setPicking(true)}>
          {picking ? (
            <FilePicker
              open
              onClose={() => setPicking(false)}
              onSelect={({ id, name, url, alt, mimeType }) => {
                props.onPicked({ file: { id, name, url, alt, mimeType } });
                onChange(id);
              }}
            />
          ) : null}
        </Chosen>
      );
    case 'metaobject_reference':
    case 'list.metaobject_reference':
      return <Entries {...props} helpText={helpText} />;
    default:
      return <TextField {...common} maxLength={CUSTOM_FIELD_LIMITS.value} />;
  }
}

/** The label, the picked file and what can be done with it. */
function Chosen({
  field, value, files, disabled, error, helpText, onChange, onAdd, children,
}: FieldInputProps & { readonly helpText: string; readonly children: ReactNode; onAdd(): void }) {
  const t = useTranslate();
  const id = typeof value === 'string' ? value : '';
  const file = files.get(id);
  return (
    <div role="group" aria-label={field.name}>
      <BlockStack gap="200">
        <Text as="p">{field.name}</Text>
        {file?.mimeType.startsWith('image/') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt={file.alt} style={{ maxWidth: '100%', maxHeight: 140, objectFit: 'contain', alignSelf: 'start', borderRadius: 8 }} />
        ) : null}
        {id !== '' ? <Text as="p" breakWord>{file?.name ?? t('customField.file.unknown')}</Text> : null}
        <InlineStack gap="200">
          <Button size="slim" disabled={disabled} accessibilityLabel={`${field.name}: ${t(id === '' ? 'customField.file.choose' : 'customField.change')}`} onClick={onAdd}>
            {t(id === '' ? 'customField.file.choose' : 'customField.change')}
          </Button>
          {id !== '' ? (
            <Button size="slim" disabled={disabled} accessibilityLabel={`${field.name}: ${t('customField.remove')}`} onClick={() => onChange(null)}>
              {t('customField.remove')}
            </Button>
          ) : null}
        </InlineStack>
        <Said helpText={helpText} error={error} />
        {children}
      </BlockStack>
    </div>
  );
}

function Entries({
  handle, field, value, entries, disabled, error, helpText, onChange, onPicked,
}: FieldInputProps & { readonly helpText: string }) {
  const t = useTranslate();
  const [choosing, setChoosing] = useState(false);
  const several = field.type === 'list.metaobject_reference';
  const ids = entryIds(value);
  const put = (next: readonly string[]) => onChange(several ? next : (next[0] ?? null));
  const move = (from: number, to: number) => {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    put(next);
  };
  const full = several && ids.length >= CUSTOM_FIELD_LIMITS.list;
  const add = t(several ? 'customField.entry.add' : ids.length > 0 ? 'customField.change' : 'customField.entry.choose');

  return (
    <div role="group" aria-label={field.name}>
      <BlockStack gap="200">
        <Text as="p">{field.name}</Text>
        {ids.map((id, at) => {
          const entry = entries.get(id);
          const name = entry?.name ?? t('customField.entry.gone');
          return (
            <InlineStack key={id} gap="200" blockAlign="center">
              <Text as="span" breakWord tone={entry ? undefined : 'subdued'}>{name}</Text>
              {entry?.status === 'draft' ? <Badge tone="info">{t('metaobject.status.draft')}</Badge> : null}
              {several ? (
                <>
                  <Button size="slim" disabled={disabled || at === 0} accessibilityLabel={t('customField.entry.up', { name })} onClick={() => move(at, at - 1)}>
                    ↑
                  </Button>
                  <Button size="slim" disabled={disabled || at === ids.length - 1} accessibilityLabel={t('customField.entry.down', { name })} onClick={() => move(at, at + 1)}>
                    ↓
                  </Button>
                </>
              ) : null}
              <Button size="slim" disabled={disabled} accessibilityLabel={t('customField.entry.remove', { name })} onClick={() => put(ids.filter((held) => held !== id))}>
                {t('customField.remove')}
              </Button>
            </InlineStack>
          );
        })}
        <div>
          <Button size="slim" disabled={disabled || full || !field.contentTypeId} accessibilityLabel={`${field.name}: ${add}`} onClick={() => setChoosing(true)}>
            {add}
          </Button>
        </div>
        {field.contentTypeId ? null : <Text as="p">{t('customField.entry.noType')}</Text>}
        <Said helpText={full ? `${helpText} ${t('customField.error.listTooLong', { max: CUSTOM_FIELD_LIMITS.list })}` : helpText} error={error} />
        {choosing && field.contentTypeId ? (
          <EntryPicker
            handle={handle}
            title={field.name}
            contentTypeId={field.contentTypeId}
            chosen={ids}
            several={several}
            onClose={() => setChoosing(false)}
            onChoose={(entry) => {
              onPicked({ entry });
              if (!full) put(several ? [...ids, entry.id] : [entry.id]);
            }}
          />
        ) : null}
      </BlockStack>
    </div>
  );
}

/** Help and refusal for a control that is several buttons rather than one input. */
function Said({ helpText, error }: { readonly helpText: string; readonly error?: string }) {
  return (
    <>
      <Text as="p" tone="subdued" variant="bodySm">{helpText}</Text>
      <div role="alert">
        {error ? <Text as="p" tone="critical" variant="bodySm">{error}</Text> : null}
      </div>
    </>
  );
}

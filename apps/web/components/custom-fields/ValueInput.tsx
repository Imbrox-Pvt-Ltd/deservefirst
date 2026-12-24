'use client';

/**
 * Web · components/custom-fields/ValueInput.tsx
 * One value of a kind that is typed or picked in place, never pointed at.
 *
 * A moment is shown and typed on the store's clock and kept as the instant it
 * means. A field with choices is a list to choose from, whatever its kind.
 * Layer: web.
 */

import { CUSTOM_FIELD_LIMITS, RATING_SCALE, instantFromStoreTime, storeTimeFrom, type FieldRules } from '@deservefirst/contracts';
import { InlineStack, RichTextEditor, Select, TextField, useTranslate } from '@deservefirst/ui';

import { ImageChooser } from '../content/ImageChooser';
import { chooseVideo } from '../content/VideoChooser';
import { useStoreClock } from '../StoreTime';
import { GROWS } from './field-parts';

export interface ValueInputProps {
  /** One value's kind; a list's is that of its items. */
  readonly kind: string;
  readonly label: string;
  readonly labelHidden?: boolean;
  readonly value: unknown;
  readonly rules?: FieldRules;
  readonly disabled: boolean;
  readonly error?: string;
  readonly helpText?: string;
  onChange(value: unknown): void;
}

const numeric = (value: number | string | undefined): number | undefined => (typeof value === 'number' ? value : undefined);

export function ValueInput({ kind, label, labelHidden, value, rules = {}, disabled, error, helpText, onChange }: ValueInputProps) {
  const t = useTranslate();
  const { timeZone } = useStoreClock();
  const text = typeof value === 'string' ? value : '';
  const common = { label, labelHidden, value: text, disabled, error, helpText, autoComplete: 'off', onChange };

  if (rules.choices?.length) {
    // One picked before the choices changed stays visible until somebody changes it.
    const choices = text === '' || rules.choices.includes(text) ? rules.choices : [text, ...rules.choices];
    return (
      <Select
        {...common}
        options={[{ value: '', label: t('customField.unset') }, ...choices.map((choice) => ({ value: choice, label: choice }))]}
      />
    );
  }

  switch (kind) {
    case 'boolean':
      return (
        <Select
          {...common}
          value={value === true ? 'yes' : value === false ? 'no' : ''}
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
          label={label}
          labelHidden={labelHidden}
          value={text}
          disabled={disabled}
          error={error}
          helpText={helpText}
          onChange={onChange}
          renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
          renderVideoPicker={chooseVideo}
        />
      );
    case 'multi_line_text':
      return <TextField {...common} multiline={4} maxLength={rules.maxLength ?? CUSTOM_FIELD_LIMITS.value} />;
    case 'integer':
    case 'decimal':
      return <TextField {...common} type="number" min={numeric(rules.min)} max={numeric(rules.max)} />;
    case 'rating':
      return (
        <TextField {...common} type="number" min={numeric(rules.min) ?? RATING_SCALE.min} max={numeric(rules.max) ?? RATING_SCALE.max} />
      );
    case 'date':
      return <TextField {...common} type="date" />;
    case 'date_time':
      return (
        <TextField
          {...common}
          type="datetime-local"
          value={storeTimeFrom(text, timeZone)}
          onChange={(local) => onChange(local === '' ? '' : (instantFromStoreTime(local, timeZone) ?? text))}
        />
      );
    case 'url':
      // Not an input of type `url`: that refuses `/pages/about`, which is a good answer here.
      return <TextField {...common} inputMode="url" maxLength={CUSTOM_FIELD_LIMITS.url} />;
    case 'color':
      return (
        <TextField
          {...common}
          monospaced
          maxLength={7}
          placeholder="#1a2b3c"
          connectedRight={
            <input
              type="color"
              aria-label={t('customField.color.pick', { name: label })}
              // It always shows a colour; white looks the least like one was chosen.
              value={/^#[0-9a-f]{6}$/i.test(text) ? text : '#ffffff'}
              disabled={disabled}
              onChange={(event) => onChange(event.target.value)}
              style={{ width: 44, minHeight: 32, padding: 2 }}
            />
          }
        />
      );
    case 'link': {
      const { text: words = '', url = '' } = (typeof value === 'object' && value !== null ? value : {}) as { text?: string; url?: string };
      const set = (next: { text?: string; url?: string }) => {
        const link = { text: words, url, ...next };
        onChange(link.text === '' && link.url === '' ? null : link);
      };
      return (
        <div role="group" aria-label={label}>
          <InlineStack gap="200" blockAlign="start">
            <div style={GROWS}>
              <TextField
                label={labelHidden ? t('customField.link.text') : t('kit.about', { name: label, value: t('customField.link.text') })}
                value={words} autoComplete="off" disabled={disabled} maxLength={255}
                onChange={(next) => set({ text: next })}
              />
            </div>
            <div style={GROWS}>
              <TextField
                label={t('customField.link.url')}
                value={url} autoComplete="off" disabled={disabled} inputMode="url" maxLength={CUSTOM_FIELD_LIMITS.url}
                error={error} helpText={helpText}
                onChange={(next) => set({ url: next })}
              />
            </div>
          </InlineStack>
        </div>
      );
    }
    default:
      return <TextField {...common} maxLength={rules.maxLength ?? CUSTOM_FIELD_LIMITS.value} />;
  }
}

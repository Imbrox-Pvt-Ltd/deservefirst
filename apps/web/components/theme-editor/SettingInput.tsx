'use client';

/**
 * Web · components/theme-editor/SettingInput.tsx
 * One theme setting, drawn as the control its type deserves.
 *
 * This is the bulk of the editor's surface: a theme declares settings and the
 * editor draws them, so the mapping from thirty-five declared types to real
 * controls IS the editing experience. Getting it wrong is not cosmetic — a
 * `range` drawn as a text box lets a merchant type a value the theme cannot
 * render, and a `color` drawn as a text box means guessing hex codes.
 *
 * Three rules run through it:
 *
 *   **The schema's constraints reach the control.** A range's min, max and step
 *   become the slider's; a select's options become the dropdown's. The editor
 *   should make an invalid value unreachable rather than merely refuse it after
 *   the fact — the server still validates, but a control that lets you do the
 *   wrong thing has already wasted somebody's time.
 *
 *   **`info` is help text, not a tooltip.** Theme authors write it to explain
 *   what a setting does, and hiding it behind a hover is hiding the answer.
 *
 *   **Unknown types degrade to text.** A theme built for a newer version may
 *   declare a type we do not draw yet; a text box is wrong but usable, whereas
 *   a blank space is a setting the merchant cannot find.
 * Layer: web.
 */

import { LIST_SETTING_LIMIT, isConnected } from '@deservefirst/contracts';
import {
  BlockStack,
  Box,
  Checkbox,
  InlineStack,
  RangeSlider,
  Select,
  Text,
  TextField,
  color,
  useTranslate,
} from '@deservefirst/ui';
import { useId } from 'react';

import type { PickFrom } from '../../app/actions/theme-resources';
import type { ThemeAbout } from './types';
import { FileSetting } from './FileSetting';
import { isPickableListType, ResourceListPicker } from './ResourceListPicker';
import { isPickableType, ResourcePicker } from './ResourcePicker';
import { RichSetting } from './RichSetting';
import { useChosen } from './use-chosen';

export interface SettingOption {
  readonly value: string;
  readonly label: string;
}

export interface SettingDefinition {
  readonly type: string;
  readonly id?: string;
  readonly label?: string;
  readonly info?: string;
  readonly placeholder?: string;
  readonly options?: readonly SettingOption[];
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly content?: string;
  /** The file types a picture setting takes, when the theme names some. */
  readonly accept?: readonly string[];
  readonly default?: unknown;
  /** A list setting's cap, when the theme's schema declares one. */
  readonly limit?: number;
  /** The content type an entry setting takes its entries from, by its key. */
  readonly metaobject_type?: string;
  /** The setting beside a field setting that names its content type. */
  readonly content_type_setting?: string;
  /** The kinds of field a field setting offers. */
  readonly field_types?: readonly string[];
}

export interface SettingInputProps {
  readonly setting: SettingDefinition;
  readonly value: unknown;
  /** Every value beside it: a field is chosen from the type another setting names. */
  readonly values?: Readonly<Record<string, unknown>>;
  readonly about?: ThemeAbout | null;
  readonly onChange: (value: unknown) => void;
  readonly disabled?: boolean;
}

/** Types that display something and hold no value. */
const SIDEBAR_TYPES = new Set(['header', 'paragraph']);

/** Types drawn as a plain single-line text field. */
const TEXT_TYPES = new Set(['text', 'url', 'video_url', 'inline_richtext']);

/** Types drawn as a multi-line field. */
const AREA_TYPES = new Set(['textarea', 'richtext', 'html', 'liquid']);

/** Types chosen from Files. A video on another site is `video_url`, and an address. */
const FILE_TYPES: Readonly<Record<string, 'image' | 'video'>> = { image_picker: 'image', video: 'video' };

/** Settings for one entry are asked for by another name than what they pick. */
const PICKS: Readonly<Record<string, string>> = { metaobject: 'entry' };

/** Entries or posts one setting takes, whatever a theme says. */
const MOST_IN_LIST: Readonly<Record<string, number>> = {
  article_list: LIST_SETTING_LIMIT,
  metaobject_list: LIST_SETTING_LIMIT,
};

/** Where a setting's records are looked for, or the sentence that says why they cannot be. */
function placeOf(
  setting: SettingDefinition,
  values: Readonly<Record<string, unknown>>,
  about: ThemeAbout | null,
): PickFrom | string {
  switch (setting.type) {
    case 'metaobject':
    case 'metaobject_list':
      return setting.metaobject_type ? { of: setting.metaobject_type } : 'themes.picker.entry.noType';
    case 'content_field':
    case 'content_field_list': {
      const beside = setting.content_type_setting;
      const of = beside ? String(values[beside] ?? '').trim() : (about?.contentType ?? '');
      return of
        ? { of, ...(setting.field_types ? { kinds: setting.field_types } : {}) }
        : beside
          ? 'themes.picker.field.typeFirst'
          : 'themes.picker.field.noType';
    }
    default:
      return {};
  }
}

export function SettingInput({ setting, value, values = {}, about = null, onChange, disabled }: SettingInputProps) {
  const t = useTranslate();
  const label = setting.label ?? setting.id ?? '';
  const help = setting.info;

  // Headers and paragraphs are the theme author explaining the panel.
  if (SIDEBAR_TYPES.has(setting.type)) {
    return setting.type === 'header' ? (
      <Box paddingBlockStart="300">
        <Text as="h3" variant="headingSm">
          {setting.content ?? label}
        </Text>
      </Box>
    ) : (
      <Text as="p" tone="subdued" variant="bodySm">
        {setting.content ?? ''}
      </Text>
    );
  }

  if (setting.type === 'checkbox') {
    return (
      <Checkbox
        label={label}
        helpText={help}
        checked={value === true}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  if (setting.type === 'range') {
    /**
     * A real slider, with the schema's own bounds.
     *
     * The step matters as much as the range: the server refuses a value off the
     * step, so a control that could produce one would be an error a merchant
     * hits without understanding why.
     */
    const min = setting.min ?? 0;
    const max = setting.max ?? 100;
    const current = typeof value === 'number' ? value : min;

    return (
      <BlockStack gap="100">
        <RangeSlider
          label={label}
          helpText={help}
          min={min}
          max={max}
          step={setting.step ?? 1}
          value={current}
          onChange={(next) => onChange(typeof next === 'number' ? next : Number(next))}
          disabled={disabled}
          suffix={setting.unit ?? ''}
        />
      </BlockStack>
    );
  }

  if (setting.type === 'number') {
    return (
      <TextField
        label={label}
        helpText={help}
        type="number"
        value={value === null || value === undefined ? '' : String(value)}
        // Empty means "unset" rather than zero — a merchant clearing a field has
        // not asked for nothing, they have asked for the default.
        onChange={(next) => onChange(next === '' ? null : Number(next))}
        disabled={disabled}
        autoComplete="off"
      />
    );
  }

  if (setting.type === 'radio') {
    return (
      <Choices
        label={label}
        help={help}
        options={setting.options ?? []}
        value={value === undefined || value === null ? '' : String(value)}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  if (setting.type === 'select') {
    return (
      <Select
        label={label}
        helpText={help}
        options={(setting.options ?? []).map((option) => ({
          value: option.value,
          label: option.label,
        }))}
        value={value === undefined || value === null ? '' : String(value)}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  if (setting.type === 'text_alignment') {
    return (
      <Choices
        label={label}
        help={help}
        inline
        options={[
          { value: 'left', label: t('theme.align.left') },
          { value: 'center', label: t('theme.align.center') },
          { value: 'right', label: t('theme.align.right') },
        ]}
        value={String(value ?? 'left')}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  if (setting.type === 'color' || setting.type === 'color_background') {
    /**
     * A native colour input beside the hex value.
     *
     * Both, deliberately: the swatch is how a person picks, and the text is how
     * a brand guideline gets entered exactly. Either alone makes one of those
     * two jobs unnecessarily hard.
     */
    const current = typeof value === 'string' ? value : '';
    return (
      <BlockStack gap="100">
        <Text as="span" variant="bodyMd">
          {label}
        </Text>
        <InlineStack gap="200" blockAlign="center">
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(current) ? current : '#000000'}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            aria-label={t('themes.editor.colorOf', { label })}
            style={{ width: 40, height: 34, padding: 0, border: `1px solid ${color('borderStrong')}`, borderRadius: 6 }}
          />
          <Box width="100%">
            <TextField
              label={label}
              labelHidden
              value={current}
              onChange={onChange}
              placeholder="#000000"
              disabled={disabled}
              autoComplete="off"
            />
          </Box>
        </InlineStack>
        {help ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {help}
          </Text>
        ) : null}
      </BlockStack>
    );
  }

  // Words around a connected value stay in a plain box, where its braces are safe.
  if ((setting.type === 'richtext' || setting.type === 'inline_richtext') && !isConnected(setting.type, value)) {
    return (
      <RichSetting
        label={label}
        help={help}
        inline={setting.type === 'inline_richtext'}
        value={String(value ?? '')}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (AREA_TYPES.has(setting.type)) {
    return (
      <TextField
        label={label}
        helpText={help}
        value={String(value ?? '')}
        onChange={onChange}
        multiline={setting.type === 'liquid' || setting.type === 'html' ? 6 : 4}
        disabled={disabled}
        autoComplete="off"
        placeholder={setting.placeholder}
        // A monospace field for code, because HTML and Liquid are read by
        // structure and a proportional font hides it.
        monospaced={setting.type === 'liquid' || setting.type === 'html'}
      />
    );
  }

  const picks = PICKS[setting.type] ?? setting.type;
  if (isPickableListType(setting.type) || isPickableType(picks)) {
    const from = placeOf(setting, values, about);
    if (typeof from === 'string') {
      // What is stored stays; without its type nobody could say what it means.
      return (
        <BlockStack gap="100">
          <Text as="span" variant="bodyMd">
            {label}
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            {t(from)}
          </Text>
        </BlockStack>
      );
    }
    const missingType = setting.metaobject_type ? <TypeMissing type={setting.metaobject_type} /> : null;
    if (isPickableType(picks)) {
      return (
        <BlockStack gap="100">
          <ResourcePicker
            type={picks}
            from={from}
            label={label}
            helpText={help}
            value={String(value ?? '')}
            onChange={onChange}
            disabled={disabled}
          />
          {missingType}
        </BlockStack>
      );
    }
    // Fields in order are kept as the text a theme splits at its commas.
    const asText = setting.type === 'content_field_list';
    const held = asText
      ? String(value ?? '').split(',').map((key) => key.trim()).filter((key) => key !== '')
      : (Array.isArray(value) ? value : []).map(String);
    const most = Math.min(setting.limit ?? Infinity, MOST_IN_LIST[setting.type] ?? Infinity);
    return (
      <BlockStack gap="100">
        <ResourceListPicker
          type={setting.type}
          from={from}
          label={label}
          helpText={help}
          value={held}
          onChange={(next) => onChange(asText ? next.join(', ') : next)}
          disabled={disabled}
          limit={Number.isFinite(most) ? most : undefined}
        />
        {missingType}
      </BlockStack>
    );
  }

  const fileKind = FILE_TYPES[setting.type];
  if (fileKind) {
    return (
      <FileSetting
        kind={fileKind}
        accept={setting.accept}
        label={label}
        helpText={help}
        value={typeof value === 'string' ? value : ''}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  // A font has nothing to browse, so what is expected is written in the empty field.
  if (TEXT_TYPES.has(setting.type) || setting.type === 'font_picker') {
    return (
      <TextField
        label={label}
        helpText={help}
        value={String(value ?? '')}
        onChange={onChange}
        placeholder={setting.type === 'font_picker' ? t('themes.editor.fontFamily') : setting.placeholder}
        disabled={disabled}
        autoComplete="off"
      />
    );
  }

  /**
   * A type we do not draw yet.
   *
   * A text box is wrong but usable; a blank space is a setting the merchant
   * cannot find at all. The type is shown so a support conversation has
   * something to name.
   */
  return (
    <BlockStack gap="100">
      <TextField
        label={label}
        helpText={help}
        value={typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')}
        onChange={onChange}
        disabled={disabled}
        autoComplete="off"
      />
      <Text as="p" tone="subdued" variant="bodySm">
        {t('themes.editor.unknownSetting.lead')} <code>{setting.type}</code>{' '}
        {t('themes.editor.unknownSetting.tail')}
      </Text>
    </BlockStack>
  );
}

/** A few options, all in sight. */
function Choices({
  label, help, options, value, inline = false, disabled, onChange,
}: {
  readonly label: string;
  readonly help?: string;
  readonly options: readonly SettingOption[];
  readonly value: string;
  /** Side by side, for short words. */
  readonly inline?: boolean;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
      <legend style={{ padding: 0, marginBlockEnd: 4 }}>
        <Text as="span" variant="bodyMd">
          {label}
        </Text>
      </legend>
      <div style={{ display: 'flex', flexDirection: inline ? 'row' : 'column', flexWrap: 'wrap', gap: inline ? '4px 16px' : 6 }}>
        {options.map((option) => (
          <label key={option.value} style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              style={{ margin: 0, accentColor: color('brand') }}
            />
            <Text as="span" variant="bodyMd">
              {option.label}
            </Text>
          </label>
        ))}
      </div>
      {help ? (
        <Text as="p" tone="subdued" variant="bodySm">
          {help}
        </Text>
      ) : null}
    </fieldset>
  );
}

/** Said when a theme asks for entries of a type this store does not have. */
function TypeMissing({ type }: { readonly type: string }) {
  const t = useTranslate();
  const found = useChosen('content_type', [type]);
  if (found?.[0]?.match !== null || found.length === 0) return null;
  return (
    <Text as="p" variant="bodySm" tone="critical">
      {t('themes.picker.entry.typeMissing', { type })}
    </Text>
  );
}

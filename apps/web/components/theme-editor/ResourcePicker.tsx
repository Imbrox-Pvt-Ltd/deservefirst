'use client';

/**
 * Web · components/theme-editor/ResourcePicker.tsx
 * Choosing the one page, post, entry, content type or field a setting points at.
 *
 * What is chosen is shown by its title, because that is what a merchant knows
 * it by; its handle stands under it, because that is what the theme stores.
 * The search takes either, so a handle from a spreadsheet can still be pasted.
 *
 * Unpublished records are offered and marked: a home page is set up before
 * launch. A record that was deleted or renamed stays in the setting and says
 * so, while the page shows the section without it.
 * Layer: web.
 */

import { useId, useRef, useState } from 'react';

import { BlockStack, Box, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { PickFrom } from '../../app/actions/theme-resources';
import { MatchLine, MatchSearch, PICKER_KEYS, useMatchNote } from './MatchSearch';
import { useChosen } from './use-chosen';

export { PICKER_KEYS };

export interface ResourcePickerProps {
  readonly type: string;
  /** Where to look, for what is only unique inside something else. */
  readonly from?: PickFrom;
  readonly label: string;
  readonly value: string;
  readonly onChange: (handle: string) => void;
  readonly disabled?: boolean;
  readonly helpText?: string;
  /** There is always one: it can be changed and not taken away. */
  readonly browseOnly?: boolean;
  /** What is said when nothing is chosen and that means something. */
  readonly emptyText?: string;
}

export function ResourcePicker({
  type, from, label, value, onChange, disabled, helpText, browseOnly, emptyText,
}: ResourcePickerProps) {
  const t = useTranslate();
  const note = useMatchNote(type);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const keys = PICKER_KEYS[type] ?? PICKER_KEYS.page!;
  const chosen = useChosen(type, value === '' ? [] : [value], from);
  const match = chosen?.[0]?.match ?? null;
  const missing = value !== '' && chosen !== null && chosen.length > 0 && match === null;

  /** The button that opened it is where the keyboard was. */
  const close = () => {
    setOpen(false);
    toggle.current?.querySelector('button')?.focus();
  };

  return (
    <div role="group" aria-labelledby={labelId}>
      <BlockStack gap="150">
        <span id={labelId}>
          <Text as="span" variant="bodyMd">
            {label}
          </Text>
        </span>
        <Box borderWidth="025" borderColor={missing ? 'critical' : 'border'} padding="200" borderRadius="200">
          <BlockStack gap="200">
            {value === '' ? (
              <Text as="span" variant="bodySm" tone="subdued">
                {emptyText ?? t('themes.picker.nothing')}
              </Text>
            ) : match ? (
              <MatchLine match={match} note={note(match)} type={type} />
            ) : (
              <Text as="span" variant="bodySm" fontWeight="medium">
                {value}
              </Text>
            )}
            {missing ? (
              <Text as="p" variant="bodySm" tone="critical">
                {t(`${keys}.missing`)}
              </Text>
            ) : null}
            <InlineStack gap="150">
              <div ref={toggle}>
                <Button
                  size="slim"
                  disabled={disabled}
                  onClick={() => setOpen((now) => !now)}
                  accessibilityLabel={t('kit.about', { name: t(open ? 'themes.picker.close' : value === '' ? 'themes.picker.choose' : 'themes.picker.change'), value: label })}
                >
                  {t(open ? 'themes.picker.close' : value === '' ? 'themes.picker.choose' : 'themes.picker.change')}
                </Button>
              </div>
              {value !== '' && !browseOnly ? (
                <Button
                  size="slim"
                  variant="tertiary"
                  disabled={disabled}
                  onClick={() => {
                    onChange('');
                    close();
                  }}
                  accessibilityLabel={t('kit.about', { name: t('themes.picker.clear'), value: label })}
                >
                  {t('themes.picker.clear')}
                </Button>
              ) : null}
            </InlineStack>
          </BlockStack>
        </Box>
        {open ? (
          <MatchSearch
            type={type}
            from={from}
            onClose={close}
            onPick={(picked) => {
              onChange(picked.handle);
              close();
            }}
          />
        ) : null}
        {helpText ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {helpText}
          </Text>
        ) : null}
      </BlockStack>
    </div>
  );
}

/** Whether this setting type picks a record the editor can search for. */
export function isPickableType(type: string): boolean {
  return type in PICKER_KEYS;
}

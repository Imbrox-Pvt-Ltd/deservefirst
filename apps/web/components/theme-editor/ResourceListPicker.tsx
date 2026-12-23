'use client';

/**
 * Web · components/theme-editor/ResourceListPicker.tsx
 * The several products a section shows, in the order it shows them.
 *
 * `product_list` and `collection_list` were a textarea, one handle per line.
 * That is the single-value problem multiplied: a featured-products row means
 * remembering six slugs instead of one, and getting any of them wrong drops
 * that item from the row silently.
 *
 * Two things this has to do that the single picker does not:
 *
 * **Show what is already chosen, by name.** A stored list is handles, and six
 * slugs in a box tell a merchant nothing about what their homepage will show.
 * They are resolved to titles in one call when the field is drawn.
 *
 * **Let the order be changed.** For a list setting the order IS the layout —
 * it is what the row renders left to right. Arrows rather than dragging: this
 * is a list of three to eight items in a narrow panel, where a drag has further
 * to go wrong than a click, and the same arrows already move sections.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import { BlockStack, Box, Button, InlineStack, Spinner, Text, useTranslate } from '@deservefirst/ui';

import type { PickFrom } from '../../app/actions/theme-resources';
import { MatchLine, MatchSearch, PICKER_KEYS, useMatchNote } from './MatchSearch';
import { useChosen } from './use-chosen';

/** Which record a list setting is a list OF. */
const ELEMENT_TYPE: Readonly<Record<string, string>> = {
  product_list: 'product',
  collection_list: 'collection',
  article_list: 'article',
  metaobject_list: 'entry',
  content_field_list: 'content_field',
};

export function isPickableListType(type: string): boolean {
  return type in ELEMENT_TYPE;
}

export interface ResourceListPickerProps {
  readonly type: string;
  /** Where to look, for what is only unique inside something else. */
  readonly from?: PickFrom;
  readonly label: string;
  readonly value: readonly string[];
  readonly onChange: (handles: readonly string[]) => void;
  readonly disabled?: boolean;
  readonly helpText?: string;
  /** The most it takes. */
  readonly limit?: number;
}

export function ResourceListPicker({
  type,
  from,
  label,
  value,
  onChange,
  disabled,
  helpText,
  limit,
}: ResourceListPickerProps) {
  const t = useTranslate();
  const element = ELEMENT_TYPE[type] ?? 'product';
  const keys = PICKER_KEYS[element] ?? 'themes.picker.product';
  const note = useMatchNote(element);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLDivElement>(null);
  const found = useChosen(element, value, from);
  // The names are here before their titles are, so the list never jumps.
  const chosen = found ?? value.map((name) => ({ name, match: null }));

  const close = () => {
    setOpen(false);
    toggle.current?.querySelector('button')?.focus();
  };

  const full = limit !== undefined && value.length >= limit;

  const move = (index: number, direction: -1 | 1) => {
    const next = [...value];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target] as string, next[index] as string];
    onChange(next);
  };

  return (
    <BlockStack gap="200">
      <InlineStack align="space-between" blockAlign="center">
        <Text as="span" variant="bodyMd" fontWeight="medium">
          {label}
        </Text>
        <Text as="span" variant="bodyXs" tone="subdued">
          {limit === undefined
            ? value.length
            : t('themes.picker.of', { count: value.length, limit })}
        </Text>
      </InlineStack>

      {helpText && (
        <Text as="p" variant="bodySm" tone="subdued">
          {helpText}
        </Text>
      )}

      {found === null && value.length > 0 ? (
        <InlineStack gap="200" blockAlign="center">
          <Spinner size="small" />
          <Text as="span" variant="bodySm" tone="subdued">
            {t('themes.picker.loading')}
          </Text>
        </InlineStack>
      ) : null}

      <BlockStack gap="100">
        {chosen.map(({ name, match }, index) => {
          const title = match?.title ?? name;
          return (
            <Box key={`${name}-${index}`} background="surfaceSecondary" padding="200" borderRadius="200">
              <BlockStack gap="150">
                {match ? (
                  <MatchLine match={match} note={note(match)} type={element} />
                ) : (
                  <Text as="span" variant="bodySm" fontWeight="medium">
                    {name}
                  </Text>
                )}
                {found !== null && match === null ? (
                  <Text as="p" variant="bodySm" tone="critical">
                    {t(`${keys}.missing`)}
                  </Text>
                ) : null}
                <InlineStack gap="100" blockAlign="center">
                  <Button
                    size="slim"
                    disabled={disabled || index === 0}
                    onClick={() => move(index, -1)}
                    accessibilityLabel={t('themes.picker.earlier', { name: title })}
                  >
                    ↑
                  </Button>
                  <Button
                    size="slim"
                    disabled={disabled || index === chosen.length - 1}
                    onClick={() => move(index, 1)}
                    accessibilityLabel={t('themes.picker.later', { name: title })}
                  >
                    ↓
                  </Button>
                  <Button
                    size="slim"
                    tone="critical"
                    variant="tertiary"
                    disabled={disabled}
                    onClick={() => {
                      onChange(value.filter((_, at) => at !== index));
                      // The button that was pressed is gone.
                      toggle.current?.querySelector('button')?.focus();
                    }}
                    accessibilityLabel={t('themes.picker.remove', { name: title })}
                  >
                    {t('themes.remove')}
                  </Button>
                </InlineStack>
              </BlockStack>
            </Box>
          );
        })}
      </BlockStack>

      <InlineStack gap="200" blockAlign="center">
        <div ref={toggle}>
          <Button size="slim" disabled={disabled || (full && !open)} onClick={() => setOpen((now) => !now)}>
            {open ? t('themes.picker.close') : t(`${keys}.add`)}
          </Button>
        </div>
        {full && (
          <Text as="span" variant="bodySm" tone="subdued">
            {t('themes.picker.full', { limit })}
          </Text>
        )}
      </InlineStack>

      {open && !full ? (
        <MatchSearch
          type={element}
          from={from}
          without={value}
          onClose={close}
          onPick={(match) => onChange([...value, match.handle])}
        />
      ) : null}
    </BlockStack>
  );
}

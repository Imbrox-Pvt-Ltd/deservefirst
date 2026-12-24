'use client';

/**
 * Web · components/content/TagsField.tsx
 * Tags: typed, picked from the ones this store already uses, or removed.
 *
 * Case does not make a tag different, here or on the server, so typing "sale"
 * beside "Sale" adds nothing. The limits are the server's, shown before it has
 * to refuse.
 * Layer: web.
 */

import { useState, type KeyboardEvent } from 'react';

import { BlockStack, Button, InlineStack, Tag, Text, TextField, useTranslate } from '@deservefirst/ui';

const MAX_LENGTH = 255;
const MAX_TAGS = 250;
const SHORT_LIST = 8;

const keyOf = (tag: string) => tag.trim().toLowerCase();

export function TagsField({
  value,
  onChange,
  used,
  disabled,
  error,
}: {
  value: readonly string[];
  onChange(next: readonly string[]): void;
  /** Tags already on other posts in this store. */
  used: readonly string[];
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState<string | undefined>();

  const has = (tag: string) => value.some((held) => keyOf(held) === keyOf(tag));
  const typed = keyOf(text);
  const unused = used.filter((tag) => !has(tag) && (typed === '' || keyOf(tag).includes(typed)));
  const offered = all || typed !== '' ? unused.slice(0, 100) : unused.slice(0, SHORT_LIST);

  const add = (raw: string) => {
    const next = [...value];
    for (const piece of raw.split(',')) {
      const tag = piece.replace(/\s+/g, ' ').trim();
      if (tag === '' || next.some((held) => keyOf(held) === keyOf(tag))) continue;
      if (tag.length > MAX_LENGTH) return setProblem(t('cms.tags.tooLong', { max: MAX_LENGTH }));
      // The spelling already in use wins, so one tag does not become two.
      next.push(used.find((held) => keyOf(held) === keyOf(tag)) ?? tag);
    }
    if (next.length > MAX_TAGS) return setProblem(t('cms.tags.tooMany', { max: MAX_TAGS }));
    setProblem(undefined);
    setText('');
    if (next.length !== value.length) onChange(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || text.trim() === '') return;
    event.preventDefault();
    add(text);
  };

  return (
    <BlockStack gap="200">
      <div onKeyDown={onKeyDown}>
        <TextField
          label={t('cms.tags.label')}
          autoComplete="off"
          value={text}
          disabled={disabled}
          onChange={(next) => (next.endsWith(',') ? add(next) : setText(next))}
          onBlur={() => add(text)}
          helpText={t('cms.tags.help')}
          error={problem ?? error}
        />
      </div>

      {value.length > 0 ? (
        <InlineStack gap="100">
          {value.map((tag) => (
            <Tag
              key={tag}
              onRemove={disabled ? undefined : () => onChange(value.filter((held) => held !== tag))}
            >
              {tag}
            </Tag>
          ))}
        </InlineStack>
      ) : null}

      {offered.length > 0 ? (
        // Pressing a suggestion must not first commit the half-typed word that found it.
        <div onMouseDown={(event) => event.preventDefault()}>
          <BlockStack gap="100">
            <Text as="p" tone="subdued" variant="bodySm">
              {t('cms.tags.used')}
            </Text>
            <InlineStack gap="100">
              {offered.map((tag) => (
                <Button key={tag} size="slim" disabled={disabled} onClick={() => add(tag)}>
                  {/* One long word would otherwise run out of the card. */}
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{tag}</span>
                </Button>
              ))}
            </InlineStack>
            {typed === '' && unused.length > SHORT_LIST ? (
              <div>
                <Button size="slim" variant="tertiary" onClick={() => setAll(!all)}>
                  {t(all ? 'cms.tags.fewer' : 'cms.tags.all')}
                </Button>
              </div>
            ) : null}
          </BlockStack>
        </div>
      ) : null}
    </BlockStack>
  );
}

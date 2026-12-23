'use client';

/**
 * Web · components/theme-editor/MatchSearch.tsx
 * The search box and what it finds, for everything a setting can point at.
 *
 * One of these behind every picker, so a page, an entry and a field are looked
 * for in the same way. Nothing is asked until it is opened. The arrow keys move
 * through what was found, and Escape closes it.
 * Layer: web.
 */

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from 'react';

import { Badge, BlockStack, Box, InlineStack, Spinner, Text, TextField, color, useTranslate } from '@deservefirst/ui';

import { searchThemeResources, type PickFrom, type ResourceMatch } from '../../app/actions/theme-resources';

/**
 * Each kind's own sentences.
 *
 * Whole sentences rather than a noun dropped into a template: gender, plural
 * and article all change with the noun in French, and adding an "s" is not how
 * even English makes every plural.
 */
export const PICKER_KEYS: Readonly<Record<string, string>> = {
  product: 'themes.picker.product',
  collection: 'themes.picker.collection',
  page: 'themes.picker.page',
  blog: 'themes.picker.blog',
  article: 'themes.picker.article',
  link_list: 'themes.picker.menu',
  entry: 'themes.picker.entry',
  content_type: 'themes.picker.contentType',
  content_field: 'themes.picker.field',
};

const ROWS = `
.match-row { all: unset; box-sizing: border-box; cursor: pointer; display: block; width: 100%; padding: 6px 8px; border-radius: 6px; overflow-wrap: anywhere; }
.match-row:hover { background: ${color('surface')}; }
.match-row:focus-visible { background: ${color('surface')}; outline: 2px solid ${color('focusRing')}; }`;

/** The second line of a match: what it is stored as, and what tells it from another. */
export function useMatchNote(type: string): (match: ResourceMatch) => string {
  const t = useTranslate();
  return ({ handle: held, now, subtitle }) => {
    const handle = now ?? held;
    if (type === 'content_field') return `${handle} · ${t(`metaobject.fieldType.${subtitle ?? ''}`)}`;
    return subtitle ? `${handle} · ${subtitle}` : handle;
  };
}

export function MatchSearch({
  type,
  from,
  without = [],
  onPick,
  onClose,
}: {
  readonly type: string;
  readonly from?: PickFrom;
  /** Chosen already. Offering it again is how duplicates happen. */
  readonly without?: readonly string[];
  readonly onPick: (match: ResourceMatch) => void;
  readonly onClose?: () => void;
}) {
  const t = useTranslate();
  const note = useMatchNote(type);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<readonly ResourceMatch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startSearch] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const keys = PICKER_KEYS[type] ?? PICKER_KEYS.page!;
  // The same question in a new object is still the same question.
  const asked = JSON.stringify(from ?? {});

  useEffect(() => {
    // Long enough that a word is one search, short enough to feel immediate.
    const timer = setTimeout(
      () =>
        startSearch(async () => {
          const result = await searchThemeResources(type, term, JSON.parse(asked) as PickFrom);
          setFound(result.matches);
          setFailed(!result.ok);
        }),
      term === '' ? 0 : 250,
    );
    return () => clearTimeout(timer);
  }, [type, term, asked]);

  const offered = (found ?? []).filter((match) => !without.includes(match.handle));

  const pick = (match: ResourceMatch) => {
    // A chosen row leaves a list, and the keyboard must not be left with nothing.
    box.current?.querySelector('input')?.focus();
    onPick(match);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && onClose) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops = [...(box.current?.querySelectorAll<HTMLElement>('input, .match-row') ?? [])];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div ref={box} onKeyDown={onKeyDown}>
      <style dangerouslySetInnerHTML={{ __html: ROWS }} />
      <Box background="surfaceSecondary" padding="300" borderRadius="200">
        <BlockStack gap="200">
          <TextField
            label={t(`${keys}.search`)}
            labelHidden
            type="search"
            autoComplete="off"
            autoFocus
            placeholder={t(`${keys}.search`)}
            value={term}
            onChange={setTerm}
          />
          <div role="status">
            {pending || found === null ? (
              <InlineStack gap="200" blockAlign="center">
                <Spinner size="small" />
                <Text as="span" variant="bodySm" tone="subdued">
                  {t('themes.picker.searching')}
                </Text>
              </InlineStack>
            ) : failed ? (
              <Text as="p" variant="bodySm" tone="critical">
                {t('themes.picker.failed')}
              </Text>
            ) : offered.length === 0 ? (
              <Text as="p" variant="bodySm" tone="subdued">
                {term === '' ? t(`${keys}.none`) : t(`${keys}.noMatch`, { term })}
              </Text>
            ) : null}
          </div>
          <BlockStack gap="100">
            {offered.map((match) => (
              <button key={match.handle} type="button" className="match-row" onClick={() => pick(match)}>
                <MatchLine match={match} note={note(match)} type={type} />
              </button>
            ))}
          </BlockStack>
        </BlockStack>
      </Box>
    </div>
  );
}

/** One record as a person knows it, and what to know before using it. */
export function MatchLine({
  match,
  note,
  type,
}: {
  readonly match: ResourceMatch;
  readonly note: string;
  readonly type: string;
}) {
  const t = useTranslate();
  return (
    <InlineStack align="space-between" blockAlign="center" gap="200">
      <BlockStack gap="0">
        <Text as="span" variant="bodySm" fontWeight="medium">
          {match.title}
        </Text>
        <Text as="span" variant="bodyXs" tone="subdued">
          {note}
        </Text>
      </BlockStack>
      {match.published ? null : (
        <Badge tone="warning">
          {t(type === 'content_type' ? 'themes.picker.closedType' : 'themes.notPublished')}
        </Badge>
      )}
    </InlineStack>
  );
}

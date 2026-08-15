'use client';

/**
 * UI · kit/RichTextEditor.tsx
 * A body editor whose buttons insert exactly what gets stored.
 *
 * Deliberately NOT a contentEditable WYSIWYG. A browser's own editing surface
 * emits whatever that browser feels like — nested spans, inline styles, `<div>`
 * where a `<p>` was meant — and almost none of it survives the sanitiser. The
 * merchant would then watch their formatting change on save, which is the
 * "toolbar that does not save what it shows" failure in its most convincing
 * disguise: it looks like a real editor right up to the moment it loses work.
 *
 * So the surface is the markup itself, and the toolbar wraps the selection in
 * one of the tags the sanitiser accepts. What you type is what is stored, and
 * the preview beside it runs the SAME sanitiser the server will — one
 * implementation, in contracts, so the two cannot drift.
 * Layer: ui.
 */

import { useMemo, useRef, useState } from 'react';
import { sanitiseRichText } from '@deservefirst/contracts';

import { BlockStack, Box, InlineStack, Text } from '../primitives';
import { useTranslate } from '../i18n/provider';
import { Button } from './Button';

export interface RichTextEditorProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly helpText?: string;
  /** Rows of markup shown before scrolling. */
  readonly rows?: number;
}

interface Wrap {
  readonly label: string;
  readonly title: string;
  readonly before: string;
  readonly after: string;
  /**
   * Written into the DOCUMENT when nothing is selected, so the button is never
   * a no-op.
   *
   * Called `sample` rather than `placeholder`, which is what it was: a
   * `placeholder` is chrome a person reads and never keeps, and this is
   * content the merchant is about to overwrite inside their own page. The
   * rename is not cosmetic — Batch 74 taught the sweep to fail on a copy-named
   * field holding an English string, and a field wearing the name of an
   * attribute it is not would have had to be exempted by hand (**B73-004**).
   */
  readonly sample: string;
}

/**
 * Every button maps to a tag the sanitiser keeps.
 *
 * Adding one here without adding it to the allow-list would produce a button
 * that silently loses its own output — so this list is deliberately a subset of
 * that one rather than a parallel idea of what formatting exists.
 */
const WRAPS: readonly Wrap[] = [
  /**
   * Labels are KEYS; the markup and the sample text are not.
   *
   * `<strong>` is the same tag in every language, and the sample is text the
   * merchant immediately overwrites — translating those would be translating
   * the document, not the chrome (**B67-003**).
   */
  { label: 'richtext.bold', title: 'richtext.bold', before: '<strong>', after: '</strong>', sample: 'bold text' },
  { label: 'richtext.italic', title: 'richtext.italic', before: '<em>', after: '</em>', sample: 'italic text' },
  { label: 'richtext.heading', title: 'richtext.heading', before: '<h2>', after: '</h2>', sample: 'Heading' },
  { label: 'richtext.paragraph', title: 'richtext.paragraph', before: '<p>', after: '</p>', sample: 'Text' },
  { label: 'richtext.quote', title: 'richtext.quote', before: '<blockquote>', after: '</blockquote>', sample: 'Quoted' },
  { label: 'richtext.list', title: 'richtext.list.title', before: '<ul>\n  <li>', after: '</li>\n</ul>', sample: 'First item' },
  { label: 'richtext.link', title: 'richtext.link', before: '<a href="https://example.com">', after: '</a>', sample: 'link text' },
];

export function RichTextEditor({
  label,
  value,
  onChange,
  disabled,
  helpText,
  rows = 14,
}: RichTextEditorProps) {
  const t = useTranslate();
  const area = useRef<HTMLTextAreaElement>(null);
  const [showPreview, setShowPreview] = useState(true);

  /**
   * The preview is the SERVER's answer, computed with the server's own code.
   *
   * Anything it strips here is exactly what the save will strip, so a merchant
   * finds out before they press Save rather than after.
   */
  const preview = useMemo(() => sanitiseRichText(value), [value]);

  const apply = (wrap: Wrap) => {
    const element = area.current;
    if (!element) return;

    const start = element.selectionStart ?? value.length;
    const end = element.selectionEnd ?? start;
    const selected = value.slice(start, end) || wrap.sample;

    const next = `${value.slice(0, start)}${wrap.before}${selected}${wrap.after}${value.slice(end)}`;
    onChange(next);

    /**
     * Put the caret back around the text, not after the closing tag.
     *
     * Wrapping a word and then finding the cursor at the end of the document is
     * how a formatting button becomes something people stop using.
     */
    requestAnimationFrame(() => {
      element.focus();
      const from = start + wrap.before.length;
      element.setSelectionRange(from, from + selected.length);
    });
  };

  return (
    <BlockStack gap="200">
      <Text as="span" variant="bodyMd" fontWeight="medium">
        {label}
      </Text>

      <InlineStack gap="100" blockAlign="center">
        {WRAPS.map((wrap) => (
          <Button
            key={wrap.label}
            size="slim"
            disabled={disabled}
            accessibilityLabel={t(wrap.title)}
            onClick={() => apply(wrap)}
          >
            {t(wrap.label)}
          </Button>
        ))}
        <Button size="slim" disabled={disabled} onClick={() => setShowPreview((open) => !open)}>
          {showPreview ? t('richtext.preview.hide') : t('richtext.preview.show')}
        </Button>
      </InlineStack>

      <textarea
        ref={area}
        className="df-input"
        value={value}
        rows={rows}
        disabled={disabled}
        spellCheck
        onChange={(event) => onChange(event.target.value)}
        style={{ width: '100%', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 }}
      />

      {helpText ? (
        <Text as="p" tone="subdued" variant="bodySm">
          {helpText}
        </Text>
      ) : null}

      {showPreview ? (
        <BlockStack gap="100">
          <Text as="span" tone="subdued" variant="bodySm">
            {t('richtext.preview.note')}
          </Text>
          <Box padding="300" background="surfaceSecondary" borderRadius="200">
            {/**
              * Safe to set: `preview.html` came out of the same sanitiser the
              * server runs on save, so what is injected here is the allow-listed
              * subset and nothing else. Rendering the RAW value would be the
              * very hole the sanitiser exists to close.
              */}
            <div
              className="df-rte-preview"
              // eslint-disable-next-line react/no-danger
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          </Box>
          {preview.removed.length > 0 ? (
            <Text as="p" tone="caution" variant="bodySm">
              Saving will remove {preview.removed.join(', ')} — a page body is rendered on your
              storefront as-is, so scripts, embeds and event handlers cannot be stored.
            </Text>
          ) : null}
        </BlockStack>
      ) : null}
    </BlockStack>
  );
}

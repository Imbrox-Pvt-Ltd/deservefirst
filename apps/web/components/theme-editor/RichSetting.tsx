'use client';

/**
 * Web · components/theme-editor/RichSetting.tsx
 * A setting whose value is formatted text, written with buttons.
 *
 * An inline text goes inside a heading or a button, so it is kept without the
 * paragraph the editor needs around it.
 * Layer: web.
 */

import { useRef } from 'react';

import { sanitiseRichText } from '@deservefirst/contracts';
import { RichTextEditor } from '@deservefirst/ui';

/** What the editor made, as an inline setting holds it. Lines stay lines. */
export const toInline = (html: string): string =>
  html
    .replace(/<\/p>\s*<p(?:\s[^>]*)?>/gi, '<br>')
    .replace(/<\/?p(?:\s[^<>]*)?>/gi, '')
    .replace(/^(?:\s|<br\s*\/?>)+$/i, '');

export function RichSetting({
  label, help, inline, value, disabled, onChange,
}: {
  readonly label: string;
  readonly help?: string;
  readonly inline: boolean;
  readonly value: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}) {
  /** The last thing written here: in the editor, and as it will come back. */
  const written = useRef<{ readonly shown: string; readonly kept: readonly string[] } | null>(null);
  // Given back as it was written, or the editor would start again and lose the caret.
  const shown = written.current?.kept.includes(value)
    ? written.current.shown
    : inline && value !== ''
      ? `<p>${value}</p>`
      : value;
  return (
    <RichTextEditor
      label={label}
      helpText={help}
      tools={inline ? 'inline' : 'short'}
      value={shown}
      disabled={disabled}
      onChange={(html) => {
        const next = inline ? toInline(html) : html;
        written.current = { shown: html, kept: [next, sanitiseRichText(next).html] };
        onChange(next);
      }}
    />
  );
}

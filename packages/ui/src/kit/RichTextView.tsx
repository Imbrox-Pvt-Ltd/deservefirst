'use client';

/**
 * UI kit · RichTextView.tsx
 * A formatted text to read beside a form, drawn as the editor draws it.
 *
 * Its links lead nowhere: following one would leave the form being filled in.
 * Layer: ui/kit.
 */

import { useEffect, useRef } from 'react';

import { useTranslate } from '../i18n/provider';
import { toEditable } from './rich-text/serialise';

export interface RichTextViewProps {
  /** What a screen reader calls it, and what it scrolls as. */
  readonly label: string;
  readonly html: string;
}

export function RichTextView({ label, html }: RichTextViewProps) {
  const t = useTranslate();
  const surface = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = surface.current;
    if (!root) return;
    // Cleaned on the way in, by the same function as the editor's own content.
    root.innerHTML = toEditable(html, (title) =>
      title ? t('richtext.video.named', { title }) : t('richtext.video'));
    for (const link of Array.from(root.querySelectorAll('a'))) link.removeAttribute('href');
  }, [html, t]);

  return (
    <div
      ref={surface}
      role="region"
      aria-label={label}
      tabIndex={0}
      dir="auto"
      className="df-rte__surface df-rte__surface--read"
    />
  );
}

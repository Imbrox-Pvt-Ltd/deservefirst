'use client';

/**
 * UI · kit/Link.tsx
 * Text that goes somewhere, or does something.
 *
 * `url` makes an anchor, its absence makes a button. That is not cosmetic: a
 * destination can be middle-clicked, copied and bookmarked, and is announced as
 * a link; an action cannot and is announced as a button. Rendering an anchor
 * with `href="#"` for something that is really an action is the commonest way a
 * keyboard user ends up navigating to nowhere.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { useTranslate } from '../i18n/provider';
import { color } from '../system/colors';

export interface LinkProps {
  readonly url?: string;
  readonly onClick?: () => void;
  /** Opens in a new tab, and says so to a screen reader. */
  readonly external?: boolean;
  /**
   * Drops the underline. For a link that is already unmistakably one — a row
   * title in a table, where every cell in the column is a link and underlining
   * all of them turns the table into a scribble.
   */
  readonly removeUnderline?: boolean;
  readonly children: ReactNode;
}

export function Link({ url, onClick, external, removeUnderline, children }: LinkProps) {
  const t = useTranslate();
  const style = {
    color: color('link'),
    // Underlined by default. Colour alone is not a reliable signal that
    // something is a link, and in a paragraph it is the only other cue there is.
    textDecoration: removeUnderline ? 'none' : 'underline',
    textUnderlineOffset: '2px',
    cursor: 'pointer',
    background: 'none',
    border: 0,
    padding: 0,
    font: 'inherit',
  };

  if (url) {
    return (
      <a
        href={url}
        style={style}
        {...(external
          ? {
              target: '_blank',
              // noopener: the opened page must not get a handle on this one.
              rel: 'noopener noreferrer',
            }
          : {})}
      >
        {children}
        {external ? <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}> {t('kit.link.newTab')}</span> : null}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} style={style}>
      {children}
    </button>
  );
}

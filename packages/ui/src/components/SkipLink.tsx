'use client';

/**
 * UI · components/SkipLink.tsx
 * The first stop of the Tab key: past the navigation, to the page itself.
 * Seen only while it has the focus.
 * Layer: ui.
 */

import { useTranslate } from '../i18n/provider';

/** The id of the frame's `main`, which takes the focus but no stop of its own. */
export const CONTENT_ID = 'df-content';

export function SkipLink() {
  const t = useTranslate();
  return (
    <a
      className="df-skip"
      href={`#${CONTENT_ID}`}
      onClick={(event) => {
        // Moved by hand: the address is the page's own and gets no fragment.
        event.preventDefault();
        document.getElementById(CONTENT_ID)?.focus();
      }}
    >
      {t('chrome.skip')}
    </a>
  );
}

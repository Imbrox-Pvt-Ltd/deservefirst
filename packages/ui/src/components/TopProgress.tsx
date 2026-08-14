'use client';

/**
 * UI · components/TopProgress.tsx
 * The line across the top of the window that says the application is busy.
 *
 * Indeterminate, because we do not know how long anything will take and a bar
 * that claims 70% and stops is worse than one that never claimed. It travels
 * instead — motion is the whole message.
 *
 * Fixed to the viewport and outside every scroll container, so it is visible
 * whatever the page is doing. It never intercepts a click: the screen stays
 * usable while it runs, which is the difference between this and a blocking
 * overlay.
 *
 * Kept mounted and faded rather than unmounted, so a fast request does not
 * flash the bar into existence and out again — the fade out reads as "finished"
 * where a sudden disappearance reads as a glitch.
 * Layer: ui.
 */

import { useGlobalPending } from '../progress/PendingProvider';
import { useTranslate } from '../i18n/provider';

const HEIGHT = 3;

export function TopProgress() {
  const { active } = useGlobalPending();
  /**
   * The one word on this bar, and the only one anybody HEARS rather than sees
   * (**B71-005**). It sits in the frame on every admin page and announced
   * itself in English on a `lang="fr-CA"` document — invisible in a screenshot,
   * which is exactly why it outlived two packs that swept the visible chrome.
   */
  const t = useTranslate();

  return (
    <div
      // `output` with aria-live: a screen reader hears that something started
      // without the bar stealing focus. `aria-hidden` would make it invisible
      // to exactly the people who cannot see the animation.
      role="status"
      aria-live="polite"
      aria-label={active ? t('chrome.loading') : ''}
      style={{
        position: 'fixed',
        insetInlineStart: 0,
        insetBlockStart: 0,
        width: '100%',
        height: HEIGHT,
        // Above the admin chrome, which sits at 20-21.
        zIndex: 100,
        pointerEvents: 'none',
        overflow: 'hidden',
        opacity: active ? 1 : 0,
        transition: 'opacity 200ms ease-out',
      }}
    >
      <div
        style={{
          width: '40%',
          height: '100%',
          borderRadius: HEIGHT,
          background: 'var(--df-brand, #1f6feb)',
          // Only animate while running. A permanently animating element keeps
          // a compositor layer awake and shows up as idle battery use.
          animation: active ? 'df-top-progress 1.1s ease-in-out infinite' : 'none',
        }}
      />
    </div>
  );
}

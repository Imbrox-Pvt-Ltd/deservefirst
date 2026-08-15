'use client';

/**
 * UI · kit/Banner.tsx
 * A message about the page or the thing on it.
 *
 * A critical banner announces itself. `role="alert"` interrupts a screen
 * reader, which is right for "we could not sign you in" appearing after a
 * button press and wrong for a standing note — so the quieter tones use
 * `status`, which waits for a pause.
 *
 * Tone is never the only signal: each carries a short prefix word, because a
 * banner distinguishable only by being pink is not distinguishable to a reader
 * who cannot see pink.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { Button } from './Button';
import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';
import { useTranslate } from '../i18n/provider';

export type BannerTone = 'info' | 'success' | 'warning' | 'critical';

const TONES: Record<BannerTone, { bg: string; fg: string; edge: string; word: string }> = {
  info: { bg: color('surfaceSecondary'), fg: color('text'), edge: color('borderStrong'), word: 'Note' },
  success: { bg: color('successSurface'), fg: color('successText'), edge: color('success'), word: 'Done' },
  warning: { bg: color('warningSurface'), fg: color('warningText'), edge: color('warning'), word: 'Warning' },
  critical: { bg: color('criticalSurface'), fg: color('criticalText'), edge: color('critical'), word: 'Error' },
};

export interface BannerProps {
  readonly tone?: BannerTone;
  /** Shown in bold above the message. Replaces the tone's default word. */
  readonly title?: string;
  /**
   * Shows a close control. Present only when the message is genuinely
   * dismissible — a validation error that can be waved away leaves the form
   * broken and the reason gone.
   */
  readonly onDismiss?: () => void;
  /**
   * One action, inside the banner.
   *
   * Singular on purpose. A message with a choice of remedies is a dialogue, and
   * a banner is not the place to have one — the second button is where a banner
   * turns into a form nobody can dismiss.
   */
  readonly action?: { readonly content: string; readonly onAction: () => void };
  readonly children: ReactNode;
}

export function Banner({ tone = 'info', title, onDismiss, action, children }: BannerProps) {
  const skin = TONES[tone];
  // The close button's name. `×` is announced as "times" or skipped, so this
  // attribute IS the control for anybody not using a mouse (**B72-004**).
  const t = useTranslate();

  return (
    <div
      // Only the critical tone interrupts. See the header.
      role={tone === 'critical' ? 'alert' : 'status'}
      style={{
        boxSizing: 'border-box',
        background: skin.bg,
        color: skin.fg,
        // A leading edge rather than a full border: it survives being placed on
        // any surface, where a 1px outline in a tone colour disappears against
        // some of them.
        borderInlineStart: `3px solid ${skin.edge}`,
        borderRadius: RADIUS['200'],
        padding: `${SPACE['300']} ${SPACE['400']}`,
        fontSize: TYPE.bodyMd.fontSize,
        lineHeight: TYPE.bodyMd.lineHeight,
      }}
    >
      {/* Announced, never drawn. The tone's meaning reaches a screen reader as
          a word, while sighted readers get it from the colour and the edge —
          which is the point: neither audience depends on the other's channel.
          Not rendered at all when a title is given, because the title already
          says what this is and "Error: Error saving" reads as a stutter. */}
      {title ? null : (
        <span
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            whiteSpace: 'nowrap',
          }}
        >
          {skin.word}:
        </span>
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: SPACE['300'] }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {title ? (
            <strong style={{ display: 'block', fontWeight: 650, marginBottom: SPACE['100'] }}>
              {title}
            </strong>
          ) : null}
          {children}

          {action ? (
            <div style={{ marginTop: SPACE['300'] }}>
              <Button size="slim" onClick={action.onAction}>
                {action.content}
              </Button>
            </div>
          ) : null}
        </div>

        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            // Named, because "×" is announced as "times" or skipped entirely.
            aria-label={t('kit.dismiss')}
            style={{
              flexShrink: 0,
              border: 0,
              background: 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: 16,
              lineHeight: 1,
              padding: SPACE['100'],
              fontFamily: 'inherit',
            }}
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}

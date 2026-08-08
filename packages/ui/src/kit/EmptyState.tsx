/**
 * UI · kit/EmptyState.tsx
 * A region with nothing in it, saying why.
 *
 * Built rather than re-exported, and only now that a screen needs one: this
 * name was among the eleven removed from `primitives.ts` for having no usages,
 * and adding it back speculatively would have repeated the mistake.
 *
 * The rule it exists to enforce is that "empty" and "broken" look identical
 * unless something says otherwise. A blank pane is read as a failure, so every
 * empty state here MUST carry a reason, and the description is required for
 * that reason — not optional with a shrug.
 *
 * Two layouts, because the reference uses two. `centered` is the small one that
 * sits inside a list. `split` is the card the reference puts on an otherwise
 * empty page: prose on the left, an illustration on the right, generous
 * padding. The difference is not decoration — a centred paragraph alone on a
 * 1000px page is the "sparse" look, and the split layout is what stops a page
 * with nothing on it from reading as a page that failed to load.
 *
 * The illustrations are ours, drawn here as flat shapes on a 160×120 grid.
 * They are deliberately generic — an envelope, a page, a coin — because an
 * illustration that depicts a feature we have not built is a promise.
 *
 * The action is a link, not a callback: extension code renders through this
 * (§22.2) and a serialisable prop is the only kind that survives the sandbox.
 * Layer: ui.
 */

import type { ReactElement } from 'react';

import { Button } from './Button';
import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';

export type EmptyStateArt = 'inbox' | 'money' | 'layout' | 'people';

export interface EmptyStateProps {
  readonly heading: string;
  /** Required: an empty region with no explanation reads as a broken one. */
  readonly description: string;
  /** A second paragraph, for the part that explains what happens next. */
  readonly detail?: string;
  /** Draws the split layout the reference uses on an empty page. */
  readonly art?: EmptyStateArt;
  /** An optional way out, as a link. */
  readonly action?: { readonly label: string; readonly url: string };
}

/**
 * Flat two-tone shapes rather than line art.
 *
 * `currentColor` at a low opacity for the body and the brand for the accent, so
 * one drawing works on both colour schemes without a second asset — a white
 * line-art illustration disappears on a white card, which is how illustration
 * sets end up duplicated per theme.
 */
const ART: Record<EmptyStateArt, ReactElement> = {
  inbox: (
    <>
      <rect x="16" y="30" width="128" height="66" rx="8" fill="currentColor" opacity="0.08" />
      <path d="M16 44 76 82a8 8 0 0 0 8 0l60-38" stroke="currentColor" strokeOpacity="0.28" strokeWidth="3" fill="none" />
      <rect x="44" y="14" width="72" height="46" rx="6" fill="var(--df-surface)" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <rect x="56" y="28" width="34" height="4" rx="2" fill="currentColor" opacity="0.25" />
      <rect x="56" y="40" width="48" height="4" rx="2" fill="currentColor" opacity="0.15" />
      <circle cx="120" cy="76" r="16" fill="var(--df-brand)" opacity="0.16" />
    </>
  ),
  money: (
    <>
      <rect x="20" y="34" width="120" height="58" rx="8" fill="currentColor" opacity="0.08" />
      <rect x="32" y="22" width="96" height="58" rx="8" fill="var(--df-surface)" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <circle cx="80" cy="51" r="16" fill="var(--df-brand)" opacity="0.18" />
      <path d="M80 43v16M74 47h9a3 3 0 0 1 0 6h-6a3 3 0 0 0 0 6h9" stroke="var(--df-brand)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <rect x="44" y="88" width="72" height="4" rx="2" fill="currentColor" opacity="0.15" />
    </>
  ),
  layout: (
    <>
      <rect x="24" y="18" width="112" height="84" rx="8" fill="var(--df-surface)" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
      <rect x="24" y="18" width="112" height="18" rx="8" fill="var(--df-brand)" opacity="0.16" />
      <rect x="34" y="46" width="34" height="46" rx="4" fill="currentColor" opacity="0.1" />
      <rect x="78" y="46" width="48" height="6" rx="3" fill="currentColor" opacity="0.18" />
      <rect x="78" y="60" width="48" height="6" rx="3" fill="currentColor" opacity="0.12" />
      <rect x="78" y="74" width="30" height="6" rx="3" fill="currentColor" opacity="0.12" />
    </>
  ),
  people: (
    <>
      <rect x="16" y="34" width="128" height="58" rx="8" fill="currentColor" opacity="0.06" />
      <circle cx="62" cy="46" r="16" fill="var(--df-brand)" opacity="0.18" />
      <path d="M38 86c0-12 11-20 24-20s24 8 24 20" fill="currentColor" opacity="0.16" />
      <circle cx="104" cy="52" r="12" fill="currentColor" opacity="0.14" />
      <path d="M86 86c0-9 8-15 18-15s18 6 18 15" fill="currentColor" opacity="0.1" />
    </>
  ),
};

function Illustration({ art }: { art: EmptyStateArt }) {
  return (
    <svg
      width="160"
      height="120"
      viewBox="0 0 160 120"
      // The body shapes are drawn in the text colour at low opacity, so the
      // drawing follows the scheme instead of needing a dark-mode twin.
      style={{ flex: '0 0 auto', color: color('text') }}
      aria-hidden="true"
      focusable="false"
    >
      {ART[art]}
    </svg>
  );
}

export function EmptyState({ heading, description, detail, art, action }: EmptyStateProps) {
  const prose = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: SPACE['200'],
        minWidth: 0,
        // Long explanations are the common case here, and a full-width line of
        // prose is hard to read back to the start of.
        maxWidth: '52ch',
      }}
    >
      <span
        style={{
          fontSize: art ? TYPE.headingLg.fontSize : TYPE.headingMd.fontSize,
          lineHeight: art ? TYPE.headingLg.lineHeight : TYPE.headingMd.lineHeight,
          fontWeight: art ? TYPE.headingLg.fontWeight : TYPE.headingMd.fontWeight,
          letterSpacing: art ? TYPE.headingLg.letterSpacing : undefined,
          color: color('text'),
        }}
      >
        {heading}
      </span>

      <span
        style={{
          fontSize: TYPE.bodyMd.fontSize,
          lineHeight: TYPE.bodyMd.lineHeight,
          color: color('textSecondary'),
        }}
      >
        {description}
      </span>

      {detail ? (
        <span
          style={{
            fontSize: TYPE.bodyMd.fontSize,
            lineHeight: TYPE.bodyMd.lineHeight,
            color: color('textSecondary'),
          }}
        >
          {detail}
        </span>
      ) : null}

      {action ? (
        <div style={{ marginBlockStart: SPACE['200'] }}>
          <Button url={action.url}>{action.label}</Button>
        </div>
      ) : null}
    </div>
  );

  if (!art) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: SPACE['200'],
          // Fills whatever it is given, so it centres inside a pane as readily
          // as inside a card.
          height: '100%',
          minHeight: 160,
          padding: SPACE['600'],
          textAlign: 'center',
        }}
      >
        {prose}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: SPACE['800'],
        // Wraps rather than crushing the prose on a narrow pane; the
        // illustration is the part that can go.
        flexWrap: 'wrap',
        padding: SPACE['800'],
        borderRadius: RADIUS['300'],
      }}
    >
      {prose}
      <Illustration art={art} />
    </div>
  );
}

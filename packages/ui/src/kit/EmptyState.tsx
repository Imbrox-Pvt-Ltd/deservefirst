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
 * The illustrations are ours, drawn here as flat shapes on a 200×150 grid and
 * coloured from tokens so they follow the scheme and the eventual brand pass.
 *
 * The action is a link, not a callback: extension code renders through this
 * (§22.2) and a serialisable prop is the only kind that survives the sandbox.
 * Layer: ui.
 */

import type { ReactElement, ReactNode } from 'react';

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
  /** More than one way out, or one that is a button. Drawn where `action` is. */
  readonly children?: ReactNode;
}

/**
 * Illustrations with real colour, at the weight the reference draws them.
 *
 * The first version was greys at 8–18% opacity, which rendered as a ghost on a
 * white card — technically a split layout, visually an empty card with a smudge
 * in the corner, and the analyst read it as no illustration at all. The
 * reference's are saturated: its envelope samples `#e0b267` and its shield
 * `#3a7e62`. Those two are used here as `--df-art-warm` and the brand, so a
 * later brand pass moves them with everything else.
 *
 * Deliberately generic — an envelope, a coin, a layout, two people. An
 * illustration depicting a feature we have not built is a promise.
 */
const ART: Record<EmptyStateArt, ReactElement> = {
  inbox: (
    <>
      <rect x="22" y="52" width="156" height="86" rx="10" fill="var(--df-art-warm)" />
      <path d="M22 60 88 112a12 12 0 0 0 24 0l66-52" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="4" />
      <rect x="52" y="14" width="96" height="74" rx="8" fill="#ffffff" stroke="var(--df-art-line)" strokeWidth="2" />
      <rect x="68" y="34" width="48" height="6" rx="3" fill="var(--df-art-line)" />
      <rect x="68" y="50" width="64" height="6" rx="3" fill="var(--df-art-line)" opacity="0.6" />
      <path d="M148 66a26 26 0 1 1 0 52 26 26 0 0 1 0-52Z" fill="var(--df-brand)" />
      <path d="M138 92l7 7 14-14" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  money: (
    <>
      <rect x="26" y="58" width="148" height="72" rx="10" fill="var(--df-art-warm)" />
      <rect x="40" y="26" width="120" height="76" rx="10" fill="#ffffff" stroke="var(--df-art-line)" strokeWidth="2" />
      <circle cx="100" cy="64" r="26" fill="var(--df-brand)" />
      <path d="M100 50v28M92 57a6 6 0 0 1 6-5h6a5 5 0 0 1 0 10h-8a5 5 0 0 0 0 10h7a6 6 0 0 0 6-5" fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="56" y="112" width="88" height="7" rx="3.5" fill="#ffffff" opacity="0.7" />
    </>
  ),
  layout: (
    <>
      <rect x="26" y="22" width="148" height="112" rx="10" fill="#ffffff" stroke="var(--df-art-line)" strokeWidth="2" />
      <path d="M26 32a10 10 0 0 1 10-10h128a10 10 0 0 1 10 10v18H26V32Z" fill="var(--df-brand)" />
      <rect x="40" y="64" width="46" height="58" rx="6" fill="var(--df-art-warm)" />
      <rect x="100" y="64" width="60" height="8" rx="4" fill="var(--df-art-line)" />
      <rect x="100" y="82" width="60" height="8" rx="4" fill="var(--df-art-line)" opacity="0.7" />
      <rect x="100" y="100" width="38" height="8" rx="4" fill="var(--df-art-line)" opacity="0.5" />
    </>
  ),
  people: (
    <>
      <rect x="20" y="60" width="160" height="74" rx="12" fill="var(--df-art-warm)" opacity="0.45" />
      <circle cx="76" cy="56" r="24" fill="var(--df-brand)" />
      <path d="M40 122c0-18 16-30 36-30s36 12 36 30" fill="var(--df-brand)" opacity="0.75" />
      <circle cx="132" cy="66" r="17" fill="#ffffff" stroke="var(--df-art-line)" strokeWidth="2" />
      <path d="M108 122c0-13 11-22 24-22s24 9 24 22" fill="#ffffff" stroke="var(--df-art-line)" strokeWidth="2" />
    </>
  ),
};

function Illustration({ art }: { art: EmptyStateArt }) {
  return (
    <svg
      width="200"
      height="150"
      viewBox="0 0 200 150"
      style={{ flex: '0 0 auto' }}
      aria-hidden="true"
      focusable="false"
    >
      {ART[art]}
    </svg>
  );
}

export function EmptyState({ heading, description, detail, art, action, children }: EmptyStateProps) {
  const prose = (
    <div
      className="df-empty__words"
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
      {children ? <div style={{ marginBlockStart: SPACE['200'] }}>{children}</div> : null}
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
      className="df-empty--art"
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

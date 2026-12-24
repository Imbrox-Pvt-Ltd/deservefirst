'use client';

/**
 * UI · components/AuthShell.tsx
 * The frame every screen that runs WITHOUT a session sits in.
 *
 * Sign in, register, reset a password, accept an invite — none of them have a
 * store, a navigation rail or a top bar, because none of those mean anything
 * until we know who is asking. The reference draws these as a white card on a
 * near-black field with the mark above it, and that is what this is.
 *
 * BUILT FROM THE DESIGN SYSTEM, NOT FROM CSS. An earlier version drew this by
 * hand — its own radii, its own greys, its own type sizes — and no amount of
 * adjusting those numbers made it match, because they were never the reference's
 * numbers. Every value here now comes from a design-system component or token:
 * the card is the system's surface, the backdrop is its
 * own inverse surface. Matching is then not something we maintain.
 *
 * Deliberately not Polaris `Page`. `Page` renders admin page chrome — a title
 * row, action slots, breadcrumbs — which is the furniture of a screen you have
 * already signed in to. Using it here put an admin header above a login form.
 *
 * What is measured rather than taken from a component, the frame itself, is in
 * the `df-auth` block of the stylesheet: the mark near the top, the card under
 * it, and help at the foot of the window rather than under the card.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { StreamedContent } from './StreamedContent';
import { Box } from '../primitives';
import { useWindowTitle } from './window-title';
import { useTranslate } from '../i18n/provider';

export interface AuthShellProps {
  readonly brandName: string;
  /**
   * Writes the name beside the mark. For a screen whose card does not say it,
   * such as the first one after signing up.
   */
  readonly showName?: boolean;
  /** The heading inside the card — "Log in", "Create your account". */
  readonly title: string;
  /** One line under the heading. Optional: not every step needs explaining. */
  readonly subtitle?: ReactNode;
  /**
   * The last row INSIDE the card — "New here? Get started".
   *
   * Inside rather than under it, because it is an alternative to the action
   * above it. Floating loose on the backdrop it reads as page furniture, and
   * the one person who needs it is the one who cannot use the form.
   */
  readonly footer?: ReactNode;
  /**
   * Sits between the card and the page note — the reference puts the country
   * selector here. Outside the card because it is not part of the form: it
   * chooses a market, and inside it would read as another required field.
   */
  readonly below?: ReactNode;
  /** Help and legal, under the card, quiet. Present on every auth screen. */
  readonly pageNote?: ReactNode;
  /** `page` sets the heading on the backdrop, over a card that holds only the form. */
  readonly heading?: 'card' | 'page';
  readonly children: ReactNode;
}

export function AuthShell({
  brandName,
  showName = false,
  title,
  subtitle,
  footer,
  below,
  pageNote,
  heading = 'card',
  children,
}: AuthShellProps) {
  /**
   * The sign-in chrome resolves its own keys (**B73-003**).
   *
   * Every screen this frames is either a client component that could call the
   * hook itself or a SERVER page that cannot — `verify-email` and `invitation`
   * are pages, not components, and a hook there is not an option. Resolving
   * here costs one line and unblocks both, and it is safe in a way the kit's
   * `Page` is not: an auth screen's title is always chrome, never a record a
   * merchant named. `t()` returns anything it does not recognise unchanged, so
   * a caller still passing a sentence keeps working (**B38-002**).
   */
  const t = useTranslate();
  useWindowTitle(t(title), { brand: brandName });

  const words = (
    <div className={heading === 'page' ? 'df-auth__head df-auth__head--page' : 'df-auth__head'}>
      <h1 className="df-auth__title">{t(title)}</h1>
      {subtitle ? (
        <p className="df-auth__sub">{typeof subtitle === 'string' ? t(subtitle) : subtitle}</p>
      ) : null}
    </div>
  );

  return (
    <div className="df-auth">
      {/**
       * The mark, drawn rather than loaded.
       *
       * An <img> here is a request that can fail, on the one screen that must
       * render when very little else works — a broken image above a login form
       * reads as a broken site. It carries no wordmark: the card says "Continue
       * to <brand>" a few lines down, and saying it twice crowds the one thing
       * above the fold that is meant to be calm.
       */}
      <span aria-label={brandName} role="img" className="df-auth__mark">
        {brandName.trim().charAt(0).toUpperCase()}
      </span>
      {showName ? (
        <span aria-hidden className="df-auth__name">
          {brandName}
        </span>
      ) : null}

      {heading === 'page' ? words : null}
      <div className="df-auth__card">
        {heading === 'page' ? null : words}
        <StreamedContent>{children}</StreamedContent>
        {footer ? <Box>{footer}</Box> : null}
      </div>

      {below ? <div className="df-auth__below">{below}</div> : null}
      {pageNote ? <div className="df-auth__foot">{pageNote}</div> : null}
    </div>
  );
}

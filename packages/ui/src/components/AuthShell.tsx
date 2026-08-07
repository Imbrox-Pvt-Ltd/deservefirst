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
 * the card is `Card`, the heading is a `Text` variant, the backdrop is the
 * system's own inverse surface. Matching is then not something we maintain.
 *
 * Deliberately not Polaris `Page`. `Page` renders admin page chrome — a title
 * row, action slots, breadcrumbs — which is the furniture of a screen you have
 * already signed in to. Using it here put an admin header above a login form.
 *
 * The only hand-written CSS left is the full-viewport centring, which is layout
 * mechanics with no component equivalent.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { BlockStack, Box, Card, Text } from '../primitives';

export interface AuthShellProps {
  readonly brandName: string;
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
  readonly children: ReactNode;
}

/** Matches the reference's card. Not a token: the system has no width scale. */
const CARD_WIDTH = 480;

export function AuthShell({
  brandName,
  title,
  subtitle,
  footer,
  below,
  pageNote,
  children,
}: AuthShellProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        /**
         * The system's own inverse surface, not a colour picked to look like
         * it. This is the same value the reference uses because it is the same
         * token, which is the whole point of going through the design system.
         */
        background: 'var(--p-color-bg-inverse)',
        padding: 'var(--p-space-1200) var(--p-space-400)',
      }}
    >
      {/**
       * The mark, drawn rather than loaded.
       *
       * An <img> here is a request that can fail, on the one screen that must
       * render when very little else works — a broken image above a login form
       * reads as a broken site. It carries no wordmark: the card says "Continue
       * to <brand>" a few lines down, and saying it twice crowds the one thing
       * above the fold that is meant to be calm.
       */}
      <span
        aria-label={brandName}
        role="img"
        style={{
          width: 64,
          height: 64,
          flexShrink: 0,
          marginBottom: 'var(--p-space-1000)',
          borderRadius: 'var(--p-border-radius-400)',
          background: 'var(--p-color-bg-fill-brand)',
          color: 'var(--p-color-text-brand-on-bg-fill)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 'var(--p-font-size-750)',
          fontWeight: 'var(--p-font-weight-bold)',
          lineHeight: 1,
        }}
      >
        {brandName.trim().charAt(0).toUpperCase()}
      </span>

      <div style={{ width: '100%', maxWidth: CARD_WIDTH }}>
        {/**
         * `Card` rather than a styled div, so its surface, radius, border and
         * shadow are the system's and cannot drift from the rest of the admin.
         */}
        <Card padding="1000">
          <BlockStack gap="600">
            <BlockStack gap="100">
              <Text as="h1" variant="headingXl">
                {title}
              </Text>
              {subtitle ? (
                <Text as="p" variant="bodyMd" tone="subdued">
                  {subtitle}
                </Text>
              ) : null}
            </BlockStack>

            {children}

            {footer ? <Box>{footer}</Box> : null}
          </BlockStack>
        </Card>
      </div>

      {below ? (
        <div style={{ marginTop: 'var(--p-space-500)', display: 'flex', justifyContent: 'center' }}>
          {below}
        </div>
      ) : null}

      {pageNote ? (
        <div
          style={{
            marginTop: 'var(--p-space-800)',
            maxWidth: CARD_WIDTH,
            textAlign: 'center',
            /**
             * The system's text colour FOR an inverse surface. `tone="subdued"`
             * would be correct on a white card and invisible here.
             */
            color: 'var(--p-color-text-inverse-secondary)',
            fontFamily: 'var(--p-font-family-sans)',
            fontSize: 'var(--p-font-size-325)',
            lineHeight: 'var(--p-font-line-height-500)',
          }}
        >
          {pageNote}
        </div>
      ) : null}
    </div>
  );
}

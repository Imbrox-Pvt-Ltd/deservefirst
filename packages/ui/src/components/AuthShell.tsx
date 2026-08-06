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
 * Deliberately not Polaris `Page`. `Page` renders admin page chrome — a title
 * row, action slots, breadcrumbs — which is the furniture of a screen you have
 * already signed in to. Using it here put an admin header above a login form.
 *
 * The layout is drawn here rather than composed from primitives for the same
 * reason `AdminFrame` is: it is chrome, it is drawn once, and no screen can
 * drift from it. Everything INSIDE the card is still design-system components.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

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
  /** Help and legal, under the card, quiet. Present on every auth screen. */
  readonly pageNote?: ReactNode;
  readonly children: ReactNode;
}

export function AuthShell({
  brandName,
  title,
  subtitle,
  footer,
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
        background: 'var(--df-color-auth-backdrop, #0d1117)',
        padding: '48px 20px',
        boxSizing: 'border-box',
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
          width: 56,
          height: 56,
          borderRadius: 16,
          background: 'var(--p-color-bg-fill-brand, #1f6feb)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--p-color-text-brand-on-bg-fill, #fff)',
          fontSize: 28,
          fontWeight: 700,
          lineHeight: 1,
          marginBottom: 40,
          flexShrink: 0,
        }}
      >
        {brandName.trim().charAt(0).toUpperCase()}
      </span>

      <div
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--p-color-bg-surface, #fff)',
          // No border. On a near-black field the card is already separated by
          // 20:1 of contrast, and an outline on top of that reads as a seam.
          borderRadius: 16,
          padding: 40,
          boxSizing: 'border-box',
          boxShadow: '0 4px 24px rgba(0,0,0,0.28)',
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.2,
            color: 'var(--p-color-text, #303030)',
          }}
        >
          {title}
        </h1>
        {subtitle ? (
          <p
            style={{
              margin: '4px 0 0',
              fontSize: 14,
              lineHeight: 1.4,
              color: 'var(--p-color-text-secondary, #616161)',
            }}
          >
            {subtitle}
          </p>
        ) : null}

        <div style={{ marginTop: 28 }}>{children}</div>

        {footer ? <div style={{ marginTop: 28, fontSize: 14 }}>{footer}</div> : null}
      </div>

      {pageNote ? (
        <div
          style={{
            marginTop: 32,
            maxWidth: 480,
            textAlign: 'center',
            fontSize: 13,
            lineHeight: 1.5,
            // Not pure white. This is the least important text on the screen
            // and it sits on the highest-contrast background we have.
            color: 'rgba(255,255,255,0.62)',
          }}
        >
          {pageNote}
        </div>
      ) : null}
    </div>
  );
}

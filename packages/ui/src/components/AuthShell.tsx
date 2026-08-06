'use client';

/**
 * UI · components/AuthShell.tsx
 * The frame every screen that runs WITHOUT a session sits in.
 *
 * Sign in, register, reset a password, accept an invite — none of them have a
 * store, a navigation rail or a top bar, because none of those mean anything
 * until we know who is asking. The reference draws these as a centred card on a
 * tinted field with the wordmark above it, and that is what this is.
 *
 * Deliberately not Polaris `Page`. `Page` renders admin page chrome — a title
 * row, action slots, breadcrumbs — which is the furniture of a screen you have
 * already signed in to. Using it here put an admin header above a login form,
 * which is why the current sign-in looks like a settings page.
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
  readonly subtitle?: string;
  /** Links under the card — "Create an account", "Forgot password". */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

export function AuthShell({ brandName, title, subtitle, footer, children }: AuthShellProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        /**
         * A tinted field rather than white.
         *
         * The card has to read as a surface sitting ON something. On a white
         * background its border is the only thing separating it from the page,
         * which at small sizes reads as a form floating in nothing.
         */
        background: 'var(--p-color-bg-surface-secondary, #f1f1f1)',
        padding: '48px 20px',
      }}
    >
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            marginBottom: 24,
          }}
        >
          {/**
           * The mark, drawn rather than loaded.
           *
           * An <img> here is a request that can fail, on the one screen that
           * must render when very little else works — a broken image above a
           * login form reads as a broken site.
           */}
          <span
            aria-hidden
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              background: 'var(--p-color-bg-fill-brand, #1a1a1a)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: 15,
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            {brandName.trim().charAt(0).toUpperCase()}
          </span>
          <span
            style={{
              fontSize: 17,
              fontWeight: 650,
              letterSpacing: '-0.01em',
              color: 'var(--p-color-text, #303030)',
            }}
          >
            {brandName}
          </span>
        </div>

        <div
          style={{
            background: 'var(--p-color-bg-surface, #fff)',
            border: '1px solid var(--p-color-border, #e3e3e3)',
            borderRadius: 12,
            padding: '28px 24px',
            boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
          }}
        >
          <h1
            style={{
              margin: '0 0 4px',
              fontSize: 20,
              fontWeight: 650,
              letterSpacing: '-0.01em',
              color: 'var(--p-color-text, #303030)',
            }}
          >
            {title}
          </h1>
          {subtitle ? (
            <p style={{ margin: '0 0 20px', color: 'var(--p-color-text-secondary, #616161)' }}>
              {subtitle}
            </p>
          ) : (
            <div style={{ height: 16 }} />
          )}
          {children}
        </div>

        {footer ? (
          <div
            style={{
              marginTop: 20,
              textAlign: 'center',
              color: 'var(--p-color-text-secondary, #616161)',
            }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

'use client';

/**
 * UI · kit/Page.tsx
 * The header and width of one admin screen.
 *
 * The `h1` lives here and nowhere else. One per document is what lets a screen
 * reader answer "where am I", and a title that each screen renders for itself
 * is how a page ends up with two or none.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { useTranslate } from '../i18n/provider';
import { SPACE } from '../system/scales';
import { Button } from './Button';
import { InlineStack } from './Stack';
import { Text } from './Text';

/** A descriptor is a plain object; anything else is already a node. */
function isAction(value: unknown): value is PageAction {
  return typeof value === 'object' && value !== null && 'content' in value;
}

function renderAction(action: PageAction, variant: 'primary' | 'secondary', position = 0) {
  return (
    <Button
      // By place, not by label: a button that turns from Suspend into
      // Reactivate is the same button, and keeps the focus that is on it.
      key={position}
      variant={action.destructive ? 'critical' : variant}
      url={action.url}
      external={action.external}
      formId={action.formId}
      disabled={action.disabled}
      loading={action.loading}
      onClick={action.onAction}
    >
      {action.content}
    </Button>
  );
}

export interface PageAction {
  readonly content: string;
  readonly onAction?: () => void;
  readonly url?: string;
  /** Leaves the admin, so it opens in a new tab. See `Button`. */
  readonly external?: boolean;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  /**
   * Marks an action that removes or cannot be undone. Rendered critical, so
   * "Delete" does not sit in the same grey as "Duplicate" — the one that ends
   * something should not look like the one that copies it.
   */
  readonly destructive?: boolean;
  /**
   * The form this action submits, when the fields live below the header.
   *
   * Without it the header button and the form are unrelated and Enter in a
   * field does nothing.
   */
  readonly formId?: string;
}

export interface PageProps {
  readonly title?: string;
  readonly subtitle?: string;
  /** Beside the title — a status badge for the thing being edited. */
  readonly titleMetadata?: ReactNode;
  /** A narrower measure, for a single column of prose or a short form. */
  readonly narrowWidth?: boolean;
  /** A labelled way back. Not a browser-back button — that already exists. */
  readonly backAction?: { readonly content?: string; readonly onAction?: () => void; readonly url?: string };
  /**
   * Either a descriptor or rendered nodes.
   *
   * Descriptors exist because a screen usually wants to SAY what the action is
   * and let the page decide how a page-level action looks. Nodes stay allowed
   * for the screen that needs something the descriptor cannot express.
   */
  readonly primaryAction?: PageAction | ReactNode;
  readonly secondaryActions?: readonly PageAction[] | ReactNode;
  /**
   * Widens to fill. Off by default: a line of body text past about 90
   * characters is measurably harder to track back from, and most admin screens
   * are text. Tables ask for it.
   */
  readonly fullWidth?: boolean;
  readonly children: ReactNode;
}

export function Page({
  title,
  subtitle,
  titleMetadata,
  narrowWidth,
  backAction,
  primaryAction,
  secondaryActions,
  fullWidth,
  children,
}: PageProps) {
  // The back link's word when the screen does not give it one — a FALLBACK,
  // which is a shape a sweep for `content="Back"` never sees (**B73-004**).
  const t = useTranslate();

  return (
    /**
     * Measure and padding come from the stylesheet so a shell can set its own —
     * the partner chrome runs wider and starts beside the rail. Inline values
     * could not be overridden by any rule, which is why every surface had the
     * store admin's 1000px centred column whether it suited it or not.
     */
    <div
      className={`df-page${fullWidth ? ' df-page--full' : ''}${narrowWidth ? ' df-page--narrow' : ''}`}
      // What a merchant calls something may have no space to break at.
      style={{ overflowWrap: 'break-word' }}
    >
      {title || backAction || primaryAction ? (
        <div style={{ marginBottom: SPACE['500'] }}>
          {backAction ? (
            <div style={{ marginBottom: SPACE['200'] }}>
              <a
                href={backAction.url ?? '#'}
                onClick={
                  backAction.onAction
                    ? (event) => {
                        // Only intercept when there is a handler; otherwise the
                        // href is the real destination and should be followed.
                        if (!backAction.url) event.preventDefault();
                        backAction.onAction?.();
                      }
                    : undefined
                }
                style={{ color: color('link'), textDecoration: 'none', fontSize: 13 }}
              >
                ← {backAction.content ?? t('kit.back')}
              </a>
            </div>
          ) : null}

          <InlineStack align="space-between" gap="400" blockAlign="start">
            <div style={{ minWidth: 0 }}>
              {/* The class is what lets a shell set its own title scale: the
                  store admin's 24px is right for a merchant's workspace and too
                  large for the reference's partner pages, which sit at 20px. */}
              {title ? (
                <InlineStack gap="200">
                  <span className="df-page__title" style={{ overflowWrap: 'anywhere' }}>
                    <Text as="h1" variant="headingXl">
                      {title}
                    </Text>
                  </span>
                  {titleMetadata}
                </InlineStack>
              ) : null}
              {subtitle ? (
                <Text as="p" variant="bodyMd" tone="subdued">
                  {subtitle}
                </Text>
              ) : null}
            </div>

            {primaryAction || secondaryActions ? (
              <InlineStack gap="200" wrap={false}>
                {Array.isArray(secondaryActions)
                  ? (secondaryActions as readonly PageAction[]).map((action, position) =>
                      renderAction(action, 'secondary', position),
                    )
                  : (secondaryActions as ReactNode)}
                {isAction(primaryAction)
                  ? renderAction(primaryAction, 'primary')
                  : (primaryAction as ReactNode)}
              </InlineStack>
            ) : null}
          </InlineStack>
        </div>
      ) : null}

      {children}
    </div>
  );
}

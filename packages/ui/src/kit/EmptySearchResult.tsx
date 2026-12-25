/**
 * UI · kit/EmptySearchResult.tsx
 * Nothing matched.
 *
 * Says what to DO, not merely that there is nothing. "No products found" leaves
 * somebody staring at a screen wondering whether the store is empty or the
 * filter is wrong; the description is what tells them which.
 *
 * Every list draws its empty state with this: a small drawing, a heading, one
 * line, one button.
 * Layer: ui.
 */

import type { ReactElement, ReactNode } from 'react';

import { Button } from './Button';
import { BlockStack } from './Stack';
import { Text } from './Text';

export interface EmptySearchResultProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: { readonly label: string; readonly onAction: () => void; readonly primary?: boolean };
  /** `empty` where there is nothing yet, `search` where nothing matches. */
  readonly art?: 'empty' | 'search';
  /** Instead of `action`, for a control that is more than a button, such as a file chooser. */
  readonly children?: ReactNode;
}

/** Ours: an open tray with rows to come, and a glass over them. */
const ART: Record<'empty' | 'search', ReactElement> = {
  empty: (
    <>
      <rect x="22" y="6" width="76" height="52" rx="8" fill="var(--df-surface)" stroke="var(--df-art-line)" strokeWidth="1.5" />
      <rect x="33" y="17" width="10" height="10" rx="3" fill="var(--df-art-warm)" />
      <rect x="50" y="19" width="36" height="5" rx="2.5" fill="var(--df-art-line)" />
      <rect x="33" y="33" width="10" height="10" rx="3" fill="var(--df-art-warm)" opacity="0.55" />
      <rect x="50" y="35" width="26" height="5" rx="2.5" fill="var(--df-art-line)" opacity="0.6" />
      <path d="M10 48h28a5 5 0 0 1 5 4 5 5 0 0 0 5 4h24a5 5 0 0 0 5-4 5 5 0 0 1 5-4h28v20a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8Z" fill="var(--df-brand)" />
    </>
  ),
  search: (
    <>
      <rect x="18" y="8" width="66" height="62" rx="8" fill="var(--df-surface)" stroke="var(--df-art-line)" strokeWidth="1.5" />
      <rect x="30" y="21" width="42" height="5" rx="2.5" fill="var(--df-art-line)" />
      <rect x="30" y="34" width="30" height="5" rx="2.5" fill="var(--df-art-line)" opacity="0.7" />
      <rect x="30" y="47" width="36" height="5" rx="2.5" fill="var(--df-art-line)" opacity="0.5" />
      <circle cx="78" cy="44" r="17" fill="var(--df-art-warm)" stroke="var(--df-brand)" strokeWidth="5" />
      <path d="m91 57 13 13" stroke="var(--df-brand)" strokeWidth="6" strokeLinecap="round" />
    </>
  ),
};

export function EmptySearchResult({ title, description, action, art, children }: EmptySearchResultProps) {
  return (
    <BlockStack gap="200" inlineAlign="center">
      {art ? (
        <svg width="120" height="80" viewBox="0 0 120 80" aria-hidden="true" focusable="false">{ART[art]}</svg>
      ) : null}
      <Text as="p" variant="headingMd" alignment="center">
        {title}
      </Text>
      {description ? (
        <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
          {description}
        </Text>
      ) : null}
      {action ? (
        <Button variant={action.primary ? 'primary' : undefined} onClick={action.onAction}>
          {action.label}
        </Button>
      ) : null}
      {children}
    </BlockStack>
  );
}

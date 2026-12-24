/**
 * UI · kit/EmptySearchResult.tsx
 * Nothing matched.
 *
 * Says what to DO, not merely that there is nothing. "No products found" leaves
 * somebody staring at a screen wondering whether the store is empty or the
 * filter is wrong; the description is what tells them which.
 *
 * Every list draws its empty state with this: a heading, one line, one button.
 * Layer: ui.
 */

import { Button } from './Button';
import { BlockStack } from './Stack';
import { Text } from './Text';

export interface EmptySearchResultProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: { readonly label: string; readonly onAction: () => void; readonly primary?: boolean };
}

export function EmptySearchResult({ title, description, action }: EmptySearchResultProps) {
  return (
    <BlockStack gap="200" inlineAlign="center">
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
    </BlockStack>
  );
}

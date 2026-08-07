/**
 * UI · kit/EmptySearchResult.tsx
 * Nothing matched.
 *
 * Says what to DO, not merely that there is nothing. "No products found" leaves
 * somebody staring at a screen wondering whether the store is empty or the
 * filter is wrong; the description is what tells them which.
 * Layer: ui.
 */

import { BlockStack } from './Stack';
import { Text } from './Text';

export interface EmptySearchResultProps {
  readonly title: string;
  readonly description?: string;
}

export function EmptySearchResult({ title, description }: EmptySearchResultProps) {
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
    </BlockStack>
  );
}

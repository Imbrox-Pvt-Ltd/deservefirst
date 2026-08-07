/**
 * UI · kit/ButtonGroup.tsx
 * Buttons that belong together.
 *
 * Spacing only — it does not restyle its children. A group that reaches into
 * its buttons to make them look joined has to know what a button is, and then
 * every new variant breaks it.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { InlineStack } from './Stack';

export interface ButtonGroupProps {
  readonly gap?: 'tight' | 'loose';
  readonly children: ReactNode;
}

export function ButtonGroup({ gap = 'tight', children }: ButtonGroupProps) {
  return (
    <InlineStack gap={gap === 'tight' ? '200' : '400'} wrap={false}>
      {children}
    </InlineStack>
  );
}

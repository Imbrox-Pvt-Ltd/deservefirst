'use client';

/**
 * UI · kit/ContextualSaveBar.tsx
 * "You have unsaved changes" — the bar that appears when a form is dirty.
 *
 * Pinned to the top and above everything, because its job is to be findable
 * from anywhere on a long form. Somebody who has scrolled to the bottom of a
 * product page should not have to hunt for the save button.
 *
 * `role="region"` with a name, so it is reachable by landmark navigation rather
 * than only by scrolling to it — the whole point is that it is always there.
 * Layer: ui.
 */

import { color } from '../system/colors';
import { SPACE } from '../system/scales';
import { Button } from './Button';
import { InlineStack } from './Stack';
import { Text } from './Text';

export interface ContextualSaveBarProps {
  readonly message?: string;
  readonly saveAction?: {
    readonly onAction: () => void;
    readonly loading?: boolean;
    readonly disabled?: boolean;
    /**
     * The form this saves, when the fields are elsewhere on the page.
     *
     * It also makes the browser's implicit submission work: a form with no
     * submit button among its elements does not submit on Enter, and this bar
     * floats outside the form it belongs to.
     */
    readonly formId?: string;
  };
  readonly discardAction?: { readonly onAction: () => void };
}

export function ContextualSaveBar({
  message = 'Unsaved changes',
  saveAction,
  discardAction,
}: ContextualSaveBarProps) {
  return (
    <div
      role="region"
      aria-label={message}
      style={{
        position: 'sticky',
        insetBlockStart: 0,
        // Above the page content, below a modal. The admin chrome sits at 20.
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: SPACE['400'],
        padding: `${SPACE['200']} ${SPACE['400']}`,
        background: color('inverseBg'),
        color: color('inverseText'),
      }}
    >
      <Text as="span" variant="bodyMd" tone="onBrand">
        {message}
      </Text>

      <InlineStack gap="200" wrap={false}>
        {discardAction ? (
          <Button size="slim" onClick={discardAction.onAction}>
            Discard
          </Button>
        ) : null}
        {saveAction ? (
          <Button
            variant="primary"
            size="slim"
            loading={saveAction.loading}
            disabled={saveAction.disabled}
            formId={saveAction.formId}
            onClick={saveAction.onAction}
          >
            Save
          </Button>
        ) : null}
      </InlineStack>
    </div>
  );
}

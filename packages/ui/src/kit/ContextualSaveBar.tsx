'use client';

/**
 * UI · kit/ContextualSaveBar.tsx
 * "You have unsaved changes" — the bar that appears when a form is dirty.
 *
 * A dark pill that floats at the top of the page, above everything, because its
 * job is to be findable from anywhere on a long form. Somebody who has scrolled to the bottom of a
 * product page should not have to hunt for the save button.
 *
 * `role="region"` with a name, so it is reachable by landmark navigation rather
 * than only by scrolling to it — the whole point is that it is always there.
 *
 * Discard asks first. It sits next to Save, it cannot be undone, and the bar is
 * only here when there is something to lose.
 * Layer: ui.
 */

import { useState } from 'react';

import { useTranslate } from '../i18n/provider';
import { SPACE } from '../system/scales';
import { Button } from './Button';
import { Modal } from './Modal';
import { InlineStack } from './Stack';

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
  /** Runs once the person has confirmed, or at once when nothing was written that could be lost. */
  readonly discardAction?: { readonly onAction: () => void; readonly atOnce?: boolean };
}

export function ContextualSaveBar({
  message,
  saveAction,
  discardAction,
}: ContextualSaveBarProps) {
  /**
   * The bar's own three words, which were a default parameter and two literal
   * children (**B73-004**). The default could not be reached from the body —
   * it is bound before the body runs — so a French form carried an English
   * landmark name AND an English Save button while every attribute in the file
   * was already keyed.
   */
  const t = useTranslate();
  const label = message ?? t('kit.saveBar.unsaved');
  const [asking, setAsking] = useState(false);

  return (
    <>
      <div
        role="region"
        aria-label={label}
        className="df-savebar"
        // French needs two lines on a phone; without this the page scrolled sideways.
        style={{ flexWrap: 'wrap', gap: `${SPACE['100']} ${SPACE['600']}` }}
      >
        <span className="df-savebar__long">{label}</span>
        {/* The region already carries the whole of it. */}
        <span className="df-savebar__short" aria-hidden="true">{t('kit.saveBar.short')}</span>

        <InlineStack gap="100">
          {discardAction ? (
            <Button size="slim" onClick={() => (discardAction.atOnce ? discardAction.onAction() : setAsking(true))}>
              {t('kit.discard')}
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
              {t('kit.save')}
            </Button>
          ) : null}
        </InlineStack>
      </div>

      {/* Beside the bar, not in it: the bar has colours of its own. */}
      {discardAction ? (
        <Modal
          open={asking}
          destructive
          title={t('kit.discard.title')}
          onClose={() => setAsking(false)}
          primaryAction={{
            content: t('kit.discard.confirm'),
            onAction: () => {
              setAsking(false);
              discardAction.onAction();
            },
          }}
          secondaryAction={{ content: t('kit.discard.keep'), onAction: () => setAsking(false) }}
        >
          {t('kit.discard.body')}
        </Modal>
      ) : null}
    </>
  );
}

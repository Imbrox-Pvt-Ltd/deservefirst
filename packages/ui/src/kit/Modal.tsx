'use client';

/**
 * UI · kit/Modal.tsx
 * A dialog that must be answered before the page continues.
 *
 * Built rather than re-exported, and only now that a screen needs one — the
 * note in `primitives.ts` said to add these back when something did. What
 * needed it was bulk archive: the list had an Archive action that opened a
 * dialog nobody rendered, so pressing it changed the URL and nothing else.
 *
 * `<dialog showModal>` rather than a hand-rolled overlay. The browser gives us
 * the focus trap, the inertness of the rest of the page, Escape, and the
 * top-layer stacking that otherwise turns into a z-index argument. Reproducing
 * any of that by hand is how modals end up letting you tab into the page
 * underneath.
 *
 * DESTRUCTIVE MODALS DO NOT CLOSE ON A BACKDROP CLICK. Escape and Cancel are
 * deliberate; a stray click beside the dialog is not, and dismissing a
 * confirmation on one is indistinguishable from answering it.
 * Layer: ui.
 */

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import { Button } from './Button';
import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';

export interface ModalAction {
  readonly content: string;
  readonly onAction: () => void;
  readonly loading?: boolean;
  readonly disabled?: boolean;
}

export interface ModalProps {
  readonly open: boolean;
  readonly title: string;
  /** Called for Escape, the Cancel button, and a backdrop click when allowed. */
  readonly onClose: () => void;
  readonly primaryAction?: ModalAction;
  readonly secondaryAction?: ModalAction;
  /**
   * Renders the primary action as destructive and stops backdrop dismissal.
   * One flag, because the two always belong together.
   */
  readonly destructive?: boolean;
  /** Room for pictures side by side. The default suits a question. */
  readonly size?: 'default' | 'large';
  readonly children?: ReactNode;
}

export function Modal({
  open,
  title,
  onClose,
  primaryAction,
  secondaryAction,
  destructive,
  size = 'default',
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  /**
   * Closed before it is taken off the page, because closing is what gives focus
   * back to the control that opened it. A caller that stops rendering an open
   * dialog, instead of passing `open={false}`, used to leave a keyboard at the
   * top of the document. A layout effect's cleanup runs while the element is
   * still attached; an ordinary effect's runs after, when closing does nothing.
   */
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    /**
     * Escape is the browser's, and it closes the dialog without telling React.
     * Without this the element is shut while `open` is still true, and the next
     * attempt to open it does nothing because the state never changed.
     */
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(event) => {
        // The backdrop is the dialog element itself; a click on the panel
        // stops at the panel. Never for a destructive confirmation.
        if (destructive) return;
        if (event.target === ref.current) onClose();
      }}
      style={{
        padding: 0,
        border: 0,
        borderRadius: RADIUS['300'],
        background: color('surface'),
        color: color('text'),
        maxWidth: `min(${size === 'large' ? 960 : 520}px, calc(100vw - 32px))`,
        width: '100%',
        // The admin frame stretches its last child to the window; a dialog rendered
        // there is not the page and keeps its own height.
        minHeight: 0,
        overflowWrap: 'anywhere',
        boxShadow: '0 12px 40px rgba(0,0,0,0.24)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE['400'], padding: SPACE['500'] }}>
        <h2
          id={titleId}
          style={{
            margin: 0,
            fontSize: TYPE.headingLg.fontSize,
            lineHeight: TYPE.headingLg.lineHeight,
            fontWeight: TYPE.headingLg.fontWeight,
          }}
        >
          {title}
        </h2>

        {children ? (
          <div
            style={{
              fontSize: TYPE.bodyMd.fontSize,
              lineHeight: TYPE.bodyMd.lineHeight,
              color: color('textSecondary'),
            }}
          >
            {children}
          </div>
        ) : null}

        {primaryAction || secondaryAction ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: SPACE['200'] }}>
            {secondaryAction ? (
              <Button onClick={secondaryAction.onAction} disabled={secondaryAction.disabled}>
                {secondaryAction.content}
              </Button>
            ) : null}
            {primaryAction ? (
              <Button
                variant="primary"
                tone={destructive ? 'critical' : undefined}
                loading={primaryAction.loading}
                disabled={primaryAction.disabled}
                onClick={primaryAction.onAction}
              >
                {primaryAction.content}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

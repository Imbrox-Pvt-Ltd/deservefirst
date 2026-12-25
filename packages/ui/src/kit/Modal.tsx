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

import { Icon } from '../components/icons';
import { useTranslate } from '../i18n/provider';
import { Button } from './Button';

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
  /** It is typed in: a stray click beside it does not close it either. */
  readonly holdsWork?: boolean;
  /** Room for pictures side by side. The default suits a question. */
  readonly size?: 'default' | 'large';
  readonly children?: ReactNode;
}

/** Not a search: there Enter means the search, not the dialog. */
const ONE_LINE = new Set(['text', 'email', 'url', 'number', 'tel']);

export function Modal({
  open,
  title,
  onClose,
  primaryAction,
  secondaryAction,
  destructive,
  holdsWork,
  size = 'default',
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const t = useTranslate();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      // The browser gives the focus to the first control, which is the cross.
      // What the dialog asks comes first; the cross stays a Tab away.
      if (document.activeElement?.classList?.contains('df-close')) {
        dialog.querySelector<HTMLElement>(
          ':is(.df-modal__body, .df-modal__foot) :is(input, select, textarea, a[href], button):not(:disabled)',
        )?.focus();
      }
    }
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
        if (destructive || holdsWork) return;
        if (event.target === ref.current) onClose();
      }}
      onKeyDown={(event) => {
        // One line is typed and Enter says "done", as in a form. A form of its
        // own answers for itself, and nothing is destroyed by a stray key.
        const field = event.target as HTMLInputElement;
        if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (destructive || !primaryAction || primaryAction.disabled || primaryAction.loading) return;
        if (field.tagName !== 'INPUT' || field.form || !ONE_LINE.has(field.type)) return;
        event.preventDefault();
        primaryAction.onAction();
      }}
      className={`df-modal${size === 'large' ? ' df-modal--large' : ''}`}
    >
      <div className="df-modal__panel">
        <div className="df-modal__head">
          <h2 id={titleId} className="df-modal__title">{title}</h2>
          <button type="button" className="df-close" aria-label={t('kit.close')} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>

        {children ? <div className="df-modal__body">{children}</div> : null}

        {primaryAction || secondaryAction ? (
          <div className="df-modal__foot">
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

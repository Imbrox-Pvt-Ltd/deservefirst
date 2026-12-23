'use client';

/**
 * Web · components/content/use-unsaved-guard.tsx
 * "You have unsaved changes" — asked before leaving, not after.
 *
 * Three ways out of a form, and the browser only offers a hook for one. Closing
 * the tab is `beforeunload`. A link inside the admin never fires it, because
 * the page does not unload, so links are caught on the way down. Back does not
 * fire it either: while there is something to lose one extra history entry is
 * kept, so the first Back lands here and can be asked about.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { Modal, Text, useTranslate } from '@deservefirst/ui';

export interface UnsavedGuard {
  /** Runs now when nothing is unsaved, or after the person agrees. */
  leave(go: () => void): void;
  /** For a move this form makes itself, after a save or a delete. */
  release(): void;
  readonly dialog: ReactNode;
}

export function useUnsavedGuard(dirty: boolean): UnsavedGuard {
  const t = useTranslate();
  const router = useRouter();
  const [exit, setExit] = useState<{ go: () => void } | null>(null);
  const armed = useRef(dirty);
  const held = useRef(false);
  armed.current = dirty;
  const released = useRef(false);

  const blocking = useCallback(() => armed.current && !released.current, []);

  useEffect(() => {
    if (!dirty) return;
    released.current = false;
    if (!held.current) {
      held.current = true;
      window.history.pushState(window.history.state, '', window.location.href);
    }

    const onUnload = (event: BeforeUnloadEvent) => {
      if (blocking()) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (!blocking() || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.isContentEditable || (link.target && link.target !== '_self')) return;
      if (link.origin !== window.location.origin || link.hasAttribute('download')) return;
      if (link.getAttribute('href')!.startsWith('#')) return;
      event.preventDefault();
      event.stopPropagation();
      const href = `${link.pathname}${link.search}${link.hash}`;
      setExit({ go: () => router.push(href) });
    };
    const onBack = () => {
      if (!blocking()) return;
      window.history.pushState(window.history.state, '', window.location.href);
      setExit({ go: () => window.history.go(-2) });
    };

    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onBack);
    };
  }, [blocking, dirty, router]);

  const release = useCallback(() => {
    released.current = true;
  }, []);

  const leave = useCallback(
    (go: () => void) => (blocking() ? setExit({ go }) : go()),
    [blocking],
  );

  return {
    leave,
    release,
    dialog: (
      <Modal
        open={exit !== null}
        destructive
        title={t('cms.leave.title')}
        onClose={() => setExit(null)}
        primaryAction={{
          content: t('cms.leave.confirm'),
          onAction: () => {
            release();
            setExit(null);
            exit?.go();
          },
        }}
        secondaryAction={{ content: t('cms.leave.stay'), onAction: () => setExit(null) }}
      >
        <Text as="p">{t('cms.leave.body')}</Text>
      </Modal>
    ),
  };
}

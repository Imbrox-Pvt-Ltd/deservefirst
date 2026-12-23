'use client';

/**
 * Web · components/platform/UnsavedGuard.tsx
 * Asks before an operator walks away from a change they have not saved.
 *
 * There are two ways out of a screen and they need two mechanisms. Leaving the
 * DOCUMENT — a link, reload, closing the tab, Back to a page loaded before this
 * one — is the browser's, and only `beforeunload` can hold it. Moving inside the
 * app — the rail, which calls the router — never fires that event, so the shell
 * sends those moves through `leave` and the question is asked here.
 *
 * Back and Forward can be either. Between two documents they are the browser's
 * again; between two screens of this one, only the Navigation API can hold them.
 * A browser without it still guards every other way out.
 *
 * The provider lives in the shell because the rail does. A screen says whether
 * it is dirty; it does not have to know what it is being left for.
 * Layer: web.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { Modal, Text, useTranslate } from '@deservefirst/ui';

interface Guard {
  readonly setDirty: (dirty: boolean) => void;
  /** Runs `go` now, or after the operator agrees to lose the change. */
  readonly leave: (go: () => void) => void;
}

/** The part of the Navigation API used here; the compiler's DOM types predate it. */
interface TraverseEvent extends Event {
  readonly navigationType: string;
  readonly destination: { readonly key: string; readonly sameDocument: boolean };
}
interface NavigationLike extends EventTarget {
  traverseTo(key: string): unknown;
}

const GuardContext = createContext<Guard>({ setDirty: () => {}, leave: (go) => go() });

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const t = useTranslate();
  const dirty = useRef(false);
  const [waiting, setWaiting] = useState<{ readonly go: () => void } | null>(null);

  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const leave = useCallback((go: () => void) => {
    if (dirty.current) setWaiting({ go });
    else go();
  }, []);
  const stay = useCallback(() => setWaiting(null), []);
  const guard = useMemo(() => ({ setDirty, leave }), [setDirty, leave]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    const { navigation } = window as unknown as { readonly navigation?: NavigationLike };
    if (!navigation) return;
    const onNavigate = (raw: Event) => {
      const event = raw as TraverseEvent;
      if (!dirty.current || !event.cancelable) return;
      if (event.navigationType !== 'traverse' || !event.destination.sameDocument) return;
      event.preventDefault();
      const { key } = event.destination;
      setWaiting({ go: () => void navigation.traverseTo(key) });
    };
    navigation.addEventListener('navigate', onNavigate);
    return () => navigation.removeEventListener('navigate', onNavigate);
  }, []);

  return (
    <GuardContext.Provider value={guard}>
      {children}
      <Modal
        open={waiting !== null}
        title={t('platform.leave.title')}
        destructive
        onClose={stay}
        secondaryAction={{ content: t('platform.leave.stay'), onAction: stay }}
        primaryAction={{
          content: t('platform.leave.confirm'),
          onAction: () => {
            dirty.current = false;
            waiting?.go();
            setWaiting(null);
          },
        }}
      >
        <Text as="p">{t('platform.leave.body')}</Text>
      </Modal>
    </GuardContext.Provider>
  );
}

export function useLeave(): Guard['leave'] {
  return useContext(GuardContext).leave;
}

/** Declares this screen dirty for as long as it is mounted and says so. */
export function useUnsavedChanges(dirty: boolean): void {
  const { setDirty } = useContext(GuardContext);
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}

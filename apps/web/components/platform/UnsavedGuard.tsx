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
 * again. Between two screens of this one the move has already happened when it is
 * announced, so it is kept from the router, undone, and then asked about. It is
 * NOT cancelled through the Navigation API: a browser that has had one traversal
 * cancelled was seen to ignore every Back and Forward after it. That API is only
 * read, for how far the move went; without it every other way out is still held.
 *
 * The provider lives in the shell because the rail does. A screen says whether
 * it is dirty; it does not have to know what it is being left for.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { Modal, Text, useTranslate } from '@deservefirst/ui';

interface Guard {
  /** One form's answer. A screen can hold several, and each speaks for itself. */
  readonly setDirty: (form: string, dirty: boolean) => void;
  /** Runs `go` now, or after the operator agrees to lose the change. */
  readonly leave: (go: () => void) => void;
}

/** The part of the Navigation API used here; the compiler's DOM types predate it. */
interface NavigationLike {
  readonly currentEntry: { readonly index: number } | null;
}

function historyIndex(): number {
  const { navigation } = window as unknown as { readonly navigation?: NavigationLike };
  return navigation?.currentEntry?.index ?? 0;
}

const GuardContext = createContext<Guard>({ setDirty: () => {}, leave: (go) => go() });

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const t = useTranslate();
  const dirty = useRef(new Set<string>());
  /** Where in the browser's history the edit is being made. */
  const editedAt = useRef(0);
  const [waiting, setWaiting] = useState<{ readonly go: () => void } | null>(null);

  const setDirty = useCallback((form: string, value: boolean) => {
    if (value) {
      editedAt.current = historyIndex();
      dirty.current.add(form);
    } else dirty.current.delete(form);
  }, []);
  const leave = useCallback((go: () => void) => {
    if (dirty.current.size > 0) setWaiting({ go });
    else go();
  }, []);
  const stay = useCallback(() => setWaiting(null), []);
  const guard = useMemo(() => ({ setDirty, leave }), [setDirty, leave]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current.size > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    const { navigation } = window as unknown as { readonly navigation?: NavigationLike };
    if (!navigation) return;
    /** Our own step back to this screen, which is nobody leaving. */
    let returning = false;

    const onPopState = (event: PopStateEvent) => {
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
        return;
      }
      const moved = (navigation.currentEntry?.index ?? editedAt.current) - editedAt.current;
      if (dirty.current.size === 0 || moved === 0) return;
      event.stopImmediatePropagation();
      returning = true;
      window.history.go(-moved);
      setWaiting({ go: () => window.history.go(moved) });
    };
    // Capture, so it is heard before the router's own listener.
    window.addEventListener('popstate', onPopState, true);
    return () => window.removeEventListener('popstate', onPopState, true);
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
            dirty.current.clear();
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

/** Goes to another screen, for a form's own Back and Cancel and links. */
export function useGuardedPush(): (path: string) => void {
  const leave = useLeave();
  const router = useRouter();
  return useCallback((path: string) => leave(() => router.push(path)), [leave, router]);
}

/** Declares this screen dirty for as long as it is mounted and says so. */
export function useUnsavedChanges(dirty: boolean): void {
  const { setDirty } = useContext(GuardContext);
  const form = useId();
  useEffect(() => {
    setDirty(form, dirty);
    return () => setDirty(form, false);
  }, [dirty, form, setDirty]);
}

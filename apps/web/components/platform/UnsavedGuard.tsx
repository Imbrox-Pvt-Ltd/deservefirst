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
 * cancelled was seen to ignore every Back and Forward after it. How far the move
 * went comes from `history-place.ts`, because not every browser can say.
 *
 * None of this holds a tab that crashes, or a phone that drops one. Forms with
 * long text also keep it on the device (`DeviceDraft.tsx`).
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

import { arrived, historyPlace, screenAddress, watchHistory } from '../../lib/history-place';

/** How long a form may take to finish by itself before the person is asked. */
const SETTLE_MS = 5000;

export interface FormWords {
  /** Runs when the person agrees to lose the change. */
  readonly onLost?: () => void;
  /**
   * For a form that saves as it is typed in: sends what is still waiting, and
   * says whether everything is safe. Then there is nothing to ask.
   */
  readonly settle?: () => Promise<boolean>;
}

interface Guard {
  /**
   * One form's answer. A screen can hold several, and each speaks for itself.
   */
  readonly setDirty: (form: string, dirty: boolean, words?: FormWords) => void;
  /** Runs `go` now, or after the operator agrees to lose the change. */
  readonly leave: (go: () => void) => void;
}

const GuardContext = createContext<Guard>({ setDirty: () => {}, leave: (go) => go() });

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const t = useTranslate();
  const dirty = useRef(new Map<string, FormWords | undefined>());
  /** Where in the browser's history the edit is being made. */
  const editedAt = useRef({ place: 0, address: '' });
  const [waiting, setWaiting] = useState<{ readonly go: () => void } | null>(null);

  const setDirty = useCallback((form: string, value: boolean, words?: FormWords) => {
    if (value) {
      editedAt.current = { place: historyPlace(), address: screenAddress() };
      dirty.current.set(form, words);
    } else dirty.current.delete(form);
  }, []);
  const leave = useCallback((go: () => void) => {
    const askOrGo = () => (dirty.current.size > 0 ? setWaiting({ go }) : go());
    const settling = [...dirty.current].flatMap(([form, words]) =>
      words?.settle ? [{ form, settle: words.settle }] : []);
    if (settling.length === 0) return askOrGo();
    void Promise.all(settling.map(async ({ form, settle }) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<boolean>((done) => { timer = setTimeout(() => done(false), SETTLE_MS); });
      if (await Promise.race([settle().catch(() => false), late])) dirty.current.delete(form);
      clearTimeout(timer);
    })).then(askOrGo);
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
    watchHistory();
    /** Set during our own step back to this screen, which is nobody leaving. */
    let returned: (() => void) | null = null;

    const onPopState = (event: PopStateEvent) => {
      const place = arrived(event.state);
      if (returned) {
        event.stopImmediatePropagation();
        const next = returned;
        returned = null;
        return next();
      }
      const moved = place - editedAt.current.place;
      if (dirty.current.size === 0 || moved === 0) return;
      // A jump within the page, or back from one: the form is still there.
      if (screenAddress() === editedAt.current.address) return;
      event.stopImmediatePropagation();
      // Not before we are back: a second move made during the first is lost.
      returned = () => leave(() => window.history.go(moved));
      window.history.go(-moved);
    };
    // Capture, so it is heard before the router's own listener.
    window.addEventListener('popstate', onPopState, true);
    return () => window.removeEventListener('popstate', onPopState, true);
  }, [leave]);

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
            for (const words of dirty.current.values()) words?.onLost?.();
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
export function useUnsavedChanges(dirty: boolean, { onLost, settle }: FormWords = {}): void {
  const { setDirty } = useContext(GuardContext);
  const form = useId();
  useEffect(() => {
    setDirty(form, dirty, { onLost, settle });
    return () => setDirty(form, false);
  }, [dirty, form, onLost, setDirty, settle]);
}

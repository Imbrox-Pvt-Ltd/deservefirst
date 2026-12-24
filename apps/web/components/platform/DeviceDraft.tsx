'use client';

/**
 * Web · components/platform/DeviceDraft.tsx
 * Keeps a form's unsaved text on this device, and offers it when the form is next opened.
 *
 * `UnsavedGuard` asks before somebody leaves. It cannot ask when a tab crashes,
 * when the computer restarts, or in a browser that does not ask when it should.
 * This is for those: whatever was typed is still there afterwards.
 *
 * Nothing goes back by itself. The form opens as it was saved, the text is
 * offered above it, and putting it back still leaves it to be saved. A field
 * that was saved or typed in since is never covered: that text can be copied.
 * HTML is cleaned again on its way out of storage, because anything on this
 * computer could have written there. The editor cleans what it is given as well.
 *
 * Text another open tab is still writing is not offered here; a lock held for as
 * long as the form is open says so, and the browser drops it if the tab dies.
 * Layer: web.
 */

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { sanitiseRichText } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { plainText } from '../../lib/content-admin';
import {
  changedFields, draftPlace, draftsIn, forgottenSince, removeDraft, sortDraft, writeDraft,
  type DraftOwner, type FoundDraft,
} from '../../lib/device-drafts';
import { useStoreTime } from '../StoreTime';
import { useUnsavedChanges } from './UnsavedGuard';

const WRITE_EVERY_MS = 500;

const Owner = createContext<DraftOwner | null>(null);

/** Whose text it is. Without one, nothing is kept. */
export function DraftsOf({ person, store, children }: DraftOwner & { readonly children: ReactNode }) {
  const owner = useMemo(() => ({ person, store }), [person, store]);
  return <Owner.Provider value={owner}>{children}</Owner.Provider>;
}

/** Holds the lock named `key` until the answer is called. */
function holdLock(key: string): () => void {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  navigator.locks?.request(key, () => held).catch(() => undefined);
  return release;
}

async function heldLocks(): Promise<ReadonlySet<string | undefined>> {
  const state = await navigator.locks?.query().catch(() => null);
  return new Set((state?.held ?? []).map((lock) => lock.name));
}

const NONE: readonly string[] = [];

const cleaned = (draft: FoundDraft, rich: readonly string[]): FoundDraft => ({
  ...draft,
  fields: Object.fromEntries(Object.entries(draft.fields).map(([name, field]) => [
    name,
    rich.includes(name) ? { ...field, now: sanitiseRichText(String(field.now ?? ''), 'staffContent').html } : field,
  ])),
});

export interface DeviceDraftForm<T extends object> {
  readonly kind: 'post' | 'page' | 'entry' | 'policies' | 'translation';
  /** Null for a record nobody has saved yet. */
  readonly record: string | null;
  /** The form as it was saved, and as it is now. */
  readonly base: T;
  readonly form: T;
  readonly onRestore: (fields: Partial<T>) => void;
  /** Fields holding HTML. The same list on every render. */
  readonly rich?: readonly string[];
  /** A form its reader may not change: the text can be copied, not put back. */
  readonly locked?: boolean;
  /** The language the form is in, for one of several on a screen. */
  readonly language?: string;
}

/**
 * Declares a form unsaved, as `useUnsavedChanges` does, and keeps it as well.
 * `offer` is what to show above the form. `forget` is for a save that leaves the
 * screen with the form still filled in. `reload` is for a form that was refused
 * because somebody else saved first: it opens the page again and keeps the text.
 */
export function useDeviceDraft<T extends object>({
  kind, record, base, form, onRestore, rich = NONE, locked = false, language,
}: DeviceDraftForm<T>): { readonly offer: ReactNode; readonly forget: () => void; readonly reload: () => void } {
  const t = useTranslate();
  const when = useStoreTime();
  const owner = useContext(Owner);
  const place = owner && draftPlace(owner, kind, record ?? 'new');

  const [found, setFound] = useState<readonly FoundDraft[]>([]);
  const [copied, setCopied] = useState(false);

  const now = useRef({ base, form });
  now.current = { base, form };
  const mine = useRef<{ key: string; since: number; release: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The form as it was when its text stopped mattering. */
  const settled = useRef<T | null>(null);

  const letGo = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!mine.current) return;
    removeDraft(mine.current.key);
    mine.current.release();
    mine.current = null;
  }, []);

  const forget = useCallback(() => {
    settled.current = now.current.form;
    letGo();
  }, [letGo]);

  const write = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const draft = mine.current;
    if (!draft || settled.current === now.current.form) return;
    // In another tab. What was typed before that is not to be left here.
    if (forgottenSince(draft.since)) return;
    writeDraft(draft.key, changedFields(now.current.base, now.current.form));
  }, []);

  const dirty = useMemo(() => Object.keys(changedFields(base, form)).length > 0, [base, form]);
  /** Asked for by the person, and the text is kept: there is nothing to ask. */
  const [reloading, setReloading] = useState(false);
  useUnsavedChanges(dirty && !reloading, { onLost: forget });

  const reload = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const draft = mine.current;
    if (draft && !forgottenSince(draft.since)) {
      writeDraft(draft.key, changedFields(now.current.base, now.current.form), true);
    }
    settled.current = now.current.form;
    draft?.release();
    mine.current = null;
    setReloading(true);
    // Not before the browser's own question has been taken away.
    setTimeout(() => window.location.reload());
  }, []);

  useEffect(() => {
    if (!place) return;
    if (!dirty) return letGo();
    if (settled.current === form) return;
    if (!mine.current) {
      const key = `${place}${crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`}`;
      mine.current = { key, since: Date.now(), release: holdLock(key) };
    }
    timer.current ??= setTimeout(write, WRITE_EVERY_MS);
  }, [dirty, form, letGo, place, write]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') write();
    };
    window.addEventListener('pagehide', write);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', write);
      document.removeEventListener('visibilitychange', onHidden);
      write();
      mine.current?.release();
      mine.current = null;
    };
  }, [write]);

  useEffect(() => {
    if (!place) return;
    let gone = false;
    void heldLocks().then((held) => {
      if (!gone) {
        setFound(draftsIn(place).filter(({ key }) => !held.has(key)).map((draft) => cleaned(draft, rich)));
      }
    });
    return () => {
      gone = true;
    };
  }, [place, rich]);

  const drop = (draft: FoundDraft) => {
    setFound((all) => all.filter((other) => other !== draft));
    setCopied(false);
    removeDraft(draft.key);
  };

  const draft = found.find(({ key }) => key !== mine.current?.key);
  const { safe, behind } = useMemo(
    () => (draft ? sortDraft(draft, base, form, locked) : { safe: {}, behind: {} }),
    [draft, base, form, locked],
  );
  const canRestore = Object.keys(safe).length > 0;
  const texts = Object.entries(draft?.reloaded ? { ...safe, ...behind } : behind).filter((field): field is [string, string] =>
    typeof field[1] === 'string' && field[1] !== '');

  /** Saved after all, or put back a moment ago. */
  const spent = draft !== undefined && !canRestore && Object.keys(behind).length === 0;
  useEffect(() => {
    if (!spent || !draft) return;
    setFound((all) => all.filter((other) => other !== draft));
    // While the form is unsaved, only this copy and the one being written have it.
    write();
    removeDraft(draft.key);
  }, [spent, draft, write]);

  const copy = async () => {
    const plain = texts.map(([name, text]) => (rich.includes(name) ? plainText(text, Infinity) : text)).join('\n\n');
    const html = texts.filter(([name]) => rich.includes(name)).map(([, text]) => text).join('');
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          ...(html ? { 'text/html': new Blob([html], { type: 'text/html' }) } : {}),
        }),
      ]);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const offer = draft && !spent ? (
    <Banner
      tone={canRestore && !draft.reloaded ? 'info' : 'warning'}
      title={t(draft.reloaded ? 'unsaved.device.reloaded.title' : language ? 'unsaved.device.translation' : 'unsaved.device.title', {
        when: when(draft.at, { withTime: true }),
        ...(language ? { language } : {}),
      })}
    >
      <BlockStack gap="200">
        <Text as="p">{t(canRestore ? (draft.reloaded ? 'unsaved.device.reloaded.body' : 'unsaved.device.body') : locked ? 'unsaved.device.locked' : 'unsaved.device.behind')}</Text>
        {canRestore && Object.keys(behind).length > 0 ? <Text as="p">{t('unsaved.device.partly')}</Text> : null}
        <InlineStack gap="200">
          {canRestore ? (
            <Button size="slim" onClick={() => onRestore(safe as Partial<T>)}>
              {t('unsaved.device.restore')}
            </Button>
          ) : null}
          {texts.length > 0 ? (
            <Button size="slim" onClick={() => void copy()}>
              {t(copied ? 'files.copy.copied' : 'unsaved.device.copy')}
            </Button>
          ) : null}
          <Button size="slim" variant="tertiary" onClick={() => drop(draft)}>
            {t('unsaved.device.delete')}
          </Button>
        </InlineStack>
      </BlockStack>
    </Banner>
  ) : null;

  return { offer, forget, reload };
}

const PLACE = 'kept-text-offers';

/** Where a panel far down a long screen offers its text: at the top, with the form's own. */
export function DraftOffersPlace() {
  // No box of its own: empty it takes no room, and full its banners stand apart like any others.
  return <div id={PLACE} style={{ display: 'contents' }} />;
}

/** Shown in that place, or here on a screen without one. Only for what appears after loading. */
export function AtOffersPlace({ children }: { readonly children: ReactNode }) {
  const place = document.getElementById(PLACE);
  return place ? createPortal(children, place) : children;
}

/** Which of these records have text kept that no open tab is writing. Asked again when `asked` changes. */
export function useKeptRecords(
  kind: DeviceDraftForm<object>['kind'],
  records: readonly string[],
  asked: string,
): readonly string[] {
  const owner = useContext(Owner);
  const [kept, setKept] = useState<readonly string[]>([]);
  const all = JSON.stringify(records);
  useEffect(() => {
    if (!owner) return;
    let gone = false;
    void heldLocks().then((held) => {
      if (gone) return;
      setKept((JSON.parse(all) as string[]).filter((record) =>
        draftsIn(draftPlace(owner, kind, record)).some(({ key }) => !held.has(key))));
    });
    return () => {
      gone = true;
    };
  }, [owner, kind, all, asked]);
  return kept;
}

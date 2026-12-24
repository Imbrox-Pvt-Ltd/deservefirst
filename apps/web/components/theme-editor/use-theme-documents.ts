'use client';

/**
 * Web · components/theme-editor/use-theme-documents.ts
 * The open files of a theme: editing them, and undoing it.
 *
 * Edits run one at a time, because each carries the version the last returned.
 * A setting changes on screen at once and is sent when typing pauses, so a
 * field never locks under the person using it; everything else waits for the
 * server, which owns what is allowed. Leaving for another screen first sends what
 * is waiting and stays until it has landed: once the router has moved on, an
 * action is sent to the new screen's address and may be dropped. Leaving the page
 * sends it too, and the browser asks while any of it is on its way.
 *
 * Undo sends the file as it was before, through the same check as any edit.
 *
 * What was typed and refused stays in its field and is marked (`held-settings.ts`).
 * Save tries it once more, and is not done while any of it is left.
 * Layer: web.
 */

import { bytesIn, fixedKey, settingOfFixedKey } from '@deservefirst/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import { editThemeDocument, saveTheme, type ThemeResult } from '../../app/actions/theme-library';
import {
  refusedHere, samePlace, stillThere, withHeld, withSettings, without,
  type Held, type Place, type Refusal,
} from './held-settings';
import type { EditorSection, OpenDocument } from './types';

const TYPING_PAUSE_MS = 400;
const HISTORY_LIMIT = 100;
/** What a server action takes is one megabyte, and the rest of the call is in it too. */
const EDIT_MAX_BYTES = 1_000_000;

type Documents = Readonly<Record<string, OpenDocument>>;
type Action = Readonly<Record<string, unknown>>;

interface Step {
  readonly path: string;
  readonly sections: readonly EditorSection[];
}

interface Typing extends Place {
  readonly settings: Record<string, unknown>;
}

const settingsEdit = ({ sectionId, blockId, settings }: Typing): Action =>
  blockId === null
    ? { kind: 'update_settings', sectionId, settings }
    : { kind: 'update_block_settings', sectionId, blockId, settings };

export function useThemeDocuments(
  themeId: string,
  initial: readonly OpenDocument[],
  startsDirty: boolean,
) {
  const [documents, setDocuments] = useState<Documents>(() =>
    Object.fromEntries(initial.map((document) => [document.path, document])),
  );
  const [running, setRunning] = useState(0);
  /** Typed, and waiting for the pause. */
  const [pausing, setPausing] = useState(false);
  const [dirty, setDirty] = useState(startsDirty);
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState<ThemeResult | null>(null);
  /** Goes up each time the draft on the server changed. */
  const [revision, setRevision] = useState(0);
  const [held, setHeld] = useState<Held>([]);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });

  /** What the server last confirmed. The screen may be ahead of it. */
  const confirmed = useRef<Documents>(documents);
  const undoSteps = useRef<Step[]>([]);
  const redoSteps = useRef<Step[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const typing = useRef<Typing | null>(null);
  const kept = useRef<Held>(held);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);

  const keep = useCallback((next: Held) => {
    kept.current = next;
    setHeld(next);
  }, []);

  /** Refused after it was sent. Whatever was typed since is newer, and is left alone. */
  const hold = useCallback(
    ({ settings, ...place }: Typing, refusal: Refusal) => {
      const since = typing.current && samePlace(typing.current, place) ? typing.current.settings : {};
      let next = kept.current;
      for (const [settingId, value] of Object.entries(settings)) {
        if (settingId in since || next.some((entry) => entry.settingId === settingId && samePlace(entry, place))) continue;
        next = [...next, { ...place, settingId, value, refusal }];
      }
      keep(next);
    },
    [keep],
  );

  /** What is on the screen for a file: the server's, under what was typed and not taken. */
  const shown = useCallback((path: string, sections: readonly EditorSection[]) => {
    const over = withHeld(sections, kept.current, path);
    const change = typing.current;
    return change?.path === path ? withSettings(over, change, change.settings) : over;
  }, []);

  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    waiting.current += 1;
    setRunning((count) => count + 1);
    const result = queue.current.then(work);
    queue.current = result
      .catch(() => setFailure({ ok: false, code: 'unreachable' }))
      .finally(() => {
        waiting.current -= 1;
        setRunning((count) => count - 1);
      });
    return result;
  }, []);

  const send = useCallback(
    async (
      path: string,
      action: Action,
      /** Where the replaced state goes. A new edit also clears redo. */
      remember: 'edit' | 'undo' | 'redo',
      /** What was typed. The screen already shows it, and replacing it would move the cursor. */
      typed: Typing | null = null,
    ): Promise<readonly EditorSection[] | null> => {
      const before = confirmed.current[path];
      if (!before) return null;
      if (stopped.current) {
        if (typed) hold(typed, { code: 'conflict' });
        return null;
      }

      const result: Awaited<ReturnType<typeof editThemeDocument>> =
        bytesIn(JSON.stringify(action)) > EDIT_MAX_BYTES
          ? { ok: false, code: 'too_large' }
          : await editThemeDocument(themeId, path, action, before.version).catch(() => ({
              ok: false, code: 'unreachable',
            }));
      if (!result.ok || !result.data) {
        if (result.code === 'conflict') {
          stopped.current = true;
          setConflict(true);
        }
        // Beside its field, when it has one.
        if (typed) hold(typed, result);
        else {
          setFailure(result);
          setDocuments((current) => ({ ...current, [path]: { ...before, sections: shown(path, before.sections) } }));
        }
        return null;
      }

      const next: OpenDocument = {
        ...before,
        sections: result.data.sections,
        version: result.data.version,
        schemas: { ...before.schemas, ...result.data.schemas },
      };
      confirmed.current = { ...confirmed.current, [path]: next };
      keep(stillThere(kept.current, path, next.sections));
      const stack = remember === 'undo' ? redoSteps : undoSteps;
      stack.current = [...stack.current, { path, sections: before.sections }].slice(-HISTORY_LIMIT);
      if (remember === 'edit') redoSteps.current = [];
      setHistory({ undo: undoSteps.current.length, redo: redoSteps.current.length });
      setDirty(true);
      setFailure(null);
      setRevision((value) => value + 1);
      // Something newer is on its way or being typed: its answer will catch up.
      if (!typed && typing.current === null && waiting.current === 1) {
        setDocuments((current) => ({ ...current, [path]: { ...next, sections: shown(path, next.sections) } }));
      }
      return result.data.sections;
    },
    [hold, keep, shown, themeId],
  );

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const change = typing.current;
    if (!change) return;
    typing.current = null;
    setPausing(false);
    if (Object.keys(change.settings).length === 0) return;
    void enqueue(() => send(change.path, settingsEdit(change), 'edit', change)).catch(() => undefined);
  }, [enqueue, send]);

  /** Sends what was being typed and waits for every edit to land. False when some was refused. */
  const settle = useCallback(async () => {
    flush();
    await queue.current;
    return kept.current.length === 0;
  }, [flush]);

  const edit = useCallback(
    (path: string, action: Action) => {
      flush();
      return enqueue(() => send(path, action, 'edit')).catch(() => null);
    },
    [enqueue, flush, send],
  );

  const setSetting = useCallback(
    (path: string, sectionId: string, blockId: string | null, settingId: string, value: unknown) => {
      const place = { path, sectionId, blockId };
      if (typing.current && !samePlace(typing.current, place)) flush();
      const refusal = refusedHere(settingId, value) ?? (stopped.current ? { code: 'conflict' } : null);
      const { [settingId]: _older, ...others } = typing.current?.settings ?? {};
      typing.current = { ...place, settings: refusal ? others : { ...others, [settingId]: value } };
      const rest = without(kept.current, place, settingId);
      if (refusal) keep([...rest, { ...place, settingId, value, refusal }]);
      else if (rest.length < kept.current.length) keep(rest);
      setDocuments((all) => {
        const document = all[path];
        if (!document) return all;
        return { ...all, [path]: { ...document, sections: withSettings(document.sections, place, { [settingId]: value }) } };
      });
      // Said at the first keystroke: the pause is when a change is easiest to lose.
      setDirty(true);
      setPausing(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, TYPING_PAUSE_MS);
    },
    [flush, keep],
  );

  const step = useCallback(
    (from: { current: Step[] }, remember: 'undo' | 'redo') => {
      flush();
      void enqueue(async () => {
        const last = from.current[from.current.length - 1];
        if (!last) return;
        from.current = from.current.slice(0, -1);
        await send(last.path, { kind: 'restore', sections: last.sections }, remember);
        setHistory({ undo: undoSteps.current.length, redo: redoSteps.current.length });
      }).catch(() => undefined);
    },
    [enqueue, flush, send],
  );
  const undo = useCallback(() => step(undoSteps, 'undo'), [step]);
  const redo = useCallback(() => step(redoSteps, 'redo'), [step]);

  const save = useCallback((): Promise<boolean> => {
    flush();
    return enqueue(async () => {
      if (stopped.current) return false;
      // One at a time, so that one the server refuses does not hold back another.
      for (const { settingId, value, refusal, ...place } of kept.current) {
        if (refusal.reason || !kept.current.some((entry) => entry.settingId === settingId && samePlace(entry, place))) continue;
        // The value from before is only taken together with the field shown over it.
        const other = settingOfFixedKey(settingId) ?? fixedKey(settingId);
        const beside = kept.current.find((entry) => entry.settingId === other && samePlace(entry, place) && !entry.refusal.reason);
        const again = { ...place, settings: { [settingId]: value, ...(beside ? { [other]: beside.value } : {}) } };
        keep(without(without(kept.current, place, settingId), place, beside ? other : settingId));
        await send(place.path, settingsEdit(again), 'edit', again);
      }
      if (kept.current.length > 0) {
        setFailure({ ok: false, code: 'held' });
        return false;
      }
      const result = await saveTheme(themeId);
      if (!result.ok || !result.data) {
        setFailure(result);
        return false;
      }
      // Saving moves every file to the theme's new version, not only the edited ones.
      const { documentVersion } = result.data;
      confirmed.current = Object.fromEntries(
        Object.entries(confirmed.current).map(([path, document]) => [
          path,
          { ...document, version: documentVersion },
        ]),
      );
      setDirty(typing.current !== null || waiting.current > 1);
      setFailure(null);
      return true;
    }).catch(() => false);
  }, [enqueue, flush, keep, send, themeId]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      flush();
      if (waiting.current > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      flush();
    };
  }, [flush]);

  /** For Discard, which was already asked about. */
  const forget = useCallback(() => keep([]), [keep]);

  /** Draws the page again, for a change that is not in the theme's files. */
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  return {
    documents,
    held,
    forget,
    busy: running > 0,
    /** Something on the screen is not on the server yet. */
    unsent: pausing || running > 0,
    dirty,
    conflict,
    failure,
    canUndo: history.undo > 0,
    canRedo: history.redo > 0,
    revision,
    edit,
    setSetting,
    undo,
    redo,
    save,
    settle,
    report: setFailure,
    refresh,
  };
}

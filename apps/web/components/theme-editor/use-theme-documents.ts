'use client';

/**
 * Web · components/theme-editor/use-theme-documents.ts
 * The open files of a theme: editing them, and undoing it.
 *
 * Edits run one at a time, because each carries the version the last returned.
 * A setting changes on screen at once and is sent when typing pauses, so a
 * field never locks under the person using it; everything else waits for the
 * server, which owns what is allowed. Leaving sends what is still waiting, and
 * the browser asks first while any of it is on its way.
 *
 * Undo sends the file as it was before, through the same check as any edit.
 * Layer: web.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { editThemeDocument, saveTheme, type ThemeResult } from '../../app/actions/theme-library';
import type { EditorSection, OpenDocument } from './types';

const TYPING_PAUSE_MS = 400;
const HISTORY_LIMIT = 100;

type Documents = Readonly<Record<string, OpenDocument>>;
type Action = Readonly<Record<string, unknown>>;

interface Step {
  readonly path: string;
  readonly sections: readonly EditorSection[];
}

interface Typing {
  readonly path: string;
  readonly sectionId: string;
  readonly blockId: string | null;
  readonly settings: Record<string, unknown>;
}

export function useThemeDocuments(
  themeId: string,
  initial: readonly OpenDocument[],
  startsDirty: boolean,
) {
  const [documents, setDocuments] = useState<Documents>(() =>
    Object.fromEntries(initial.map((document) => [document.path, document])),
  );
  const [running, setRunning] = useState(0);
  const [dirty, setDirty] = useState(startsDirty);
  const [conflict, setConflict] = useState(false);
  const [failure, setFailure] = useState<ThemeResult | null>(null);
  /** Goes up each time the draft on the server changed. */
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });

  /** What the server last confirmed. The screen may be ahead of it. */
  const confirmed = useRef<Documents>(documents);
  const undoSteps = useRef<Step[]>([]);
  const redoSteps = useRef<Step[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const typing = useRef<Typing | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);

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
      /** The screen already shows it, and replacing it would move the cursor. */
      keepScreen = false,
    ): Promise<readonly EditorSection[] | null> => {
      const before = confirmed.current[path];
      if (!before || stopped.current) return null;

      const result = await editThemeDocument(themeId, path, action, before.version);
      if (!result.ok || !result.data) {
        if (result.code === 'conflict') {
          stopped.current = true;
          setConflict(true);
        }
        setFailure(result);
        // Back to what the server holds: never show a value it refused.
        setDocuments((current) => ({ ...current, [path]: before }));
        return null;
      }

      const next: OpenDocument = {
        ...before,
        sections: result.data.sections,
        version: result.data.version,
        schemas: { ...before.schemas, ...result.data.schemas },
      };
      confirmed.current = { ...confirmed.current, [path]: next };
      const stack = remember === 'undo' ? redoSteps : undoSteps;
      stack.current = [...stack.current, { path, sections: before.sections }].slice(-HISTORY_LIMIT);
      if (remember === 'edit') redoSteps.current = [];
      setHistory({ undo: undoSteps.current.length, redo: redoSteps.current.length });
      setDirty(true);
      setFailure(null);
      setRevision((value) => value + 1);
      // Something newer is on its way or being typed: its answer will catch up.
      if (!keepScreen && typing.current === null && waiting.current === 1) {
        setDocuments((current) => ({ ...current, [path]: next }));
      }
      return result.data.sections;
    },
    [themeId],
  );

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const change = typing.current;
    if (!change) return;
    typing.current = null;
    const { path, sectionId, blockId, settings } = change;
    void enqueue(() =>
      send(
        path,
        blockId === null
          ? { kind: 'update_settings', sectionId, settings }
          : { kind: 'update_block_settings', sectionId, blockId, settings },
        'edit',
        true,
      ),
    ).catch(() => undefined);
  }, [enqueue, send]);

  /** Sends what was being typed and waits for every edit to land. */
  const settle = useCallback(async () => {
    flush();
    await queue.current;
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
      const current = typing.current;
      if (
        current &&
        (current.path !== path || current.sectionId !== sectionId || current.blockId !== blockId)
      ) {
        flush();
      }
      typing.current = {
        path,
        sectionId,
        blockId,
        settings: { ...typing.current?.settings, [settingId]: value },
      };
      const withValue = <T extends { settings: Readonly<Record<string, unknown>> }>(entry: T): T => ({
        ...entry,
        settings: { ...entry.settings, [settingId]: value },
      });
      setDocuments((all) => {
        const document = all[path];
        if (!document) return all;
        const sections = document.sections.map((section) => {
          if (section.id !== sectionId) return section;
          if (blockId === null) return withValue(section);
          return {
            ...section,
            blocks: section.blocks.map((block) => (block.id === blockId ? withValue(block) : block)),
          };
        });
        return { ...all, [path]: { ...document, sections } };
      });
      // Said at the first keystroke: the pause is when a change is easiest to lose.
      setDirty(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, TYPING_PAUSE_MS);
    },
    [flush],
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
  }, [enqueue, flush, themeId]);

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

  return {
    documents,
    busy: running > 0,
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
  };
}

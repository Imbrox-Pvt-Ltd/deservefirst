'use client';

/**
 * Web · components/use-uploads.ts
 * A queue of uploads, each with its own progress and its own outcome.
 *
 * Three at a time. One failing does not stop the rest, and it stays listed with
 * its reason until dismissed or retried. One the server puts off waits and goes
 * again by itself. The size is checked here first only to
 * save sending a file that will be refused; the server decides either way.
 * Layer: web.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { sizeRefusal, type FileLimitsDto, type MediaFailure } from '../lib/media';
import type { FileDto } from '../lib/types';
import { uploadFileBytes } from '../lib/upload-file';

const AT_ONCE = 3;
/** The most files one drop may add. */
export const MAX_FILES_AT_ONCE = 200;

export interface Upload {
  readonly key: number;
  readonly file: File;
  /** Where it was dropped, whatever is open by the time it is sent. */
  readonly folder?: string;
  readonly state: 'waiting' | 'sending' | 'checking' | 'held' | 'done' | 'failed';
  readonly progress: number;
  readonly failure?: Omit<MediaFailure, 'ok'>;
  /** It arrived, and may still say where it was taken. */
  readonly unchecked?: boolean;
}

export function useUploads(options: {
  readonly handle: string;
  readonly limits: Pick<FileLimitsDto, 'maxBytes' | 'maxVideoBytes'>;
  /** The folder that is open, where the files go. */
  readonly folder?: string;
  /** Called once per file that arrived. */
  readonly onUploaded: (file: FileDto) => void;
}) {
  const [uploads, setUploads] = useState<readonly Upload[]>([]);
  const latest = useRef(options);
  latest.current = options;
  const nextKey = useRef(1);
  const started = useRef(new Set<number>());
  const leaving = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller;
    return () => controller.abort();
  }, []);

  const change = useCallback((key: number, part: Partial<Upload>) => {
    setUploads((all) => all.map((upload) => (upload.key === key ? { ...upload, ...part } : upload)));
  }, []);

  useEffect(() => {
    const sending = uploads.filter(({ state }) => state === 'sending' || state === 'checking' || state === 'held').length;
    const waiting = uploads.filter(({ state, key }) => state === 'waiting' && !started.current.has(key));
    for (const { key, file, folder } of waiting.slice(0, Math.max(0, AT_ONCE - sending))) {
      started.current.add(key);
      change(key, { state: 'sending' });
      void uploadFileBytes({
        handle: latest.current.handle,
        file,
        folder,
        signal: leaving.current?.signal,
        onProgress: (progress) => change(key, { progress, state: progress >= 1 ? 'checking' : 'sending' }),
        onHeld: (held) => change(key, { state: held ? 'held' : 'sending' }),
      }).then((result) => {
        if (leaving.current?.signal.aborted) return;
        change(key, result.ok ? { state: 'done', progress: 1, unchecked: result.data.unchecked } : { state: 'failed', failure: result });
        if (result.ok) latest.current.onUploaded(result.data);
      });
    }
  }, [uploads, change]);

  const add = useCallback((files: readonly File[]) => {
    // The folder is the one open now; the person may walk on while it is sent.
    const { limits, folder } = latest.current;
    const added = files.map((file, index): Upload => {
      const failure: Upload['failure'] =
        index >= MAX_FILES_AT_ONCE
          ? { error: '', reason: 'files.upload.tooMany', params: { count: MAX_FILES_AT_ONCE } }
          : (sizeRefusal(file, limits) ?? undefined);
      return { key: nextKey.current++, file, folder, progress: 0, state: failure ? 'failed' : 'waiting', failure };
    });
    // A new batch replaces the finished rows of the last one, never its failures.
    setUploads((all) => [...all.filter(({ state }) => state !== 'done'), ...added]);
  }, []);

  const retry = useCallback(
    (key: number) => {
      started.current.delete(key);
      change(key, { state: 'waiting', progress: 0, failure: undefined });
    },
    [change],
  );

  const clear = useCallback(() => {
    setUploads((all) => all.filter(({ state }) => state !== 'done' && state !== 'failed'));
  }, []);

  const busy = uploads.some(({ state }) => state !== 'done' && state !== 'failed');
  return { uploads, add, retry, clear, busy };
}

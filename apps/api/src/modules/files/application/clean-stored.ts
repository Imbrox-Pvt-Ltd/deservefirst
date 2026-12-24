/**
 * Files · application/clean-stored.ts
 * Cleans what was stored before uploads were cleaned, without being asked.
 *
 * No reader is waiting for this: the public route already leaves out what must
 * not be told. It is done all the same, so that the original is not kept, and
 * because only new bytes get a new address. Until the address changes, a
 * browser or a CDN may go on showing the copy it took a year ago.
 *
 * Nothing takes the place of a stored original before it was compared with it:
 * the picture, the sound and the captions have to be the same bytes. A part that
 * cannot be read stays, and the row says that nobody could look into it.
 *
 * Storage that does not answer, or a server that cannot do it now, says nothing
 * about the file: that is one failed try, never a word that it is clean or that
 * it cannot be read.
 *
 * The row says what the bytes will be before they are written, so an owner who
 * replaces the picture at the same moment is never written over by the old one.
 * Stopped anywhere, it starts that file again.
 *
 * A file somebody asks for is done at once, after they have their answer. The
 * job does the rest, one file at a time, and gives every store the same few
 * seconds in each round. Layer: application.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import { WORTH_A_TURN, inTurn } from '../../../core/http/in-turn';
import { withoutPrivateParts } from '../../../core/media';
import { CLEANED, NOT_CHECKED, VERSION_LENGTH, isServerFull, isVideo, versionOf, type StoredFile } from '../domain';
import type { SqlFileRepository } from '../infrastructure/sql-file.repository';
import type { UploadSpool } from './ports';

export interface CleaningDeps {
  readonly storeId: StoreId;
  readonly files: Pick<SqlFileRepository, 'toClean' | 'claim' | 'markCleaned'>;
  readonly storage: StorageProvider;
  readonly spool: UploadSpool;
  readonly warn: (message: string, error?: unknown) => void;
  /** The process has been told to end: begin no other file. */
  readonly stopping?: () => boolean;
}

export interface CleaningResult {
  readonly checked: number;
  readonly changed: number;
  readonly failed: number;
  /** Files with a part nobody could read, which stayed as it was. They are not tried again. */
  readonly unread: number;
}

const TURN = { files: 500, forMs: 15_000 } as const;

export async function cleanStored(
  deps: CleaningDeps,
  limits: Record<keyof typeof TURN, number> = TURN,
): Promise<CleaningResult> {
  const started = Date.now();
  const result = { checked: 0, changed: 0, failed: 0, unread: 0 };
  let first: unknown;
  if (deps.stopping?.()) return result;
  for (const file of await deps.files.toClean(limits.files)) {
    if (Date.now() - started > limits.forMs || deps.stopping?.()) break;
    result.checked += 1;
    const { changed, state, error } = await cleanOne(deps, file);
    if (changed) result.changed += 1;
    if (state === 'failed') {
      result.failed += 1;
      first ??= error;
    } else if (state === NOT_CHECKED) result.unread += 1;
  }
  if (result.failed > 0) {
    deps.warn(`[files] ${result.failed} stored files of store ${deps.storeId} could not be cleaned now. They are tried again. The first:`, first);
  }
  if (result.unread > 0) {
    deps.warn(`[files] ${result.unread} stored files of store ${deps.storeId} could not be read to the end. They stay as they are, and may say where they were taken.`);
  }
  return result;
}

interface Outcome {
  readonly changed: boolean;
  readonly state: typeof CLEANED | typeof NOT_CHECKED | 'failed' | 'gone';
  readonly error?: unknown;
}

/** One file, which is never left worse than it was. */
async function cleanOne(deps: CleaningDeps, file: StoredFile & { readonly tries: number }): Promise<Outcome> {
  try {
    return await (isVideo(file.mimeType) ? film : picture)(deps, file);
  } catch (error) {
    // Not the file's fault, so not one of its tries.
    if (isServerFull(error)) return { changed: false, state: 'failed', error };
    // It may have failed before or after the row was claimed.
    await deps.files.markCleaned(file.id, file.version, -(file.tries + 1));
    await deps.files.markCleaned(file.id, file.version + 1, -(file.tries + 1));
    return { changed: false, state: 'failed', error };
  }
}

/** Enough for a page of pictures; past it the job finds them anyway. */
const ASKED_MAX = 200;

/**
 * The files readers asked for that were not clean yet, one after another.
 *
 * Nobody waits for it. What it cannot do now, the job will.
 */
export class CleaningLine {
  private readonly asked = new Map<string, readonly [storeId: string, key: string]>();
  private working: Promise<void> | null = null;

  constructor(
    private readonly depsFor: (storeId: string) => CleaningDeps & {
      readonly files: Pick<SqlFileRepository, 'waitingAt'>;
    },
  ) {}

  ask(storeId: string, key: string): void {
    const id = `${storeId}|${key}`;
    if (this.asked.has(id) || this.asked.size >= ASKED_MAX) return;
    this.asked.set(id, [storeId, key]);
    this.working ??= this.work().finally(() => {
      this.working = null;
    });
  }

  /** Resolves when nothing is left to do. */
  async idle(): Promise<void> {
    await this.working;
  }

  private async work(): Promise<void> {
    for (const [id, [storeId, key]] of this.asked) {
      const deps = this.depsFor(storeId);
      if (deps.stopping?.()) return;
      try {
        const file = await deps.files.waitingAt(key);
        const { state, error }: Outcome = file ? await cleanOne(deps, file) : { changed: false, state: 'gone' };
        if (file && state === 'failed') deps.warn(`[files] file ${file.id} of store ${storeId} could not be cleaned now. It is tried again.`, error);
        if (file && state === NOT_CHECKED) {
          deps.warn(`[files] file ${file.id} of store ${storeId} could not be read to the end. It stays as it is, and may say where it was taken.`);
        }
      } catch (error) {
        deps.warn(`[files] a file of store ${storeId} could not be cleaned`, error);
      }
      this.asked.delete(id);
    }
  }
}

/** A file that came only in part must not take the place of the whole one. */
const assertWhole = (read: number, stored: number | null): void => {
  if (read !== stored) throw new Error(`Only ${read} of ${stored} bytes could be read.`);
};
/** A disk that is not there looks just like a file that is not there. */
const notThere = () => new Error('Storage has nothing under its address.');

async function picture({ storeId, files, storage }: CleaningDeps, file: StoredFile): Promise<Outcome> {
  const stored = await storage.get(storeId, file.storageKey);
  if (!stored?.byteLength) throw notThere();
  assertWhole(stored.byteLength, await storage.sizeOf(storeId, file.storageKey));
  // Compares what draws the picture before it hands out another version.
  const work = () => withoutPrivateParts(file.mimeType, stored);
  const { body, checked } = stored.byteLength > WORTH_A_TURN ? await inTurn(work) : work();
  const state = checked ? CLEANED : NOT_CHECKED;
  if (body === stored) return keep(files, file, state);
  if (!(await files.claim(file, body.byteLength, versionOf(body)))) return { changed: false, state: 'gone' };
  await storage.put(storeId, file.storageKey, body, file.mimeType);
  await files.markCleaned(file.id, file.version + 1, state);
  return { changed: true, state };
}

async function film({ storeId, files, storage, spool }: CleaningDeps, file: StoredFile): Promise<Outcome> {
  const size = await storage.sizeOf(storeId, file.storageKey);
  const bytes = size ? await storage.read(storeId, file.storageKey, { start: 0, end: size - 1 }) : null;
  if (!size || !bytes) throw notThere();
  const waiting = await spool.receive(bytes, size);
  try {
    assertWhole(waiting.size, size);
    // Compares every piece that it writes with what stood there.
    const cleaned = await spool.clean(waiting);
    const state = cleaned.checked ? CLEANED : NOT_CHECKED;
    if (cleaned.sha256 === waiting.sha256) return await keep(files, file, state);
    if (!(await files.claim(file, cleaned.size, cleaned.sha256.slice(0, VERSION_LENGTH)))) return { changed: false, state: 'gone' };
    await storage.putFile(storeId, file.storageKey, cleaned, file.mimeType);
    await files.markCleaned(file.id, file.version + 1, state);
    return { changed: true, state };
  } finally {
    await waiting.discard();
  }
}

/** Nothing to change in it. */
async function keep(files: CleaningDeps['files'], file: StoredFile, state: typeof CLEANED | typeof NOT_CHECKED): Promise<Outcome> {
  await files.markCleaned(file.id, file.version, state);
  return { changed: false, state };
}

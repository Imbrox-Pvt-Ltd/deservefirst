/**
 * Files · application/clean-stored.ts
 * Cleans what was stored before uploads were cleaned, without being asked.
 *
 * No reader is waiting for this: the public route already leaves out what must
 * not be told. It is done all the same, so that the original is not kept, and
 * because only new bytes get a new address. Until the address changes, a
 * browser or a CDN may go on showing the copy it took a year ago.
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
import { CLEANED, GIVEN_UP, VERSION_LENGTH, isServerFull, isVideo, versionOf, type StoredFile } from '../domain';
import type { SqlFileRepository } from '../infrastructure/sql-file.repository';
import type { UploadSpool } from './ports';

export interface CleaningDeps {
  readonly storeId: StoreId;
  readonly files: Pick<SqlFileRepository, 'toClean' | 'claim' | 'markCleaned'>;
  readonly storage: StorageProvider;
  readonly spool: UploadSpool;
  readonly warn: (message: string, error: unknown) => void;
  /** The process has been told to end: begin no other file. */
  readonly stopping?: () => boolean;
}

export interface CleaningResult {
  readonly checked: number;
  readonly changed: number;
  readonly failed: number;
}

const TURN = { files: 500, forMs: 15_000 } as const;

export async function cleanStored(
  deps: CleaningDeps,
  limits: Record<keyof typeof TURN, number> = TURN,
): Promise<CleaningResult> {
  const started = Date.now();
  const result = { checked: 0, changed: 0, failed: 0 };
  if (deps.stopping?.()) return result;
  for (const file of await deps.files.toClean(limits.files)) {
    if (Date.now() - started > limits.forMs || deps.stopping?.()) break;
    result.checked += 1;
    const outcome = await cleanOne(deps, file);
    if (outcome !== 'same') result[outcome] += 1;
  }
  return result;
}

/** One file, which is never left worse than it was. */
async function cleanOne(deps: CleaningDeps, file: StoredFile & { readonly tries: number }): Promise<'changed' | 'same' | 'failed'> {
  try {
    return (await (isVideo(file.mimeType) ? film : picture)(deps, file)) ? 'changed' : 'same';
  } catch (error) {
    // Not the file's fault, so not one of its tries.
    if (isServerFull(error)) return 'failed';
    const outcome = error instanceof CannotTell ? GIVEN_UP : -(file.tries + 1);
    deps.warn(`[files] file ${file.id} of store ${deps.storeId} could not be cleaned`, error);
    // It may have failed before or after the row was claimed.
    await deps.files.markCleaned(file.id, file.version, outcome);
    await deps.files.markCleaned(file.id, file.version + 1, outcome);
    return 'failed';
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
        if (file) await cleanOne(deps, file);
      } catch (error) {
        deps.warn(`[files] a file of store ${storeId} could not be cleaned`, error);
      }
      this.asked.delete(id);
    }
  }
}

/** Trying again would not help. The public route does not send such a file. */
class CannotTell extends Error {}

async function picture({ storeId, files, storage }: CleaningDeps, file: StoredFile): Promise<boolean> {
  const stored = await storage.get(storeId, file.storageKey);
  const work = () => (stored ? withoutPrivateParts(file.mimeType, stored) : null);
  const cleaned = stored && stored.byteLength > WORTH_A_TURN ? await inTurn(work) : work();
  if (stored && !cleaned) throw new CannotTell('The picture cannot be read.');
  if (!stored || !cleaned || cleaned === stored) {
    await files.markCleaned(file.id, file.version, CLEANED);
    return false;
  }
  if (!(await files.claim(file, cleaned.byteLength, versionOf(cleaned)))) return false;
  await storage.put(storeId, file.storageKey, cleaned, file.mimeType);
  await files.markCleaned(file.id, file.version + 1, CLEANED);
  return true;
}

async function film({ storeId, files, storage, spool }: CleaningDeps, file: StoredFile): Promise<boolean> {
  const size = await storage.sizeOf(storeId, file.storageKey);
  const bytes = size ? await storage.read(storeId, file.storageKey, { start: 0, end: size - 1 }) : null;
  if (!size || !bytes) {
    await files.markCleaned(file.id, file.version, CLEANED);
    return false;
  }
  const waiting = await spool.receive(bytes, size);
  try {
    const cleaned = await spool.clean(waiting);
    if (!cleaned) throw new CannotTell('The index of the film is too large.');
    if (cleaned.sha256 === waiting.sha256) {
      await files.markCleaned(file.id, file.version, CLEANED);
      return false;
    }
    if (!(await files.claim(file, cleaned.size, cleaned.sha256.slice(0, VERSION_LENGTH)))) return false;
    await storage.putFile(storeId, file.storageKey, cleaned, file.mimeType);
    await files.markCleaned(file.id, file.version + 1, CLEANED);
    return true;
  } finally {
    await waiting.discard();
  }
}

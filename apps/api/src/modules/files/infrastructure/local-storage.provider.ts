/**
 * Files · infrastructure/local-storage.provider.ts
 * The disk-backed `StorageProvider`, for development and small self-hosts.
 *
 * Every key is written under the store's own directory, and the store id is
 * prepended HERE rather than trusted from the caller — a provider that took a
 * fully-formed key would hand any caller who could build a string the ability
 * to read another tenant's objects (R7). The path is also resolved and checked
 * against the store's root before anything is opened, because `../` in a key is
 * the oldest way out of a directory there is.
 *
 * Deliberately not clever. It is one of several providers behind the interface
 * (§4.6), and an S3 one is a sibling rather than a rewrite: `put`, `get`,
 * `delete` and `signedUrl` are the whole contract.
 * Layer: infrastructure.
 */

import { createHmac, randomUUID } from 'node:crypto';
import { copyFile, mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';

import type { StoreId } from '@deservefirst/contracts';

import type { ByteRange, LocalFile, StorageProvider, StoredObject } from '../../../core/adapters';
import { publicFileUrl, type StorageConfig } from '../config';
import { ObjectPathError, objectPathFor, sayIfFull } from '../domain';

export class LocalStorageProvider implements StorageProvider {
  private readonly root: string;

  constructor(
    private readonly config: StorageConfig,
    /**
     * Signs the URLs `signedUrl` hands out. Given, never read or defaulted
     * here: the platform decides once what to do when there is no secret.
     */
    private readonly secret: string = '',
  ) {
    this.root = resolve(config.root);
  }

  /**
   * The absolute path a key maps to, refusing anything that climbs out.
   *
   * Two checks, on purpose. `objectPathFor` settles what may be ASKED for; the
   * comparison below settles where it LANDED — against the storage root itself,
   * never against a directory the caller's own store id helped to build, which
   * is the mistake that made an earlier version of this check pass.
   */
  private pathFor(storeId: StoreId, path: string): string {
    const full = resolve(this.root, objectPathFor(this.config.prefix, String(storeId), path));
    if (!full.startsWith(this.root + sep)) throw new ObjectPathError();
    return full;
  }

  /**
   * Whether a path that exists is still this store's once links are followed.
   *
   * `pathFor` compares names, and a link inside the root has an honest one
   * whatever it points at. The root may itself be a link, as a mounted volume
   * often is, so both sides are resolved.
   */
  private async holds(storeId: StoreId, path: string): Promise<boolean> {
    const own = join(await realpath(this.root), this.config.prefix, String(storeId));
    const real = await realpath(path);
    return real === own || real.startsWith(own + sep);
  }

  async put(
    storeId: StoreId,
    path: string,
    body: Buffer,
    contentType: string,
  ): Promise<StoredObject> {
    await this.place(storeId, path, (partial) => writeFile(partial, body));
    return {
      key: path,
      size: body.byteLength,
      contentType,
      url: this.publicUrl(storeId, path),
    };
  }

  /**
   * Beside, then renamed over: a reader during a replacement gets the old
   * picture or the new one, never the first half of either.
   */
  private async place(storeId: StoreId, path: string, write: (partial: string) => Promise<void>): Promise<void> {
    const full = this.pathFor(storeId, path);
    await mkdir(dirname(full), { recursive: true }).catch((error: unknown) => {
      throw sayIfFull(error, 'storing a file');
    });
    if (!(await this.holds(storeId, dirname(full)))) throw new ObjectPathError();
    const partial = `${full}.${randomUUID()}.partial`;
    try {
      await write(partial);
      await rename(partial, full);
    } catch (error) {
      await rm(partial, { force: true });
      throw sayIfFull(error, 'storing a file');
    }
  }

  async putFile(storeId: StoreId, path: string, file: LocalFile): Promise<void> {
    await this.place(storeId, path, async (partial) => {
      try {
        await rename(file.path, partial);
      } catch (error) {
        // Waiting on another disk, so it has to be copied across.
        if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
        await copyFile(file.path, partial);
      }
    });
  }

  async sizeOf(storeId: StoreId, path: string): Promise<number | null> {
    return this.ifThere(storeId, path, async (full) => {
      const found = await stat(full);
      return found.isFile() ? found.size : null;
    });
  }

  async read(storeId: StoreId, path: string, { start, end }: ByteRange): Promise<Readable | null> {
    // Opened first, so an absent file is an answer here and not an error later.
    return this.ifThere(storeId, path, async (full) => (await open(full)).createReadStream({ start, end }));
  }

  async get(storeId: StoreId, path: string): Promise<Buffer | null> {
    return this.ifThere(storeId, path, (full) => readFile(full));
  }

  private async ifThere<T>(
    storeId: StoreId,
    path: string,
    use: (full: string) => Promise<T | null>,
  ): Promise<T | null> {
    try {
      const full = this.pathFor(storeId, path);
      return (await this.holds(storeId, full)) ? await use(full) : null;
    } catch (error) {
      // Absent is an answer, not a failure — a deleted file being read by a
      // stale page should 404, not 500.
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
        return null;
      }
      throw error;
    }
  }

  async delete(storeId: StoreId, path: string): Promise<void> {
    await rm(this.pathFor(storeId, path), { force: true });
  }

  /**
   * A URL that expires.
   *
   * The local provider serves public media, so this is not what the admin grid
   * uses — it exists because the interface promises it and a caller that needs
   * a time-boxed link (an export, an invoice) must get one from every provider,
   * not just the object stores.
   */
  async signedUrl(storeId: StoreId, path: string, expiresInSeconds: number): Promise<string> {
    if (!this.secret) throw new Error('A file URL cannot be signed without a secret.');
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const signature = createHmac('sha256', this.secret)
      .update(`${storeId}:${path}:${expires}`)
      .digest('hex')
      .slice(0, 32);
    return `${this.publicUrl(storeId, path)}?expires=${expires}&signature=${signature}`;
  }

  /** Where the bytes answer publicly. Built from config, never from a screen. */
  publicUrl(storeId: StoreId, path: string): string {
    return publicFileUrl(this.config, storeId, path);
  }
}

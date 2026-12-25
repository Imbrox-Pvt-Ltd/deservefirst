/**
 * Files · application/ports.ts
 * What the media library needs from outside itself.
 *
 * Each has a safe absence: no image engine serves originals, no quota is
 * unlimited, no usage source reports nothing used. Layer: application.
 */

import type { Reach } from '../../../core/entity-toolkit';
import type { FocalPoint, ImageVariant } from '../domain';

/** Something that can make a sized copy of an image. */
export interface ImageEngine {
  resize(
    body: Buffer,
    variant: ImageVariant & { readonly format: 'jpeg' | 'png' | 'webp' },
    focal: FocalPoint | null,
  ): Promise<Buffer>;
}

/**
 * How many bytes a store may keep; null is no limit.
 *
 * A function so a plan can answer per store. Until one does, the install's own
 * ceiling (`STORAGE_QUOTA_BYTES`) answers for all of them.
 */
export type StorageQuota = (storeId: string) => Promise<number | null>;

/** Everything that can show a file, as the library names it. A closed list. */
export const USAGE_KINDS = [
  'post', 'blog', 'page', 'policy', 'metaobject', 'product', 'collection', 'theme', 'preferences', 'shop', 'other',
] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

/** One place that shows a file. */
export interface FileUsage {
  readonly kind: UsageKind;
  readonly id: string;
  /** What the admin address needs besides the id: a post's blog, an entry's definition. */
  readonly parentId: string | null;
  /** Null for somebody who may not read that kind of thing: it may be a draft. */
  readonly title: string | null;
  /** Whether readers see it there. A draft that shows a file shows it to nobody. */
  readonly reach: Reach;
}

export interface FoundUsage extends FileUsage {
  /** The file's id. Never its name or address, which are what a rename touches. */
  readonly file: string;
  readonly title: string;
}

export interface UsageSource {
  readonly kind: UsageKind;
  /** Uses of these files, or of every file when `files` is null. */
  find(storeId: string, files: readonly string[] | null): Promise<readonly FoundUsage[]>;
}

/** What the service tells the outside when bytes may outlive their file. */
export interface LeftBehind {
  /** The public route must look again at which files it may not serve. */
  forgetServed(storeId: string): Promise<void>;
  warn(message: string, error: unknown): void;
}

/** A large upload on disk, not yet part of any library. */
export interface SpooledFile {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
  /** The first few kilobytes, which say what it is. */
  readonly head: Buffer;
  discard(): Promise<void>;
}

export interface UploadSpool {
  receive(source: AsyncIterable<Buffer>, limitBytes: number): Promise<SpooledFile>;
  /**
   * The same film without what its camera noted, written over where it lies.
   * `checked` is false when part of it could not be read, and stayed as it was.
   */
  clean(file: SpooledFile): Promise<SpooledFile & { readonly checked: boolean }>;
}

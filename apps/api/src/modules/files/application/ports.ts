/**
 * Files · application/ports.ts
 * What the media library needs from outside itself.
 *
 * Each has a safe absence: no image engine serves originals, no quota is
 * unlimited, no usage source reports nothing used. Layer: application.
 */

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

export type UsageKind = 'post' | 'page' | 'policy' | 'product' | 'collection' | 'theme' | 'other';

/** One place that shows a file. */
export interface FileUsage {
  readonly kind: UsageKind;
  readonly id: string;
  /** The blog a post is in, which its admin address needs. */
  readonly parentId: string | null;
  readonly title: string;
}

export interface FoundUsage extends FileUsage {
  /** The last part of the storage key, which is unique to one file. */
  readonly file: string;
}

export interface UsageSource {
  readonly kind: UsageKind;
  /** Uses of these files, or of every file when `files` is null. */
  find(storeId: string, files: readonly string[] | null): Promise<readonly FoundUsage[]>;
}

/** The part of a storage key that appears in every address of the file. */
export const fileNameOfKey = (key: string): string => key.slice(key.lastIndexOf('/') + 1);

/** Every one of this store's files a piece of text points at. */
export function filesNamedIn(text: string, storeId: string): readonly string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\/files\/([A-Za-z0-9_-]+)\/files\/([A-Za-z0-9._-]+)/g)) {
    // Sentence punctuation after a pasted address is not part of it.
    if (match[1] === storeId) found.add(match[2]!.replace(/\.+$/, ''));
  }
  return [...found];
}

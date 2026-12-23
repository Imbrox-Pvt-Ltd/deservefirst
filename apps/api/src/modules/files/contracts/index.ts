/**
 * Files · contracts/index.ts
 * What other modules may import from this one.
 *
 * The stored-file shape and its rules, and nothing about how they are stored: a
 * module that wants to attach an image to a product needs to know what a file
 * IS, and must not be able to reach the repository or the provider.
 * Layer: contracts.
 */

export {
  ALLOWED_MIME_TYPES,
  MAX_FILE_BYTES,
  isImage,
  safeFileName,
  storageKeyFor,
  type FileStatus,
  type StoredFile,
} from '../domain';
export { filesNamedIn, type FileView, type FoundUsage, type UsageSource } from '../application';

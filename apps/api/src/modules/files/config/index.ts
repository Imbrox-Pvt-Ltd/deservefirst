/**
 * Files · config/index.ts
 * Which storage backend this install writes to, and where.
 *
 * Read from the environment rather than chosen in code, because §4.6 makes the
 * store an adapter: the difference between a laptop and production must be
 * configuration, not a branch somebody has to find. The shape is S3's on
 * purpose — bucket, region, endpoint, prefix — so the local provider is the odd
 * one out rather than the model everything else has to be bent into.
 *
 * `publicBaseUrl` is what a file's URL is built from. It exists because the
 * bytes are eventually served by something that is not this process — a CDN, a
 * bucket website — and no screen should ever construct that URL itself (R2).
 * Layer: config.
 */

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { resolveFromInstall } from '../../../core/install-root';
import { DEFAULT_MAX_VIDEO_BYTES, MAX_FILE_BYTES } from '../domain/file';

export interface StorageConfig {
  /** Which registered provider to use. Unknown names fail at boot, loudly. */
  readonly provider: string;
  /** Where a local provider writes. Ignored by object stores. */
  readonly root: string;
  readonly bucket: string | null;
  readonly region: string | null;
  /** For S3-compatible stores that are not AWS. */
  readonly endpoint: string | null;
  /** Prefix inside the bucket, so one bucket can host more than one install. */
  readonly prefix: string;
  /** For a provider that signs its requests. Never logged, never in a message. */
  readonly accessKeyId?: string | null;
  readonly secretAccessKey?: string | null;
  readonly sessionToken?: string | null;
  /** The most one store may keep, in bytes. Null is no limit. */
  readonly quotaBytes?: number | null;
  /** The most one video may be, in bytes. */
  readonly maxVideoBytes?: number;
  /** Where a large upload waits until it is accepted. */
  readonly spoolDir?: string;
  /** Origin that serves the bytes; the API itself in development. */
  readonly publicBaseUrl: string;
}

/**
 * Where a relative storage root is anchored: the install, never the working
 * directory. See `core/install-root` — this is the bug that made every
 * thumbnail in the media library a broken image.
 */
export function storageConfigFromEnv(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  const configuredRoot = env.STORAGE_ROOT ?? '.data/files';
  const quota = env.STORAGE_QUOTA_BYTES?.trim() ?? '';
  // Refused at boot: a limit that silently parsed to nothing is no limit.
  if (quota !== '' && !/^\d+$/.test(quota)) {
    throw new Error('STORAGE_QUOTA_BYTES must be a whole number of bytes.');
  }

  const video = env.STORAGE_MAX_VIDEO_BYTES?.trim() ?? '';
  // The size column is a signed 32-bit number, and that is the ceiling.
  const maxVideoBytes = video === '' ? DEFAULT_MAX_VIDEO_BYTES : Number(video);
  if (!Number.isInteger(maxVideoBytes) || maxVideoBytes < MAX_FILE_BYTES || maxVideoBytes > 2 ** 31 - 1) {
    throw new Error(`STORAGE_MAX_VIDEO_BYTES must be a whole number from ${MAX_FILE_BYTES} to ${2 ** 31 - 1}.`);
  }

  return {
    provider: env.STORAGE_PROVIDER ?? 'local',
    // An absolute root is taken as given: somebody who wrote one meant it.
    root: resolveFromInstall(configuredRoot),
    bucket: env.STORAGE_BUCKET || null,
    region: env.STORAGE_REGION || null,
    endpoint: env.STORAGE_ENDPOINT || null,
    prefix: env.STORAGE_PREFIX ?? '',
    accessKeyId: env.STORAGE_ACCESS_KEY_ID || null,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY || null,
    sessionToken: env.STORAGE_SESSION_TOKEN || null,
    maxVideoBytes,
    spoolDir: env.STORAGE_SPOOL_DIR ? resolveFromInstall(env.STORAGE_SPOOL_DIR) : join(tmpdir(), 'deservefirst-uploads'),
    quotaBytes: quota === '' ? null : Number(quota),
    // Defaults to the API's own origin, which is what serves files in
    // development. Production points this at whatever fronts the bucket.
    publicBaseUrl: env.STORAGE_PUBLIC_URL ?? env.API_URL ?? 'http://127.0.0.1:5100',
  };
}

/**
 * Where a stored object answers publicly, whichever provider holds it.
 *
 * Without the storage prefix: that is where the bytes are kept, the address is
 * the platform's own route (or a CDN in front of it), and including it built
 * addresses the route could not answer. The version makes the address name
 * exact bytes, which is what lets it be cached for a year.
 */
export function publicFileUrl(
  config: Pick<StorageConfig, 'publicBaseUrl'>,
  storeId: string,
  key: string,
  version?: string | null,
): string {
  // slow-pattern: our own configuration, never a request.
  const address = `${config.publicBaseUrl.replace(/\/+$/, '')}/files/${storeId}/${key}`;
  return version ? `${address}?v=${version}` : address;
}

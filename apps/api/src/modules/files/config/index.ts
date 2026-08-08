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

import { resolveFromInstall } from '../../../core/install-root';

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

  return {
    provider: env.STORAGE_PROVIDER ?? 'local',
    // An absolute root is taken as given: somebody who wrote one meant it.
    root: resolveFromInstall(configuredRoot),
    bucket: env.STORAGE_BUCKET ?? null,
    region: env.STORAGE_REGION ?? null,
    endpoint: env.STORAGE_ENDPOINT ?? null,
    prefix: env.STORAGE_PREFIX ?? '',
    // Defaults to the API's own origin, which is what serves files in
    // development. Production points this at whatever fronts the bucket.
    publicBaseUrl: env.STORAGE_PUBLIC_URL ?? env.API_URL ?? 'http://127.0.0.1:5100',
  };
}

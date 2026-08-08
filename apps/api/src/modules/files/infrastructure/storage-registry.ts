/**
 * Files · infrastructure/storage-registry.ts
 * Which storage backends this install knows how to build.
 *
 * A registry rather than a switch, because §4.6 says the next backend must not
 * be an edit to the code that chooses one. A module or a deployment registers a
 * factory under a name; configuration names it; nothing else changes. The S3
 * provider that eventually lands here registers beside `local` and the call
 * sites never learn it exists.
 *
 * An unknown name fails at BOOT rather than on the first upload. A platform
 * that starts happily with `STORAGE_PROVIDER=s3` and no S3 provider registered
 * is a platform that looks healthy until a merchant tries to use it — and by
 * then the person who typo'd it has gone home.
 * Layer: infrastructure.
 */

import type { StorageProvider } from '../../../core/adapters';
import type { StorageConfig } from '../config';

export type StorageProviderFactory = (config: StorageConfig) => StorageProvider;

const FACTORIES = new Map<string, StorageProviderFactory>();

export function registerStorageProvider(name: string, factory: StorageProviderFactory): void {
  FACTORIES.set(name, factory);
}

/** Every backend registered, for diagnostics and for the boot failure message. */
export function registeredStorageProviders(): readonly string[] {
  return [...FACTORIES.keys()].sort();
}

export function createStorageProvider(config: StorageConfig): StorageProvider {
  const factory = FACTORIES.get(config.provider);
  if (!factory) {
    throw new Error(
      `STORAGE_PROVIDER is "${config.provider}", which no provider is registered for. ` +
        `Registered: ${registeredStorageProviders().join(', ') || '(none)'}.`,
    );
  }
  return factory(config);
}

/**
 * Web · lib/module-states.ts
 * Every module and its release, named in the reader's language.
 *
 * One reader for the operator screens, so the list, the search and the module's
 * own page cannot call the same module two things.
 * Layer: web/lib.
 */

import { apiFetch } from './api';
import { inOperatorsWords } from './module-names';
import { readerLocale } from './reader-locale';
import { translatorFor } from './server-translate';
import type { PlatformModuleStateDto } from './types';

export async function moduleStates(): Promise<readonly PlatformModuleStateDto[]> {
  const [{ data }, locale] = await Promise.all([
    apiFetch<PlatformModuleStateDto[]>('/platform/module-states'),
    readerLocale(),
  ]);
  return inOperatorsWords(data, translatorFor(locale));
}

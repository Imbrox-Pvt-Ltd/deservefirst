/**
 * Web · lib/refusal-words.ts
 * A refusal from the API, in the reader's language.
 *
 * The API answers with a catalogue key and its values, and an English sentence
 * for a log. Most screens show the sentence, so it is replaced here, once, on
 * its way in. A refusal without a key keeps its English for an English reader;
 * anybody else gets what its code means, except when only the English says
 * which value was wrong.
 * Layer: web/lib.
 */

import { permissionLabel } from './declared-words';
import type { ApiResponse } from './types';

type Refused = ApiResponse<unknown>['errors'][number];

type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string;

const BY_CODE: Readonly<Record<string, string>> = {
  not_found: 'error.code.notFound',
  conflict: 'error.code.conflict',
  unauthenticated: 'error.code.unauthenticated',
  forbidden: 'error.code.forbidden',
  internal_error: 'error.code.internal',
};

export function inReadersWords(t: Translate, locale: string, refused: Refused): Refused {
  const { reason, params = {}, code, detail } = refused;
  if (reason) {
    // A permission travels as its key. Its name is what a person knows.
    const named =
      typeof params.permission === 'string'
        ? { ...params, permission: permissionLabel(t, { key: params.permission, label: params.permission }) }
        : params;
    const words = t(reason, named);
    if (words !== reason) return { ...refused, params: named, detail: words };
  }
  const meaning = locale.startsWith('en') ? undefined : BY_CODE[code];
  return meaning ? { ...refused, detail: t(meaning) } : { ...refused, detail };
}

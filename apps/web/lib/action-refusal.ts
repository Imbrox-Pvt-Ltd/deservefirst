/**
 * Web · lib/action-refusal.ts
 * A refused write, in the shape a form shows.
 *
 * The API's own key, values and field when it answered. An ended session and
 * an answer that never came each have their own sentence, because in both the
 * thing to do next is not in the form.
 * Layer: web/lib (server).
 */

import { ApiError } from './api';
import type { ContentResult } from './content-admin';

export function refusedWrite(error: unknown): ContentResult<never> {
  if (!(error instanceof ApiError)) return { ok: false, reason: 'cms.save.unreachable' };
  return {
    ok: false,
    error: error.message,
    reason:
      error.reason ??
      (error.status === 401 ? 'cms.save.signedOut' : error.status >= 500 ? 'cms.save.serverError' : undefined),
    params: error.params,
    field: error.pointer,
    conflict: error.code === 'conflict',
  };
}

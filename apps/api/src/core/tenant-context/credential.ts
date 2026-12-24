/**
 * Core · tenant-context/credential.ts
 * What a caller showed to be let in: their session, or an app's token.
 *
 * Kept beside the request context under a symbol. It follows every copy of the
 * context, and is in no contract, no JSON and no log line. A write that gives
 * lasting access asks with it whether the caller is still let in: see
 * `core/lasting-access`.
 * Layer: core.
 */

import type { RequestContext } from '@deservefirst/contracts';

export type ShownCredential = { readonly sessionId: string } | { readonly appTokenId: string };

const SHOWN = Symbol('credential');

export const withCredential = (context: RequestContext, credential: ShownCredential): RequestContext =>
  ({ ...context, [SHOWN]: credential }) as RequestContext;

export const credentialOf = (context: RequestContext): ShownCredential | null =>
  (context as { [SHOWN]?: ShownCredential })[SHOWN] ?? null;

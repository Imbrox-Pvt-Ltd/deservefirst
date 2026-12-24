/**
 * Content · application/earlier-handles.ts
 * Remembering the name a record gives up when it is renamed.
 *
 * Themes find records by these, so writing one changes what the public sees. A
 * draft may take a name that something live gave up; when somebody who may not
 * publish renames that draft, the live record keeps the name.
 * Layer: application.
 */

import { mayPublish, type PublishRight } from '../../../core/entity-toolkit';

export interface EarlierHandle {
  readonly kind: 'blog' | 'article' | 'page' | 'menu' | 'entry';
  /** The blog a post was in, or the type an entry is of: its handle is unique only there. */
  readonly scope?: string;
  readonly was: string;
  readonly subjectId: string;
}

export interface EarlierHandlesPort {
  remember(earlier: EarlierHandle): Promise<void>;
}

/** The rename is saved by now. Losing this must not tell somebody that it was not. */
export async function rememberHandle(
  port: EarlierHandlesPort | undefined,
  right: PublishRight,
  earlier: EarlierHandle,
): Promise<void> {
  if (!mayPublish(right)) return;
  try {
    await port?.remember(earlier);
  } catch (error) {
    console.warn(`[content] could not remember the old handle of ${earlier.kind} ${earlier.subjectId}:`, error);
  }
}

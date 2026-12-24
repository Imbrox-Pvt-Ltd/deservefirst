/**
 * Content · application/earlier-handles.ts
 * Remembering the name a record gives up when it is renamed.
 * Layer: application.
 */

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
  earlier: EarlierHandle,
): Promise<void> {
  try {
    await port?.remember(earlier);
  } catch (error) {
    console.warn(`[content] could not remember the old handle of ${earlier.kind} ${earlier.subjectId}:`, error);
  }
}

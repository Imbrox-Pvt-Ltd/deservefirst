/**
 * Web · lib/keep-open.tsx
 * One place that keeps a screen open when the API gives no answer.
 *
 * `export default keepOpen(async function SomePage(…) { … })`. The page is
 * written as if this were not here: it draws its form, or a failure through
 * `refusal(error)`. What comes back is told apart once. No answer keeps what was
 * open, with a line above it; a first visit gets the failure and "Try again".
 * Everything else, a refusal, a closed module, a missing record, is an answer
 * and takes the place of the old screen. So does being sent elsewhere.
 * Layer: web/lib.
 */

import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { KeepScreen } from '../components/KeepScreen';
import { SessionUnreadable } from '../components/SessionUnreadable';
import { isNoAnswer, UnreachableError } from './unreachable';

type Failure = { readonly unanswered?: boolean; readonly error?: unknown };

/** Is this the screen of a question that got no answer? */
function isUnanswered(drawn: ReactNode): boolean {
  if (!isValidElement<Failure>(drawn)) return false;
  const { unanswered, error } = drawn.props;
  if (drawn.type === SessionUnreadable) return isNoAnswer(error);
  return Boolean(unanswered ?? (error as Failure | null | undefined)?.unanswered);
}

/** Next's own signals (sent elsewhere, not found) and our mistakes are not the API being busy. */
function isApiSilent(error: unknown): boolean {
  if (typeof (error as { digest?: unknown } | null)?.digest === 'string') return false;
  const known = error instanceof UnreachableError || typeof (error as { status?: unknown } | null)?.status === 'number';
  return known && isNoAnswer(error);
}

/**
 * `keyOf` is for a page that draws different things at one address, by its
 * search: one of them never stands in for another.
 */
export function keepOpen<Props>(
  page: (props: Props) => ReactNode | Promise<ReactNode>,
  keyOf?: (props: Props) => Promise<string>,
): (props: Props) => Promise<ReactElement> {
  return async (props) => {
    const key = await keyOf?.(props);
    let drawn: ReactNode;
    try {
      drawn = await page(props);
    } catch (error) {
      if (!isApiSilent(error)) throw error;
      return <KeepScreen key={key} instead={<SessionUnreadable error={error} />} />;
    }
    // A page that says it by itself is already right.
    if (isValidElement(drawn) && drawn.type === KeepScreen) return drawn;
    return isUnanswered(drawn) ? <KeepScreen key={key} instead={drawn} /> : <KeepScreen key={key} screen={drawn} />;
  };
}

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
 * The page is kept as well when another store was opened in another tab.
 * Layer: web/lib.
 */

import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { EnterAgain } from '../components/EnterAgain';
import { KeepScreen } from '../components/KeepScreen';
import { SessionUnreadable } from '../components/SessionUnreadable';
import { OTHER_STORE, storeElsewhere, storeTakenAway, type StoreElsewhere } from './store-elsewhere';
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

/** The page as it was, under the notice; with nothing open yet, into its store again. */
function left({ id, name, enter }: StoreElsewhere, key: string | undefined): ReactElement {
  return <KeepScreen key={key} instead={<EnterAgain to={enter} />} elsewhere={{ id, name }} />;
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
    // Not drawn at all: it would be with the rights of the other store. The
    // frame around it says what happened.
    const elsewhere = await storeElsewhere();
    if (elsewhere) return left(elsewhere, key);
    let drawn: ReactNode;
    try {
      drawn = await page(props);
    } catch (error) {
      const taken = (error as { reason?: unknown } | null)?.reason === OTHER_STORE ? await storeTakenAway() : null;
      if (taken) return left(taken, key);
      if (!isApiSilent(error)) throw error;
      return <KeepScreen key={key} instead={<SessionUnreadable error={error} />} />;
    }
    if (isValidElement<{ message?: unknown }>(drawn) && drawn.props.message === OTHER_STORE) {
      const taken = await storeTakenAway();
      if (taken) return left(taken, key);
    }
    // A page that says it by itself is already right.
    if (isValidElement(drawn) && drawn.type === KeepScreen) return drawn;
    return isUnanswered(drawn) ? <KeepScreen key={key} instead={drawn} /> : <KeepScreen key={key} screen={drawn} />;
  };
}

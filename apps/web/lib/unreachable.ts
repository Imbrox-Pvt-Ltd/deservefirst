/**
 * Web · lib/unreachable.ts
 * The API gave no answer, said in the reader's own language.
 *
 * `fetch failed` is the runtime talking to whoever runs the server. It reached
 * people who can do nothing with it, in English. The runtime's words go to the
 * server's log now, and the person is told what happened and what to do.
 * Layer: web/lib.
 */

/** No answer, or an answer from something in between that is not the API. */
export class UnreachableError extends Error {
  /** The catalogue key. `message` is the same sentence, already translated. */
  readonly reason = 'error.unreachable';
  /** Kept when something did answer: a 401 is still a 401. */
  readonly status: number | undefined;
  constructor(message: string, status?: number, options?: ErrorOptions) {
    super(message, options);
    this.name = 'UnreachableError';
    this.status = status;
  }
}

/** Busy, broken or not there: nobody said no. A 401, 403 or 404 is an answer. */
export function isNoAnswer(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status === undefined || status === 429 || status >= 500;
}

/**
 * The first of the browser's languages this admin is written in, else English.
 *
 * For when nobody can say who is reading. In the order the header gives them;
 * browsers already sort by preference, so the quality values add nothing.
 */
export function browserLocale(
  header: string | null | undefined,
  offered: readonly string[] = ['en', 'fr'],
): string {
  return (
    (header ?? '')
      .split(',')
      .map((entry) => entry.split(';')[0]!.trim().toLowerCase().split('-')[0]!)
      .find((language) => offered.includes(language)) ?? 'en'
  );
}

/** Runs one call and reads its JSON, or throws the sentence above. */
export async function answerOf<T>(
  send: () => Promise<Response>,
  say: () => Promise<string>,
): Promise<{ response: Response; body: T }> {
  let response: Response | undefined;
  try {
    response = await send();
    return { response, body: (await response.json()) as T };
  } catch (cause) {
    console.error('The API gave no usable answer.', response?.status ?? '', cause);
    throw new UnreachableError(await say(), response?.status, { cause });
  }
}

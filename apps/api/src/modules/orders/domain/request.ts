/**
 * Orders · domain/request.ts
 * The Request aggregate — a buyer's inquiry, not a sale.
 *
 * ADR 0001 D10 defers checkout, payment and tax to a later phase, and this
 * module is what makes that a real product rather than a gap. A Request carries
 * lines, quantities and quoted prices; it has no payment state, no tax, and no
 * fulfilment, because §25.1 is right that those four light up together and half
 * of them is worse than none.
 *
 * The deliberate omission is the design. A `paid` flag here would invite exactly
 * the half-built checkout the phasing exists to prevent.
 * Layer: domain (pure).
 */

import { addMoney, type Money, money, multiplyMoney } from '@deservefirst/contracts';

/**
 * A request moves forward through quoting and ends in one of four terminal
 * states. There is no `paid` — taking money is Phase 2.
 *
 * **B28-STD-001 / §4.7 / R31.** A const object rather than a bare union, and
 * the type is derived from it rather than written twice. The union alone gave
 * the compiler everything it needed and gave a READER nothing: every caller
 * spelled `'submitted'` as a literal, the manifest and the contract each
 * repeated the seven values by hand, and nothing tied those three lists
 * together. Renaming a status meant finding every string in the repository and
 * hoping.
 *
 * Per aggregate, deliberately, and not one platform-wide `Status` enum. A
 * request's `cancelled` and an order's `cancelled` are different facts about
 * different things that happen to share a word — merging them is how a
 * transition table starts permitting moves nobody designed.
 */
export const REQUEST_STATUS = {
  draft: 'draft',
  submitted: 'submitted',
  quoted: 'quoted',
  accepted: 'accepted',
  declined: 'declined',
  expired: 'expired',
  cancelled: 'cancelled',
} as const;

export type RequestStatus = (typeof REQUEST_STATUS)[keyof typeof REQUEST_STATUS];

/**
 * Every status, in the order a request moves through them.
 *
 * Ordered rather than alphabetical because this list is what a manifest's
 * `enum` values and a filter's options are built from, and a merchant reading
 * a dropdown is reading a lifecycle.
 */
export const REQUEST_STATUSES: readonly RequestStatus[] = Object.values(REQUEST_STATUS);

export interface RequestLine {
  readonly id: string;
  /** References a catalog product through its published contract, never its tables. */
  readonly productId: string;
  readonly variantId: string | null;
  /** Captured at the time of request so a later price change does not rewrite history. */
  readonly title: string;
  readonly sku: string | null;
  readonly quantity: number;
  /** What the catalog listed when the buyer asked. */
  readonly listPrice: Money;
  /** What the merchant is offering. Null until quoted. */
  readonly quotedPrice: Money | null;
  readonly note: string | null;
}

export interface Request {
  readonly id: string;
  /** Human-facing reference, e.g. "RFQ-1001". */
  readonly reference: string;
  readonly customerId: string | null;
  readonly contactEmail: string | null;
  readonly contactName: string | null;
  readonly status: RequestStatus;
  readonly currency: string;
  readonly lines: readonly RequestLine[];
  readonly note: string | null;
  readonly internalNote: string | null;
  /** Set when quoted; a quote that never expires is a price list. */
  readonly quoteExpiresAt: Date | null;
  readonly submittedAt: Date | null;
  readonly respondedAt: Date | null;
  readonly version: number;
}

/**
 * Why a request refused, as a value a machine can read.
 *
 * **B28-STD-002 / §4.9.4 / R32.** Every refusal here used to carry an English
 * sentence and nothing else, so the only way for a screen to say "the quote
 * expired" in French was to match on the words — and the words are the thing
 * most likely to be improved. The `code` is the contract; the sentence is a
 * fallback for logs and for a client that has no catalogue.
 *
 * Named per refusal rather than per field: `lines` covers eight different
 * problems, and telling a merchant which one is the entire point.
 */
export type RequestRefusal =
  | 'request.contact.required'
  | 'request.lines.required'
  | 'request.lines.tooMany'
  | 'request.lines.duplicateProduct'
  | 'request.lines.quantityWhole'
  | 'request.lines.quantityImplausible'
  | 'request.lines.currencyMismatch'
  | 'request.lines.quoteCurrencyMismatch'
  | 'request.lines.negativePrice'
  | 'request.lines.negativeQuote'
  | 'request.lines.unknownLine'
  | 'request.quoteExpiresAt.required'
  | 'request.status.transitionNotAllowed'
  | 'request.status.notMutable'
  | 'request.status.cannotSendQuote'
  /**
   * The three added in Batch 65, closing **B60-004**.
   *
   * `canAccept` and `canSendQuote` used to answer with an English sentence and
   * no key at all, so the service raised a 422 a French admin could not read
   * and a catalogue could not reach. Each of the three cases they actually
   * distinguish gets its own key, because "the request is not quoted", "the
   * quote has run out" and "the lines are not priced yet" are three different
   * things for a merchant to do next.
   */
  | 'request.status.notQuoted'
  | 'request.quote.expired'
  | 'request.lines.notAllPriced'
  | 'request.quote.blockedByApp'
  | 'request.price.malformed';

/** Values a catalogue interpolates into the message for a refusal. */
export type RefusalParams = Readonly<Record<string, string | number>>;

export class RequestInvariantError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    /**
     * The code and its parameters.
     *
     * Optional so this could be introduced without rewriting every throw site
     * in one commit — but every site in this module passes them, and a caller
     * that omits them is visible because `code` is undefined rather than
     * because a sentence looks slightly different.
     */
    readonly code?: RequestRefusal,
    readonly params: RefusalParams = {},
  ) {
    super(`Request ${field}: ${detail}`);
    this.name = 'RequestInvariantError';
  }
}

export const MAX_LINES = 250;
export const MAX_QUANTITY = 1_000_000;

export function assertRequestValid(request: Request): void {
  // A request nobody can be reached about cannot be quoted.
  if (!request.customerId && !request.contactEmail) {
    throw new RequestInvariantError(
      'contact',
      'needs a customer or a contact email address',
      'request.contact.required',
    );
  }
  if (request.lines.length === 0 && request.status !== REQUEST_STATUS.draft) {
    throw new RequestInvariantError(
      'lines',
      'a submitted request needs at least one line',
      'request.lines.required',
    );
  }
  if (request.lines.length > MAX_LINES) {
    throw new RequestInvariantError('lines', `at most ${MAX_LINES} lines`, 'request.lines.tooMany', {
      max: MAX_LINES,
    });
  }

  for (const line of request.lines) {
    assertLineValid(line, request.currency);
  }

  const references = new Set<string>();
  for (const line of request.lines) {
    const key = `${line.productId}:${line.variantId ?? ''}`;
    if (references.has(key)) {
      throw new RequestInvariantError(
        'lines',
        'the same product appears twice — merge the quantities instead',
        'request.lines.duplicateProduct',
      );
    }
    references.add(key);
  }

  if (request.status === REQUEST_STATUS.quoted && request.quoteExpiresAt === null) {
    throw new RequestInvariantError(
      'quoteExpiresAt',
      'a quote must have an expiry — an open-ended quote is a price list',
      'request.quoteExpiresAt.required',
    );
  }
}

function assertLineValid(line: RequestLine, currency: string): void {
  if (!Number.isInteger(line.quantity) || line.quantity < 1) {
    throw new RequestInvariantError(
      'lines',
      `quantity for "${line.title}" must be a whole number of at least 1`,
      'request.lines.quantityWhole',
      { title: line.title },
    );
  }
  if (line.quantity > MAX_QUANTITY) {
    throw new RequestInvariantError(
      'lines',
      `quantity for "${line.title}" is implausible`,
      'request.lines.quantityImplausible',
      { title: line.title, max: MAX_QUANTITY },
    );
  }
  if (line.listPrice.currency !== currency) {
    throw new RequestInvariantError(
      'lines',
      `"${line.title}" is priced in ${line.listPrice.currency}, not ${currency}`,
      'request.lines.currencyMismatch',
      { title: line.title, priced: line.listPrice.currency, expected: currency },
    );
  }
  if (line.quotedPrice && line.quotedPrice.currency !== currency) {
    throw new RequestInvariantError(
      'lines',
      `the quote for "${line.title}" is in a different currency`,
      'request.lines.quoteCurrencyMismatch',
      { title: line.title, expected: currency },
    );
  }
  if (line.listPrice.amountMinor < 0n) {
    throw new RequestInvariantError(
      'lines',
      `"${line.title}" cannot have a negative price`,
      'request.lines.negativePrice',
      { title: line.title },
    );
  }
  if (line.quotedPrice && line.quotedPrice.amountMinor < 0n) {
    throw new RequestInvariantError(
      'lines',
      `the quote for "${line.title}" cannot be negative`,
      'request.lines.negativeQuote',
      { title: line.title },
    );
  }
}

const ALLOWED: Readonly<Record<RequestStatus, readonly RequestStatus[]>> = {
  [REQUEST_STATUS.draft]: [REQUEST_STATUS.submitted, REQUEST_STATUS.cancelled],
  [REQUEST_STATUS.submitted]: [
    REQUEST_STATUS.quoted,
    REQUEST_STATUS.declined,
    REQUEST_STATUS.cancelled,
  ],
  [REQUEST_STATUS.quoted]: [
    REQUEST_STATUS.accepted,
    REQUEST_STATUS.declined,
    REQUEST_STATUS.expired,
    REQUEST_STATUS.cancelled,
  ],
  // Terminal. An accepted request becomes an order in Phase 2; it does not
  // reopen, because reopening after acceptance is how a quoted price silently
  // changes underneath a buyer.
  [REQUEST_STATUS.accepted]: [],
  [REQUEST_STATUS.declined]: [],
  [REQUEST_STATUS.expired]: [],
  [REQUEST_STATUS.cancelled]: [],
};

export function assertTransitionAllowed(from: RequestStatus, to: RequestStatus): void {
  if (from === to) return;
  if (!ALLOWED[from].includes(to)) {
    throw new RequestInvariantError(
      'status',
      `cannot move from ${from} to ${to}`,
      'request.status.transitionNotAllowed',
      { from, to },
    );
  }
}

export function isTerminal(status: RequestStatus): boolean {
  return ALLOWED[status].length === 0;
}

/**
 * What the buyer would pay if they accepted. Quoted prices win over list prices
 * line by line — a partially quoted request shows the merchant's offer where one
 * exists and the list price where it does not.
 *
 * This is a SUBTOTAL, deliberately: no tax, no shipping, no discounts. Naming it
 * `total` would imply a completeness this phase does not have.
 */
export function subtotal(request: Request): Money {
  return request.lines.reduce(
    (sum, line) => addMoney(sum, multiplyMoney(line.quotedPrice ?? line.listPrice, line.quantity)),
    money(0n, request.currency),
  );
}

/** What the buyer originally asked about, for showing the size of a discount. */
export function listSubtotal(request: Request): Money {
  return request.lines.reduce(
    (sum, line) => addMoney(sum, multiplyMoney(line.listPrice, line.quantity)),
    money(0n, request.currency),
  );
}

export function totalQuantity(request: Request): number {
  return request.lines.reduce((sum, line) => sum + line.quantity, 0);
}

/** Every line has an offer, so the request can be sent as a complete quote. */
export function isFullyQuoted(request: Request): boolean {
  return request.lines.length > 0 && request.lines.every((line) => line.quotedPrice !== null);
}

/**
 * A verdict a caller can raise without inventing words (**B60-004**).
 *
 * `reason` is a catalogue key and `params` its values, which is what every
 * other refusal in this module has carried since it was written. These two
 * predicates answered with an English sentence instead, so the service had
 * nothing to pass on: the 422 arrived with `code: validation_failed`, an
 * English `detail`, and **no `reason` field at all**. A French admin read
 * English; a catalogue could not have helped even if somebody had written the
 * entry.
 */
export interface RequestVerdict {
  readonly reason: RequestRefusal;
  readonly params: RefusalParams;
}

export type Verdict = { ok: true } | ({ ok: false } & RequestVerdict);

/**
 * The English fragment a log carries for a verdict.
 *
 * Beside the verdicts rather than at the throw site, so the sentence and the
 * key it belongs to are edited together — the two drifting apart is how a log
 * ends up describing a refusal the merchant never saw. This is the ONLY place
 * these words exist: what the merchant reads comes from the catalogue, keyed by
 * `reason`, and never from here (§4.9.4 / B58-005).
 */
export function verdictDetail(verdict: RequestVerdict): string {
  switch (verdict.reason) {
    case 'request.quote.expired':
      return 'the quote has expired';
    case 'request.status.notQuoted':
      return `cannot accept a request that is ${String(verdict.params.status)}`;
    case 'request.lines.notAllPriced':
      return `${String(verdict.params.unpriced)} line(s) still need a price`;
    case 'request.status.cannotSendQuote':
      return `cannot quote a request that is ${String(verdict.params.status)}`;
    default:
      return verdict.reason;
  }
}

/**
 * Whether this request can be sent as a quote, and if not, WHICH of the two
 * reasons applies (**B60-004**).
 *
 * They were one key until this batch — both failures raised
 * `request.status.cannotSendQuote` with `{status}`, so a submitted request
 * whose lines were simply not priced yet was told "a submitted request cannot
 * be quoted", which is false and unactionable: a submitted request is exactly
 * what a quote is sent from. The merchant's next move differs too — one is
 * "this is the wrong request", the other is "type the prices".
 */
export function canSendQuote(request: Request): Verdict {
  if (request.status !== REQUEST_STATUS.submitted) {
    return {
      ok: false,
      reason: 'request.status.cannotSendQuote',
      params: { status: request.status },
    };
  }
  if (!isFullyQuoted(request)) {
    return {
      ok: false,
      reason: 'request.lines.notAllPriced',
      /**
       * How many are missing, because "three lines still need a price" is a
       * merchant looking down a list and knowing when to stop.
       */
      params: { unpriced: request.lines.filter((line) => line.quotedPrice === null).length },
    };
  }
  return { ok: true };
}

/**
 * A quote past its expiry is expired whatever the stored status says — the
 * status is only updated when something touches the record, and a buyer must
 * never be able to accept a stale price because a job had not run yet.
 */
export function isQuoteExpired(request: Request, now: Date): boolean {
  if (request.status !== REQUEST_STATUS.quoted || !request.quoteExpiresAt) return false;
  return request.quoteExpiresAt.getTime() <= now.getTime();
}

/**
 * Whether this quote can be accepted (**B60-004**).
 *
 * The expiry case is checked FIRST, and the order is the whole point. The
 * service reads a request through `get`, which lazily flips a lapsed quote to
 * `expired` before anything else sees it — so by the time this ran, an expired
 * quote had already stopped being `quoted` and fell into the wrong branch. The
 * merchant whose quote ran out yesterday was told "only a quoted request can
 * be accepted", which is true, useless, and hides the one fact that tells them
 * what to do next.
 *
 * Both spellings of expiry are handled: the status the lazy transition leaves
 * behind, and a quote whose validity has passed but which nothing has read yet.
 */
export function canAccept(request: Request, now: Date): Verdict {
  if (request.status === REQUEST_STATUS.expired || isQuoteExpired(request, now)) {
    return { ok: false, reason: 'request.quote.expired', params: {} };
  }
  if (request.status !== REQUEST_STATUS.quoted) {
    return {
      ok: false,
      reason: 'request.status.notQuoted',
      params: { status: request.status },
    };
  }
  return { ok: true };
}

/** Sequential, human-facing reference. Ids are opaque; people quote numbers. */
export function buildReference(prefix: string, sequence: number): string {
  return `${prefix}${sequence}`;
}

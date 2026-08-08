/**
 * Storefront · application/redirect-service.ts
 * Deciding where an old link leads.
 *
 * The domain already knows which rules misbehave — loops, chains, targets on
 * somebody else's host — and the storefront already refuses them when it
 * compiles the table on each request. That refusal is invisible: the rule sits
 * in the list looking saved and simply never fires. This is where the same
 * check runs at the moment a merchant asks for it, so the answer arrives while
 * they can still act on it.
 *
 * Reading is not here. The generic surface serves the list from the resource
 * declaration, and a second list would be a second answer to one question.
 * Layer: application.
 */

import type { RedirectRecord, SqlUrlRedirects } from '../infrastructure/sql-redirects';
import { assertRedirectValid, normaliseRedirectPath, RedirectError } from '../domain/redirects';

export class RedirectRefused extends Error {
  constructor(
    readonly code: 'invalid' | 'taken' | 'not_found',
    message: string,
  ) {
    super(message);
    this.name = 'RedirectRefused';
  }
}

/** Emitting is optional so a test can build the service without a bus. */
export type EmitRedirectEvent = (
  type: 'storefront.redirect.created',
  payload: Record<string, unknown>,
) => Promise<void> | void;

export class RedirectService {
  constructor(
    private readonly redirects: SqlUrlRedirects,
    private readonly emit?: EmitRedirectEvent,
  ) {}

  async create(input: { from: string; to: string }): Promise<RedirectRecord> {
    const from = normaliseRedirectPath(input.from ?? '');
    const to = String(input.to ?? '').trim();

    if (from === '/' || from === '') {
      /**
       * Not a domain rule, because the domain is about rules that misbehave and
       * this one would work perfectly.
       *
       * That is the problem: it sends every visitor away from the store, and
       * the merchant cannot reach the admin's storefront link to undo it.
       */
      throw new RedirectRefused('invalid', 'The home page cannot be redirected.');
    }

    try {
      assertRedirectValid({ from, to });
    } catch (error) {
      if (error instanceof RedirectError) throw new RedirectRefused('invalid', error.message);
      throw error;
    }

    /**
     * One rule per source, refused rather than replaced.
     *
     * `compileRedirects` already discards the second of two rules for the same
     * path — silently, at request time, on whichever row it read first. A
     * merchant who has just typed the losing one would see it in the list and
     * never learn why the old link still goes to the old place.
     */
    const existing = await this.redirects.findByPath(from);
    if (existing) {
      throw new RedirectRefused(
        'taken',
        `"${from}" already redirects to "${existing.to}". Remove that rule first.`,
      );
    }

    const created = await this.redirects.create(from, to);
    await this.emit?.('storefront.redirect.created', {
      redirectId: created.id,
      from: created.from,
      to: created.to,
    });
    return created;
  }

  async remove(id: string): Promise<void> {
    const removed = await this.redirects.remove(id);
    if (!removed) throw new RedirectRefused('not_found', 'That redirect is no longer here.');
  }
}

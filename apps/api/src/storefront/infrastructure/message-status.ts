/**
 * Storefront · infrastructure/message-status.ts
 * Marking a contact message read, replied or spam, counting the unread ones,
 * and removing one for good.
 *
 * Small enough to sit here rather than behind a service: there is one field, no
 * invariant beyond the enum the controller already checks, and no event worth
 * emitting — nobody subscribes to "a merchant clicked read".
 * Layer: infrastructure.
 */

import { add, col, now, type Query } from '../../core/query';

export class SqlMessageStatus {
  constructor(
    private readonly query: Query,
    /** Takes back the email about a message, if it has not gone out. */
    private readonly forgetEmail: (id: string) => Promise<void> = async () => {},
  ) {}

  unread(): Promise<number> {
    return this.query.table('contact_messages').where('status', 'new').whereNull('deleted_at').count();
  }

  /** Messages stored since a moment, whatever became of them. */
  storedSince(at: Date): Promise<number> {
    return this.query.table('contact_messages').where('created_at', '>=', at).where('status', '<>', 'subscribed').count();
  }

  /**
   * The row goes, not a flag on it: this is what a person wrote, with their
   * address. Looked up first, so an id from another store cannot take back its
   * email; the email goes before the row, so a failure can be tried again.
   *
   * A subscriber is an address, so every sign-up it ever made goes with it.
   */
  async remove(id: string): Promise<{ id: string }> {
    const mine = () => this.query.table('contact_messages').where('id', id);
    const row = await mine().select('status', 'email').first();
    if (!row) throw missing();
    await this.forgetEmail(id);
    if (row.status === 'subscribed') {
      await this.query
        .table('contact_messages')
        .where('email', String(row.email))
        .where('status', 'subscribed')
        .delete();
    }
    await mine().delete();
    return { id };
  }

  async setStatus(id: string, status: string): Promise<{ id: string; status: string }> {
    /**
     * The store predicate is INJECTED by the adapter, not written here.
     *
     * Without it an id from another tenant would update their row — an id is
     * not a permission, and this endpoint takes one straight from a URL. It
     * used to be added by hand from `requireStoreContext`; now the table is
     * declared store-scoped and the adapter adds it to every statement,
     * including this one.
     *
     * `update()` reports what it changed, which is the other half. This used to
     * call `query()` — and MySQL answers an UPDATE with a header rather than an
     * array, so `affectedRows` was `undefined`, the zero-row check never fired,
     * and triaging another store's message reported SUCCESS while changing
     * nothing. The row was safe; the answer was a lie.
     */
    const affected = await this.query
      .table('contact_messages')
      .where('id', id)
      // A subscriber has no message to read or answer.
      .where('status', '<>', 'subscribed')
      .update({
        status,
        updated_at: now(),
        version: add(col('version'), 1),
      });

    /**
     * Nothing matched: either no such message, or one belonging to another
     * store. Answered identically and vaguely on purpose — telling a caller
     * which would let them probe for ids that exist elsewhere.
     */
    if (affected === 0) {
      throw missing();
    }

    return { id, status };
  }
}

const missing = () => Object.assign(new Error('No message with that id in this store.'), { status: 404 });

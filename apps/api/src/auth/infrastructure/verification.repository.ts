/**
 * Auth · infrastructure/verification.repository.ts
 * Storing verification and reset tokens.
 *
 * Every lookup is BY HASH, never by user and purpose, because that is the only
 * question redemption asks: "does this secret exist and is it live?". Finding a
 * token by user would let the caller redeem one it was never shown.
 *
 * Scope: platform. A verification token belongs to a PERSON, not a store —
 * confirming an address and resetting a password both happen before any store
 * is chosen, and often to somebody who has none. Scoping these queries by store
 * would not be a safety improvement; it would make them unable to find the row.
 * Layer: infrastructure.
 */

import type { UserId } from '@deservefirst/contracts';

import { type Query } from '../../core/query';
import type { TokenPurpose, TokenStatus, VerificationToken } from '../domain';

interface TokenRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  purpose: string;
  token_hash: string;
  status: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export class SqlVerificationTokenRepository {
  private readonly table = 'verification_tokens';

  constructor(private readonly query: Query) {}

  private toDomain(row: TokenRow): VerificationToken {
    return {
      id: row.id,
      userId: row.user_id as UserId,
      purpose: row.purpose as TokenPurpose,
      tokenHash: row.token_hash,
      status: row.status as TokenStatus,
      expiresAt: new Date(row.expires_at),
      usedAt: row.used_at ? new Date(row.used_at) : null,
      createdAt: new Date(row.created_at),
    };
  }

  async create(token: VerificationToken): Promise<void> {
    /**
     * The comment this replaces said "bound in the order the placeholders
     * appear in the SQL TEXT", because MySQL consumes `?` positionally and a
     * value added out of order is silently written to the wrong column — a real
     * bug here more than once. There is no order to get wrong now: the adapter
     * writes the placeholders and the caller writes names.
     */
    await this.query.table(this.table, { scope: 'none' }).insert([
      {
        id: token.id,
        handle: token.id,
        user_id: token.userId,
        purpose: token.purpose,
        token_hash: token.tokenHash,
        status: token.status,
        expires_at: token.expiresAt,
        used_at: token.usedAt,
        version: 1,
      },
    ]);
  }

  /** By hash: the only question redemption asks. */
  async findByHash(tokenHash: string): Promise<VerificationToken | null> {
    const row = await this.query
      .table<TokenRow>(this.table, { scope: 'none' })
      .where('token_hash', tokenHash)
      .first();
    return row ? this.toDomain(row) : null;
  }

  /**
   * Burns a token, and now reports whether there was one to burn.
   *
   * The write used to go through `query()`, which returns rows — so on MySQL it
   * could not have told anybody it changed nothing. That matters here more than
   * most places: this IS the single-use guarantee on a password reset, and a
   * silent no-op is a key that keeps working.
   *
   * The count is returned rather than thrown on, deliberately. Making an
   * already-used token an error is a behaviour change to a security flow and
   * belongs with the code that would have to handle it — the honest step now is
   * that the answer exists at all.
   */
  async markUsed(id: string, at: Date): Promise<number> {
    return this.query
      .table(this.table, { scope: 'none' })
      .where('id', id)
      .update({ status: 'used', used_at: at });
  }

  /**
   * Spends a confirmation link and records that the address is confirmed.
   *
   * A TIMESTAMP rather than a boolean, and the column already was one. When
   * matters: it dates the evidence for a deliverability complaint, and it is
   * what a re-verification after an address change compares against. A boolean
   * answers "is it verified" and nothing else.
   */
  async confirmAddress(link: { id: string; userId: UserId; at: Date }): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      const spent = await tx
        .table(this.table, { scope: 'none' })
        .where('id', link.id)
        .where('status', 'pending')
        .update({ status: 'used', used_at: link.at });
      if (spent === 0) return false;
      await tx.table('users', { scope: 'none' }).where('id', link.userId).update({ email_verified_at: link.at });
      return true;
    });
  }

  /**
   * Invalidates every outstanding token of one purpose for one person.
   *
   * Called before issuing a new one, so asking for a second reset email retires
   * the first. Without it, every reset ever requested stays live until it
   * expires — a mailbox full of working keys.
   */
  async revokeOutstanding(userId: UserId, purpose: TokenPurpose): Promise<number> {
    return this.query
      .table(this.table, { scope: 'none' })
      .where('user_id', userId)
      .where('purpose', purpose)
      .where('status', 'pending')
      .update({ status: 'revoked' });
  }
}

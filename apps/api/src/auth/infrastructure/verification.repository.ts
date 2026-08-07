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

import { Binder } from '../../core/database/bind';
import type { MysqlExecutor } from '../../core';
import type { SqlDialect } from '../../core';
import type { TokenPurpose, TokenStatus, VerificationToken } from '../domain';

interface TokenRow {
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
  constructor(
    private readonly executor: MysqlExecutor,
    private readonly dialect: SqlDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private p(index: number): string {
    return this.dialect.placeholder(index);
  }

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
     * Bound in the order the placeholders appear in the SQL TEXT.
     *
     * MySQL consumes `?` positionally, so a value added out of order is
     * silently written to the wrong column. This has been a real bug in this
     * codebase more than once, which is why each value is named here rather
     * than passed as a bare list.
     */
    const values: Record<string, unknown> = {
      id: token.id,
      handle: token.id,
      user_id: token.userId,
      purpose: token.purpose,
      token_hash: token.tokenHash,
      status: token.status,
      expires_at: token.expiresAt,
      used_at: token.usedAt,
      version: 1,
    };
    const columns = Object.keys(values);

    await this.executor.query(
      `INSERT INTO ${this.q('verification_tokens')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, i) => this.p(i + 1)).join(', ')})`,
      Object.values(values),
    );
  }

  /** By hash: the only question redemption asks. */
  async findByHash(tokenHash: string): Promise<VerificationToken | null> {
    const rows = await this.executor.query<TokenRow>(
      `SELECT * FROM ${this.q('verification_tokens')} WHERE ${this.q('token_hash')} = ${this.p(1)} LIMIT 1`,
      [tokenHash],
    );
    return rows[0] ? this.toDomain(rows[0]) : null;
  }

  async markUsed(id: string, at: Date): Promise<void> {
    const binder = new Binder(this.dialect);
    const status = binder.add('used');
    const usedAt = binder.add(at);
    const tokenId = binder.add(id);

    await this.executor.query(
      `UPDATE ${this.q('verification_tokens')}
          SET ${this.q('status')} = ${status},
              ${this.q('used_at')} = ${usedAt}
        WHERE ${this.q('id')} = ${tokenId}`,
      binder.parameters,
    );
  }

  /**
   * Invalidates every outstanding token of one purpose for one person.
   *
   * Called before issuing a new one, so asking for a second reset email retires
   * the first. Without it, every reset ever requested stays live until it
   * expires — a mailbox full of working keys.
   */
  async revokeOutstanding(userId: UserId, purpose: TokenPurpose): Promise<void> {
    const binder = new Binder(this.dialect);
    const revoked = binder.add('revoked');
    const owner = binder.add(userId);
    const kind = binder.add(purpose);
    const pending = binder.add('pending');

    await this.executor.query(
      `UPDATE ${this.q('verification_tokens')}
          SET ${this.q('status')} = ${revoked}
        WHERE ${this.q('user_id')} = ${owner}
          AND ${this.q('purpose')} = ${kind}
          AND ${this.q('status')} = ${pending}`,
      binder.parameters,
    );
  }
}

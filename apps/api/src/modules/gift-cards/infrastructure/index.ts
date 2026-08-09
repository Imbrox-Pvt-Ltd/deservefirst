/**
 * Gift cards · infrastructure/index.ts
 * A store's gift cards, and the two statements that move money.
 *
 * Store-scoped on every statement through the shared aggregate repository. The
 * two worth reading are `deduct` and `refund`: both are single conditional
 * UPDATEs rather than read-modify-writes, because two checkouts spending the
 * last £10 at the same instant is the failure this whole module exists to
 * prevent, and no amount of care in the domain can stop it — only the write can.
 * Layer: infrastructure.
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

import { SqlAggregateRepository } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import {
  add,
  caseWhen,
  col,
  compare,
  isNull,
  now,
  or,
  sub,
  type Query,
} from '../../../core/query';
import type { GiftCard, GiftCardStatus } from '../domain';

interface GiftCardRow extends Record<string, unknown> {
  id: string;
  last_four: string;
  code_hash: string;
  initial_balance_minor: number;
  balance_minor: number;
  currency: string;
  status: string;
  expires_at: Date | string | null;
  customer_id: string | null;
  note: string | null;
  version: number;
}

export class SqlGiftCardRepository extends SqlAggregateRepository<GiftCard, GiftCardRow> {
  protected readonly tableName = 'gift_cards';
  protected readonly operation = 'giftCards.cards';

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    protected readonly resource: ResourceDefinition,
    /**
     * The Query Adapter. The two statements that move money go through it; the
     * reads this class inherits from `SqlAggregateRepository` have not migrated
     * yet and are dated debt rather than an exception (§4.10.3).
     */
    private readonly query: Query,
  ) {
    super(executor, dialect);
  }

  protected toDomain(row: GiftCardRow): GiftCard {
    return {
      id: row.id,
      lastFour: String(row.last_four ?? ''),
      codeHash: String(row.code_hash ?? ''),
      initialBalanceMinor: Number(row.initial_balance_minor ?? 0),
      balanceMinor: Number(row.balance_minor ?? 0),
      currency: String(row.currency ?? 'USD'),
      status: String(row.status ?? 'active') as GiftCardStatus,
      expiresAt: row.expires_at ? new Date(row.expires_at as string) : null,
      customerId: row.customer_id === null || row.customer_id === undefined ? null : String(row.customer_id),
      note: row.note === null || row.note === undefined ? null : String(row.note),
      version: Number(row.version ?? 1),
    };
  }

  protected toColumns(entity: GiftCard): Record<string, unknown> {
    return {
      last_four: entity.lastFour,
      code_hash: entity.codeHash,
      initial_balance_minor: entity.initialBalanceMinor,
      balance_minor: entity.balanceMinor,
      currency: entity.currency,
      status: entity.status,
      expires_at: entity.expiresAt,
      customer_id: entity.customerId,
      note: entity.note,
    };
  }

  /**
   * A card by its hash — the lookup a shopper's typed code becomes.
   *
   * Store-scoped like everything else, which also means a code issued by one
   * shop cannot be spent at another even if somebody types it there.
   */
  /**
   * A card by its hash — the lookup a shopper's typed code becomes.
   *
   * Store-scoped by the adapter rather than by this method remembering, which
   * also means a code issued by one shop cannot be spent at another even if
   * somebody types it there.
   */
  async findByHash(codeHash: string): Promise<GiftCard | null> {
    const row = await this.query
      .table<GiftCardRow>(this.tableName)
      .where('code_hash', codeHash)
      .whereNull('deleted_at')
      .first();

    return row ? this.toDomain(row) : null;
  }

  /**
   * Takes an amount off, and the balance is part of the WHERE.
   *
   * `balance_minor >= ?` is the whole guard. Two orders placed in the same
   * instant both pass a check made in application code and both write the same
   * lower balance — the shop paying twice for money it was given once.
   * Subtracting in the database, conditional on there being enough, means the
   * second affects no row and the caller is told.
   *
   * **Written through the Query Adapter (ADR 0007), and the SET order is no
   * longer this file's problem.** Batch 26 fixed B26-002 here by hand — status
   * assigned before the balance moves, with a comment begging the next reader
   * not to tidy it. The adapter now derives that order from the expressions
   * themselves, so the bug is not fixed but unwritable: see `orderAssignments`.
   *
   * The store predicate is injected too. This method no longer names a tenant.
   */
  async deduct(id: string, amountMinor: number): Promise<boolean> {
    const affected = await this.query
      .table(this.tableName)
      .where('id', id)
      .where('status', '<>', 'disabled')
      // Enough left to take. The guard that makes two simultaneous spends safe.
      .where('balance_minor', '>=', amountMinor)
      .whereCondition(or(isNull(col('expires_at')), compare(col('expires_at'), '>', now())))
      .whereNull('deleted_at')
      .update({
        balance_minor: sub(col('balance_minor'), amountMinor),
        /**
         * Derived from the balance BEFORE this spend — which is what the
         * adapter guarantees on both dialects. `balance_minor <= amount` is
         * exactly "this spend takes everything", given the `>=` guard above.
         */
        status: caseWhen(
          [
            { when: compare(col('status'), '=', 'disabled'), then: 'disabled' },
            { when: compare(col('balance_minor'), '<=', amountMinor), then: 'used' },
          ],
          'active',
        ),
        updated_at: now(),
      });

    return affected > 0;
  }

  /**
   * Gives back an amount that was claimed for an order which never came to be.
   *
   * The ceiling is in the WHERE for the same reason the deduction's floor is: a
   * bug in a caller must not be able to mint money. A refund that would exceed
   * the face value affects no row rather than silently inflating the balance.
   */
  async refund(id: string, amountMinor: number): Promise<void> {
    await this.query
      .table(this.tableName)
      .where('id', id)
      .whereCondition(
        compare(add(col('balance_minor'), amountMinor), '<=', col('initial_balance_minor')),
      )
      .whereNull('deleted_at')
      .update({
        balance_minor: add(col('balance_minor'), amountMinor),
        status: caseWhen(
          [{ when: compare(col('status'), '=', 'disabled'), then: 'disabled' }],
          'active',
        ),
        updated_at: now(),
      });
  }
}

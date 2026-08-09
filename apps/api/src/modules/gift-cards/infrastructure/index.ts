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

import { Binder, writerFor } from '../../../core/database/bind';
import { SqlAggregateRepository } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';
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
  async findByHash(codeHash: string): Promise<GiftCard | null> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${q('gift_cards')}
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('giftCards.byHash').storeId as string)}
          AND ${q('code_hash')} = ${bind.add(codeHash)}
          AND ${q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<GiftCardRow>(statement.sql, statement.parameters);
    return rows[0] ? this.toDomain(rows[0]) : null;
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
   * `status` is recomputed in the same statement rather than in a second one, so
   * a spent card can never sit in the list still reading `active`.
   */
  async deduct(id: string, amountMinor: number): Promise<boolean> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    /**
     * `status` is assigned BEFORE `balance_minor`, and that order is load-bearing.
     *
     * MySQL evaluates the assignments in a `SET` list left to right, and a later
     * expression sees the NEW value of a column assigned earlier. Postgres
     * evaluates every assignment against the old row. So a statement that
     * decrements the balance first and then computes a status from
     * `balance_minor - ?` subtracts the amount twice on MySQL and once on
     * Postgres — the same statement, two answers.
     *
     * It was written that way, and a £50 card with £10 spent came back marked
     * `used` with £40 still on it: a customer's remaining balance destroyed by a
     * partial redemption. Computing the status first means both dialects read
     * the pre-spend balance, and `balance_minor <= ?` is exactly "this spend
     * takes everything" given the `>= ?` guard in the WHERE.
     *
     * `gift-card-statement.test.mjs` asserts the ordering, because a reader
     * tidying this into a more natural order would reintroduce it silently.
     */
    const sql = `UPDATE ${q('gift_cards')}
        SET ${q('status')} = CASE
              WHEN ${q('status')} = 'disabled' THEN 'disabled'
              WHEN ${q('balance_minor')} <= ${bind.add(amountMinor)} THEN 'used'
              ELSE 'active' END,
            ${q('balance_minor')} = ${q('balance_minor')} - ${bind.add(amountMinor)},
            ${q('updated_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('giftCards.deduct').storeId as string)}
          AND ${q('id')} = ${bind.add(id)}
          AND ${q('status')} <> 'disabled'
          AND ${q('balance_minor')} >= ${bind.add(amountMinor)}
          AND (${q('expires_at')} IS NULL OR ${q('expires_at')} > CURRENT_TIMESTAMP(3))
          AND ${q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const result = await writerFor(this.executor, 'giftCards.deduct').execute(
      statement.sql,
      statement.parameters,
    );
    return result.affectedRows > 0;
  }

  /**
   * Puts an amount back, capped at what the card was issued for.
   *
   * The cap is the same rule the domain enforces for a manual adjustment, and it
   * is repeated here for the same reason the deduction's floor is: a bug in a
   * caller must not be able to mint money. A refund that would exceed the face
   * value affects no row rather than silently inflating the balance.
   */
  async refund(id: string, amountMinor: number): Promise<void> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${q('gift_cards')}
        SET ${q('balance_minor')} = ${q('balance_minor')} + ${bind.add(amountMinor)},
            ${q('status')} = CASE WHEN ${q('status')} = 'disabled' THEN 'disabled' ELSE 'active' END,
            ${q('updated_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('giftCards.refund').storeId as string)}
          AND ${q('id')} = ${bind.add(id)}
          AND ${q('balance_minor')} + ${bind.add(amountMinor)} <= ${q('initial_balance_minor')}
          AND ${q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'giftCards.refund').execute(statement.sql, statement.parameters);
  }
}

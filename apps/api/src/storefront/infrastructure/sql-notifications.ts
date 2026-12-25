/**
 * Storefront · infrastructure/sql-notifications.ts
 * What a store has decided about its emails, who is told besides it, and
 * whether its own address was confirmed.
 *
 * Scoped to a store named by the caller, as the preferences are: a visitor's
 * request sends these emails, and it found its store by a hostname.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { isDuplicateKey } from '../../core/entity-toolkit/named-write';
import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { now, Query } from '../../core/query';
import type { StoredNotification } from '../application/notification-service';
import type { StoreEmailRecord } from '../application/store-email-service';
import type { TemplateSource } from '../domain/notifications';

type Row = Record<string, unknown>;

const NOTIFICATIONS = 'store_notifications';
const RECIPIENTS = 'store_notification_recipients';
const CONFIRMATIONS = 'store_email_confirmations';
/** A store has one email address. */
const CONTACT = 'contact';

const storedFrom = (row: Row): StoredNotification => ({
  name: String(row.handle),
  enabled: Boolean(row.enabled),
  source: row.subject === null || row.body === null || row.subject === undefined || row.body === undefined
    ? null
    : { subject: String(row.subject), body: String(row.body) },
  version: Number(row.version),
});

export class SqlNotifications {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect, private readonly storeId: string) {
    this.query = new Query(executor, dialect, { storeScopedTables: [NOTIFICATIONS, RECIPIENTS, CONFIRMATIONS] });
  }

  private table(name: string) {
    return this.query.forStore(this.storeId).table<Row>(name);
  }

  async all(): Promise<readonly StoredNotification[]> {
    return (await this.table(NOTIFICATIONS).select('handle', 'enabled', 'subject', 'body', 'version').get()).map(storedFrom);
  }

  async find(name: string): Promise<StoredNotification | null> {
    const row = await this.table(NOTIFICATIONS)
      .select('handle', 'enabled', 'subject', 'body', 'version').where('handle', name).first();
    return row ? storedFrom(row) : null;
  }

  /** The version stays: it is the template's, and somebody may be writing one. */
  async setEnabled(name: string, enabled: boolean): Promise<void> {
    const change = () => this.table(NOTIFICATIONS).where('handle', name).update({ enabled, updated_at: now() });
    if ((await change()) > 0) return;
    if (!(await this.insert(NOTIFICATIONS, { handle: name, enabled, version: 0 }))) await change();
  }

  async saveSource(name: string, source: TemplateSource | null, expected: number): Promise<boolean> {
    const words = { subject: source?.subject ?? null, body: source?.body ?? null, version: expected + 1 };
    const changed = await this.table(NOTIFICATIONS)
      .where('handle', name).where('version', expected).update({ ...words, updated_at: now() });
    if (changed > 0) return true;
    // Never written before. A row that is there all the same is somebody else's save.
    return expected === 0 && this.insert(NOTIFICATIONS, { handle: name, enabled: true, ...words });
  }

  async recipients(): Promise<readonly string[]> {
    return (await this.table(RECIPIENTS).select('user_id').orderBy('created_at').orderBy('id').get()).map((row) => String(row.user_id));
  }

  async addRecipient(userId: string): Promise<void> {
    await this.insert(RECIPIENTS, { handle: userId, user_id: userId, version: 1 });
  }

  async removeRecipient(userId: string): Promise<boolean> {
    return (await this.table(RECIPIENTS).where('user_id', userId).delete()) > 0;
  }

  async readConfirmation(): Promise<StoreEmailRecord | null> {
    const row = await this.table(CONFIRMATIONS).where('handle', CONTACT).first();
    return row
      ? {
          email: String(row.email),
          tokenHash: String(row.token_hash),
          expiresAt: new Date(row.expires_at as string),
          confirmedAt: row.confirmed_at ? new Date(row.confirmed_at as string) : null,
        }
      : null;
  }

  async putConfirmation(record: Omit<StoreEmailRecord, 'confirmedAt'>): Promise<void> {
    const row = { email: record.email, token_hash: record.tokenHash, expires_at: record.expiresAt, confirmed_at: null };
    const change = () => this.table(CONFIRMATIONS).where('handle', CONTACT).update({ ...row, updated_at: now() });
    if ((await change()) > 0) return;
    if (!(await this.insert(CONFIRMATIONS, { handle: CONTACT, version: 1, ...row }))) await change();
  }

  /** Judged by the row itself, so of two at once only one is told yes. */
  async confirm(tokenHash: string, email: string, at: Date): Promise<boolean> {
    return (await this.table(CONFIRMATIONS)
      .where('handle', CONTACT).where('token_hash', tokenHash).where('email', email)
      .where('expires_at', '>', at).whereNull('confirmed_at')
      .update({ confirmed_at: at, updated_at: at })) > 0;
  }

  async forgetConfirmation(): Promise<void> {
    await this.table(CONFIRMATIONS).where('handle', CONTACT).delete();
  }

  /** False when the store has that row already. */
  private async insert(table: string, values: Row): Promise<boolean> {
    try {
      await this.table(table).insert([{ id: randomUUID(), created_at: now(), updated_at: now(), ...values }]);
      return true;
    } catch (error) {
      if (isDuplicateKey(error)) return false;
      throw error;
    }
  }
}

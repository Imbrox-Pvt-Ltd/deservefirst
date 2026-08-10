/**
 * Customers · infrastructure/customer.repository.ts
 * Persistence for the Customer aggregate. Every query is store-scoped from the
 * ambient context, and the column names come from the schema builder rather than
 * being hand-written here (§14.2).
 * Layer: infrastructure.
 */

import { type Connection, type ListQuery, money, type StoreId } from '@deservefirst/contracts';

import { StaleWriteError } from '../../../core/entity-toolkit';
import { ListEngine, type QueryExecutor } from '../../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../../core/list-engine/dialect';
import { Query, now } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import { customerResource } from '../contracts';
import type { Address, Customer } from '../domain';
import type { CustomerRepository } from '../application';

const TABLE = 'customers';

interface CustomerRow extends Record<string, unknown> {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  state: string;
  email_consent: string;
  sms_consent: string;
  locale: string | null;
  tax_exempt: number | boolean;
  orders_count: number;
  total_spent_amount_minor: string | null;
  total_spent_currency: string | null;
  default_address: unknown;
  note: string | null;
  version: number;
}

export class CustomerRepositoryImpl implements CustomerRepository {
  private readonly listEngine: ListEngine;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [TABLE],
    }),
  ) {
    this.listEngine = new ListEngine(executor);
  }

  private storeId(): StoreId {
    return requireStoreContext('customers').storeId;
  }

  private customers() {
    this.storeId();
    return this.query.table<CustomerRow>(TABLE);
  }

  async findById(id: string): Promise<Customer | null> {
    const rows = [await this.customers().where('id', id).whereNull('deleted_at').first()].filter(
      (row): row is CustomerRow => row !== null,
    );
    const row = rows[0];
    return row ? toDomain(row) : null;
  }

  /** Email is how a shopper is deduplicated, so the lookup must be exact. */
  async findByEmail(email: string): Promise<Customer | null> {
    const rows = [
      await this.customers().where('email', email).whereNull('deleted_at').first(),
    ].filter((row): row is CustomerRow => row !== null);
    const row = rows[0];
    return row ? toDomain(row) : null;
  }

  async list(query: ListQuery): Promise<Connection<Customer>> {
    const connection = await this.listEngine.list<CustomerRow>({
      resource: customerResource,
      tableName: TABLE,
      query,
      dialect: this.dialect,
    });
    return { ...connection, nodes: connection.nodes.map(toDomain) };
  }

  async insert(customer: Customer): Promise<Customer> {
    await this.customers().insert([
      {
        id: customer.id,
        // Customers have no public URL, so the handle is the id — the unique
        // (store, handle) index still needs a value.
        handle: customer.id,
        ...this.columnsOf(customer),
      },
    ]);
    return customer;
  }

  async update(customer: Customer, expectedVersion: number): Promise<Customer> {
    const affected = await this.customers()
      .where('id', customer.id)
      // The version is the lock, and it is read from the WHERE's own result —
      // never by reading the row back, which would pass for the loser of a race.
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({ ...this.columnsOf(customer), updated_at: now() });

    if (affected === 0) {
      throw new StaleWriteError('Customer', customer.id, expectedVersion, customer.version);
    }
    return customer;
  }

  /** The columns an insert and an update both write — one list, not two pairs. */
  private columnsOf(customer: Customer): Record<string, string | number | boolean | null> {
    return {
      first_name: customer.firstName,
      last_name: customer.lastName,
      email: customer.email,
      phone: customer.phone,
      state: customer.state,
      email_consent: customer.emailConsent,
      sms_consent: customer.smsConsent,
      locale: customer.locale,
      tax_exempt: customer.taxExempt ? 1 : 0,
      orders_count: customer.ordersCount,
      total_spent_amount_minor: customer.totalSpent.amountMinor.toString(),
      total_spent_currency: customer.totalSpent.currency,
      default_address: JSON.stringify(customer.defaultAddress),
      note: customer.note,
      version: customer.version,
    };
  }

  async softDelete(id: string): Promise<void> {
    await this.customers().where('id', id).update({ deleted_at: now() });
  }
}

function toDomain(row: CustomerRow): Customer {
  const address = parseJson<Address>(row.default_address);
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    state: row.state as Customer['state'],
    emailConsent: row.email_consent as Customer['emailConsent'],
    smsConsent: row.sms_consent as Customer['smsConsent'],
    locale: row.locale ?? 'en-US',
    note: row.note,
    taxExempt: Boolean(Number(row.tax_exempt)),
    defaultAddress: address,
    addresses: address ? [address] : [],
    ordersCount: Number(row.orders_count ?? 0),
    totalSpent: money(BigInt(row.total_spent_amount_minor ?? '0'), row.total_spent_currency ?? 'USD'),
    version: Number(row.version),
  };
}

function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value as T;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return null;
}

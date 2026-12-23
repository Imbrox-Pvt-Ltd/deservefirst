/**
 * Storefront · infrastructure/storefront-submissions.ts
 * What happens to an enquiry once the storefront has admitted one.
 *
 * An adapter, and the direction of the dependency is the point: the storefront
 * declares a port and this fulfils it using whatever the platform has. The
 * storefront never learns that a quote request is a `Request` in the orders
 * module, so the day that changes, this file changes and nothing else does.
 *
 * A quote request goes through the module's own service rather than its
 * repository — `create`, `addLine`, `submit`. Writing the rows directly would
 * skip the reference sequence, the timeline entry and the
 * `orders.request.submitted` event, and a merchant would find a request in
 * their queue that no notification ever mentioned.
 *
 * And it is **submitted**, not left as a draft. A draft sits invisible: the
 * customer believes they asked for a quote and the merchant never sees one.
 * Layer: infrastructure.
 */

import { createHash } from 'node:crypto';

import { money } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { Query } from '../../core/query';
import { requireStoreContext } from '../../core/tenant-context';
import type { StorefrontSubmissions } from '../api/storefront-ports';
import { isDuplicate, type StoredContactMessage } from '../application/contact-notice';

/**
 * The slice of the orders module this needs.
 *
 * Declared structurally rather than imported as a class, so the storefront's
 * adapter does not depend on the orders module's construction — the
 * composition root already owns one and hands it over.
 */
export interface QuoteRequests {
  create(input: {
    contactEmail?: string | null;
    contactName?: string | null;
    currency: string;
    note?: string | null;
  }): Promise<{ id: string; reference: string; version: number }>;

  addLine(
    id: string,
    input: {
      productId: string;
      title: string;
      quantity: number;
      listPrice: { amountMinor: bigint; currency: string };
      note?: string | null;
    },
    expectedVersion: number,
  ): Promise<{ id: string; version: number }>;

  submit(id: string, expectedVersion: number): Promise<{ reference: string }>;

  /** Attaches who is asking, before the request leaves the shopper's hands. */
  setContact(
    id: string,
    input: {
      contactEmail: string;
      contactName: string | null;
      note: string | null;
      customerId?: string | null;
    },
    expectedVersion: number,
  ): Promise<{ id: string; version: number }>;
}

/**
 * The contact list, as this needs it.
 *
 * `identify` rather than `create`: a shopper enquiring for the second time is
 * not a duplicate to be refused, they are somebody the merchant has heard from
 * before — which is the whole value of keeping the list.
 */
export interface EnquiringCustomers {
  identify(input: { email: string; name?: string | null }): Promise<{ id: string }>;
}

/** Looking up the product a quote is about. */
export interface ProductLookup {
  byId(productId: string): Promise<{ id: string; title: string; priceAmountMinor: string | null } | null>;
}

export class SqlStorefrontSubmissions implements StorefrontSubmissions {
  constructor(
    private readonly requests: QuoteRequests,
    private readonly products: ProductLookup,
    private readonly customers: EnquiringCustomers,
    private readonly executor: QueryExecutor,
    private readonly newId: () => string,
    private readonly currency: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The Query Adapter. `contact_messages` is declared store-scoped, so the
     * tenant predicate is injected into the INSERT's VALUES rather than being
     * one more column this method has to remember (B28-003).
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['contact_messages'],
    }),
    /** Emails the store about a stored message. It never throws. */
    private readonly contactNotice?: (message: StoredContactMessage) => Promise<void>,
  ) {}

  /**
   * Sends a draft the shopper assembled themselves.
   *
   * Two steps and they cannot be merged: the contact details have to be on the
   * row BEFORE it is submitted, because submitting is what notifies the
   * merchant and a notification about a request with no way to reply is worse
   * than none.
   *
   * The version comes from the caller, which read it with the draft. If
   * somebody added a line between that read and this write, the update is
   * refused rather than silently overwriting — a request submitted without the
   * last thing a shopper added is exactly the kind of error nobody discovers
   * until the goods arrive.
   */
  async submitRequest(input: {
    readonly requestId: string;
    readonly version: number;
    readonly contactEmail: string;
    readonly contactName: string | null;
    readonly message: string | null;
  }): Promise<{ readonly reference: string }> {
    /**
     * The person is recorded before the request is, and a failure here does not
     * stop the enquiry.
     *
     * A merchant losing a contact-list entry is a smaller harm than a shopper
     * losing the request they just spent time assembling — so this is allowed
     * to fail quietly and leave `customerId` null, which is exactly what the
     * column already meant.
     */
    const customer = await this.customers
      .identify({ email: input.contactEmail, name: input.contactName })
      .catch(() => null);

    const withContact = await this.requests.setContact(
      input.requestId,
      {
        contactEmail: input.contactEmail,
        contactName: input.contactName,
        // The customer's own message — the public note, never the internal one.
        note: input.message,
        customerId: customer?.id ?? null,
      },
      input.version,
    );

    return this.requests.submit(withContact.id, withContact.version);
  }

  async requestQuote(input: {
    readonly contactEmail: string;
    readonly contactName: string | null;
    readonly message: string | null;
    readonly productId: string | null;
    readonly quantity: number;
  }): Promise<{ readonly reference: string }> {
    const request = await this.requests.create({
      contactEmail: input.contactEmail,
      contactName: input.contactName,
      currency: this.currency,
      // The customer's own message, which is the public `note` — never the
      // internal one staff write.
      note: input.message,
    });

    let version = request.version;

    if (input.productId) {
      /**
       * The price comes from the catalogue, never from the form.
       *
       * The quantity is the customer's to choose; the price is not. A list
       * price posted from a browser would let anyone name their own, and a
       * merchant reading the quote would have no way to tell.
       */
      const product = await this.products.byId(input.productId);
      if (product) {
        const line = await this.requests.addLine(
          request.id,
          {
            productId: product.id,
            title: product.title,
            quantity: input.quantity,
            listPrice: money(BigInt(product.priceAmountMinor ?? '0'), this.currency),
          },
          version,
        );
        version = line.version;
      }
      /**
       * A product that no longer exists does not lose the enquiry.
       *
       * Somebody wants to buy something and got as far as asking. A request
       * with a note and no line is one a merchant can answer; a discarded one
       * is a customer who thinks they asked.
       */
    }

    /**
     * Submitted, so it lands in the merchant's queue.
     *
     * A draft would sit where nobody looks — the customer believing they asked
     * for a quote and the merchant never seeing one.
     */
    const submitted = await this.requests.submit(request.id, version);
    return { reference: submitted.reference };
  }

  async contact(input: {
    readonly email: string;
    readonly name: string | null;
    readonly body: string;
    readonly sourcePath?: string | null;
    readonly signUp?: boolean;
  }): Promise<void> {
    /**
     * The store is no longer named here.
     *
     * `contact_messages` is store-scoped, so the adapter takes the tenant from
     * the ambient context and writes it into the VALUES itself — and refuses a
     * row that names a different one. `requireStoreContext` stays because a
     * contact form submitted with no store in context is a bug worth a loud
     * failure rather than an insert the adapter would refuse later.
     *
     * The comment this replaces is worth keeping in mind rather than in code:
     * the hand-built version reused `p(6)` for both timestamps and produced
     * seven placeholders for six values, which a `?` dialect reported as a
     * syntax error near the end of the statement. Counting placeholders is
     * exactly the clerical work the adapter exists to take away.
     */
    requireStoreContext('storefront.contact');

    const now = new Date();
    const email = plain(input.email);
    const sourcePath = input.sourcePath ? shortened(plain(input.sourcePath)) : null;
    if (input.signUp) return this.subscribe(email.toLowerCase(), plain(input.body), sourcePath, now);

    const name = input.name === null ? null : shortened(plain(input.name));
    const body = plain(input.body);

    /**
     * The same words from the same person within ten minutes are one message.
     *
     * The fingerprint is the row's handle, which is unique in a store, so of
     * two requests arriving together the database refuses the second. The hour
     * is cut into ten-minute parts; the one before is asked for as well.
     */
    const print = createHash('sha256').update(JSON.stringify([email, name, body])).digest('hex').slice(0, 40);
    const part = Math.floor(now.getTime() / SAME_MESSAGE_MS);
    const earlier = await this.query
      .table('contact_messages')
      .select('id')
      .whereIn('handle', [`${print}-${part}`, `${print}-${part - 1}`])
      .where('created_at', '>=', new Date(now.getTime() - SAME_MESSAGE_MS))
      .first();
    if (earlier) return;

    const id = this.newId();
    try {
      await this.query.table('contact_messages').insert([
        {
          id,
          handle: `${print}-${part}`,
          email,
          name,
          body,
          source_path: sourcePath,
          status: 'new',
          version: 1,
          created_at: now,
          updated_at: now,
        },
      ]);
    } catch (error) {
      if (isDuplicate(error)) return;
      throw error;
    }

    // Never the visitor's concern: their message is stored and is in the admin.
    await this.contactNotice?.({ id, email, name, body, sourcePath, at: now });
  }

  /**
   * One address is one subscriber, however often it signs up. Asked first for
   * the ones stored before subscribers had a handle of their own; the handle
   * settles two sign-ups that arrive together.
   */
  private async subscribe(email: string, body: string, sourcePath: string | null, now: Date): Promise<void> {
    const known = await this.query
      .table('contact_messages')
      .select('id')
      .where('email', email)
      .where('status', 'subscribed')
      .first();
    if (known) return;
    try {
      await this.query.table('contact_messages').insert([
        {
          id: this.newId(),
          handle: `subscriber-${createHash('sha256').update(email).digest('hex').slice(0, 40)}`,
          email,
          name: null,
          body,
          source_path: sourcePath,
          status: 'subscribed',
          version: 1,
          created_at: now,
          updated_at: now,
        },
      ]);
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
}

const SAME_MESSAGE_MS = 10 * 60 * 1000;

/** PostgreSQL stores no NUL, and a message must not be lost for one. */
const plain = (value: string): string => value.replace(/\u0000/g, '');

/** What a VARCHAR(255) column takes, never cutting a character in half. */
const shortened = (value: string): string => [...value].slice(0, 255).join('');

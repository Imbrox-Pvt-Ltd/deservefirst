/**
 * Storefront · application/store-email-service.ts
 * Whether the holder of a store's email address agreed to be written to there.
 *
 * The address is whatever somebody typed. Until its holder follows a link sent
 * to it, it gets the platform's own words and never the store's. The secret,
 * its hash and its lifetime are those of the account's confirmation links; the
 * record is the store's, because no account need belong to such an address.
 *
 * A link counts for the store and the address it was made for. The answer
 * always compares with the address the store has now, so an address changed in
 * any way at all is unconfirmed.
 * Layer: application.
 */

import { mailbox, storeEmailTemplate, type MailLanguage, type SendMailInput } from '../../core/mail';
import { NotificationRefused } from '../domain/notifications';

export interface StoreEmailRecord {
  readonly email: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly confirmedAt: Date | null;
}

export interface StoreEmailPorts {
  read(): Promise<StoreEmailRecord | null>;
  /** One at a time: a newer link ends the one before it. */
  put(record: Omit<StoreEmailRecord, 'confirmedAt'>): Promise<void>;
  /** Spends the link, once. False when somebody was faster or it is over. */
  confirm(tokenHash: string, email: string, at: Date): Promise<boolean>;
  store(): Promise<{ readonly name: string; readonly contactEmail: string | null; readonly locale: string } | null>;
  language(locale: string): MailLanguage;
  brandName(): string;
  secret(): { readonly token: string; readonly hash: string; readonly expiresAt: Date; readonly hours: number };
  hash(token: string): string;
  /** Where the link leads, with the secret in it. */
  link(token: string): string;
  /** Counts one letter for this store and one for this address: 0 when it may go, else the seconds to wait. */
  wait(email: string): Promise<number>;
  /** Throws when this server sends no email. */
  assertMail(): void;
  send(mail: SendMailInput): Promise<unknown>;
  now(): Date;
}

export const storeAddress = (email: string | null | undefined): string | null => mailbox(email ?? '')?.toLowerCase() ?? null;

const link = (why: 'invalid' | 'expired' | 'used') => new NotificationRefused(`auth.link.${why}`, undefined, {}, 400);

export class StoreEmailService {
  constructor(private readonly ports: StoreEmailPorts) {}

  /** The store's address when its holder confirmed it, else null. */
  async confirmed(contactEmail: string | null): Promise<string | null> {
    const email = storeAddress(contactEmail);
    const record = email ? await this.ports.read() : null;
    return record?.confirmedAt && record.email === email ? email : null;
  }

  /** Writes to the address the store has saved, and to no other. */
  async ask(): Promise<{ email: string }> {
    const store = await this.ports.store();
    const email = storeAddress(store?.contactEmail);
    if (!store || !email) throw new NotificationRefused('notifications.error.noEmail');
    if (await this.confirmed(email)) throw new NotificationRefused('notifications.error.confirmed');
    this.ports.assertMail();
    const seconds = await this.ports.wait(email);
    if (seconds > 0) throw new NotificationRefused('mail.error.tooMany', undefined, { minutes: Math.ceil(seconds / 60) });

    const { token, hash, expiresAt, hours } = this.ports.secret();
    await this.ports.put({ email, tokenHash: hash, expiresAt });
    await this.ports.send({
      to: email,
      ...storeEmailTemplate({
        language: this.ports.language(store.locale), brand: this.ports.brandName(), storeName: store.name,
        url: this.ports.link(token), expiresInHours: hours,
      }),
      expiresAt,
      metadata: { kind: 'store-email' },
    });
    return { email };
  }

  /** What the page behind the link says before anybody presses anything. Spends nothing. */
  async look(token: string): Promise<{ storeName: string; email: string }> {
    const { store, record } = await this.open(token);
    return { storeName: store.name, email: record.email };
  }

  async confirm(token: string): Promise<{ storeName: string; email: string }> {
    const { store, record } = await this.open(token);
    if (!(await this.ports.confirm(record.tokenHash, record.email, this.ports.now()))) throw link('used');
    return { storeName: store.name, email: record.email };
  }

  private async open(token: string) {
    const [store, record] = await Promise.all([this.ports.store(), this.ports.read()]);
    // Another store's link, an older one and one for an address since changed all read the same.
    if (!store || !record || record.tokenHash !== this.ports.hash(token) || storeAddress(store.contactEmail) !== record.email) {
      throw link('invalid');
    }
    if (record.confirmedAt) throw link('used');
    if (record.expiresAt.getTime() <= this.ports.now().getTime()) throw link('expired');
    return { store, record };
  }
}

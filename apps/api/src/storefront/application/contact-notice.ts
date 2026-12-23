/**
 * Storefront · application/contact-notice.ts
 * Telling the store that a visitor wrote to it.
 *
 * The message is stored before this runs, and nothing here can lose it: with
 * email off, or no address to send to, it is still in the admin.
 *
 * ONE FLOOD IS NOT A HUNDRED EMAILS. The first few messages in any sixty
 * minutes are emailed one by one. Past that a single notice says so, at most
 * one in each clock hour, and single emails begin again once it is quiet.
 *
 * The email carries the message's own id, so deleting the message takes back an
 * email still waiting. Nothing a visitor typed is ever logged here.
 * Layer: application.
 */

import { createHash } from 'node:crypto';

import {
  contactFloodTemplate,
  contactMessageTemplate,
  mailbox,
  MailDisabledError,
  mailLanguage,
  type SendMailInput,
} from '../../core/mail';

export const CONTACT_EMAILS_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

export interface StoredContactMessage {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly body: string;
  readonly sourcePath: string | null;
  readonly at: Date;
}

export interface ContactNoticeStore {
  readonly name: string;
  readonly handle: string;
  readonly contactEmail: string | null;
  readonly ownerEmail: string | null;
  readonly locale: string;
  readonly timeZone: string;
}

export interface ContactNoticePorts {
  /** Messages this store has stored since then, the new one included. */
  storedSince(at: Date): Promise<number>;
  store(): Promise<ContactNoticeStore | null>;
  send(mail: SendMailInput): Promise<unknown>;
  brandName(): string;
  /** The admin's own address, without a closing slash. */
  adminUrl(): string;
  warn(line: string): void;
}

/** Never throws. */
export async function sendContactNotice(
  storeId: string,
  message: StoredContactMessage,
  ports: ContactNoticePorts,
): Promise<void> {
  try {
    const stored = await ports.storedSince(new Date(message.at.getTime() - HOUR_MS));
    const store = await ports.store();
    const to = mailbox(store?.contactEmail ?? '') ?? mailbox(store?.ownerEmail ?? '');
    if (!store || !to) {
      ports.warn(`contact message ${message.id} was stored, but the store has no address to email it to`);
      return;
    }

    const shared = {
      language: mailLanguage(store.locale),
      brand: ports.brandName(),
      storeName: store.name,
      receivedAt: storeTime(message.at, store),
    };
    const list = `${ports.adminUrl()}/store/${encodeURIComponent(store.handle)}/messages`;

    if (stored > CONTACT_EMAILS_PER_HOUR) {
      const id = floodId(storeId, message.at);
      const notice = contactFloodTemplate({ ...shared, url: list, limit: CONTACT_EMAILS_PER_HOUR });
      await ports.send({ id, to, ...notice, metadata: { kind: 'contact-flood', storeId } }).catch((error: unknown) => {
        // Said already this hour, which is the point of the shared id.
        if (!isDuplicate(error)) throw error;
      });
      return;
    }

    // An address the mail headers cannot hold is still shown in the email.
    const replyTo = mailbox(message.email);
    await ports.send({
      id: message.id,
      to,
      ...contactMessageTemplate({
        ...shared,
        url: `${list}/${encodeURIComponent(message.id)}`,
        from: { name: message.name, email: message.email },
        canReply: replyTo !== null,
        page: message.sourcePath,
        body: message.body,
      }),
      ...(replyTo ? { replyTo } : {}),
      metadata: { kind: 'contact-message', storeId },
    });
  } catch (error) {
    // Turned off is a choice somebody made, and the start-up log says so.
    if (error instanceof MailDisabledError) return;
    // The name only: a database error can quote the row it was writing.
    const name = error instanceof Error ? ((error as { code?: string }).code ?? error.name) : 'unknown';
    ports.warn(`contact message ${message.id} was stored, but no email could be queued (${name})`);
  }
}

/** MySQL's and PostgreSQL's answer to a second row with the same key. */
export const isDuplicate = (error: unknown): boolean =>
  ['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code));

/** One per store and clock hour, whichever process gets there first. */
const floodId = (storeId: string, at: Date): string =>
  `contact-flood-${createHash('sha256').update(`${storeId} ${Math.floor(at.getTime() / HOUR_MS)}`).digest('hex').slice(0, 40)}`;

function storeTime(at: Date, store: ContactNoticeStore): string {
  const write = (locale: string, timeZone: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone }).format(at);
  try {
    return write(store.locale, store.timeZone);
  } catch {
    return `${write('en', 'UTC')} UTC`;
  }
}

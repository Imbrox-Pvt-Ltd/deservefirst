/**
 * Storefront · application/contact-notice.ts
 * Telling the store that a visitor wrote to it.
 *
 * The message is stored before this runs, and nothing here can lose it: with
 * email off, or no address to send to, it is still in the admin.
 *
 * ONE FLOOD IS NOT A HUNDRED EMAILS. A few messages are emailed one by one, and
 * a few more as the hour goes by. Past that a single notice says so, at most one
 * an hour. What is counted is what was sent, for the store and for each address,
 * so deleting messages or opening more stores buys nobody another letter.
 *
 * WHO SEES THE MESSAGE. The store's address is whatever somebody typed. Until
 * its holder confirms it, it is told that a message waits and nothing of what
 * the visitor wrote, or a form would carry anybody's words to a stranger.
 *
 * The email carries the message's own id, so deleting the message takes back an
 * email still waiting; the copies to colleagues have ids made from it. Nothing
 * a visitor typed is ever logged here.
 * Layer: application.
 */

import { createHash } from 'node:crypto';

import {
  contactFloodTemplate,
  contactMessageTemplate,
  contactWaitingTemplate,
  mailbox,
  MailDisabledError,
  mailLanguage,
  type MailLanguage,
  type MailTemplate,
  type SendMailInput,
} from '../../core/mail';
import { MAX_RECIPIENTS, type NotificationName, type NotificationValues } from '../domain/notifications';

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

/** What the store has decided about these emails. */
export interface NoticeSettings {
  readonly enabled: boolean;
  /** Colleagues told besides the store's own address. */
  recipients(): Promise<readonly string[]>;
  /** Addresses whose holder confirmed them, in small letters. Only these get the message, and the store's words. */
  confirmed(): Promise<ReadonlySet<string>>;
  /** The email in the store's words, or null for the platform's. */
  words(name: NotificationName, values: NotificationValues, language: MailLanguage): Promise<MailTemplate | null>;
}

export interface ContactNoticePorts {
  settings(): Promise<NoticeSettings>;
  /** Each counts what it lets through: a message for this store, or a letter to an address. */
  readonly room: {
    message(): Promise<boolean>;
    letter(address: string): Promise<boolean>;
    summary(address: string): Promise<boolean>;
  };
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
    const settings = await ports.settings();
    if (!settings.enabled) return;
    const store = await ports.store();
    const first = mailbox(store?.contactEmail ?? '') ?? mailbox(store?.ownerEmail ?? '');
    // Colleagues who cannot be looked up are no reason for the store to hear nothing.
    const colleagues = store ? await settings.recipients().catch((error: unknown) => {
      ports.warn(`the colleagues to email about message ${message.id} could not be read (${nameOf(error)})`);
      return [];
    }) : [];
    const everybody = [first, ...colleagues.map(mailbox)].flatMap((address) => (address ? [address.toLowerCase()] : []));
    const to = [...new Set(everybody)];
    if (!store || to.length === 0) {
      ports.warn(`contact message ${message.id} was stored, but the store has no address to email it to`);
      return;
    }

    const language = mailLanguage(store.locale);
    const receivedAt = storeTime(message.at, store);
    const shared = { language, brand: ports.brandName(), storeName: store.name, receivedAt };
    const urls = contactUrls(ports.adminUrl(), store.handle);

    // The place in `to` makes the letter's id, whoever else is left out.
    const letters = to.map((address, at) => ({ address, at }));
    const room = (await ports.room.message())
      ? await Promise.all(letters.map(({ address }) => ports.room.letter(address)))
      : letters.map(() => false);
    const confirmed = await settings.confirmed().catch((error: unknown) => {
      ports.warn(`which addresses are confirmed could not be read (${nameOf(error)}); nobody was sent the message itself`);
      return new Set<string>();
    });
    const single = letters.filter((_letter, at) => room[at]);
    const late = letters.filter((_letter, at) => !room[at]);
    const isConfirmed = ({ address }: Letter) => confirmed.has(address);

    // Both are tried: what one address refuses is not a reason to forget the rest.
    const done = await Promise.allSettled([
      (async () => {
        if (single.length === 0) return;
        const url = urls.message(message.id);
        const waiting = contactWaitingTemplate({ ...shared, url });
        // An address the mail headers cannot hold is still shown in the email.
        const replyTo = mailbox(message.email);
        const whole = !single.some(isConfirmed) ? null : (await settings.words('contact_message', {
          'shop.name': store.name,
          'message.received_at': receivedAt,
          'message.body': message.body,
          'message.page': message.sourcePath,
          'message.url': url,
          'message.can_reply': replyTo !== null,
          'sender.name': message.name,
          'sender.email': message.email,
        }, language)) ?? contactMessageTemplate({
          ...shared,
          url,
          from: { name: message.name, email: message.email },
          canReply: replyTo !== null,
          page: message.sourcePath,
          body: message.body,
        });
        await sendEach(single, message.id, (mail, letter) =>
          ports.send({
            ...mail,
            ...(whole && isConfirmed(letter) ? { ...whole, ...(replyTo ? { replyTo } : {}) } : waiting),
            metadata: { kind: 'contact-message', storeId },
          }));
      })(),
      (async () => {
        const may = await Promise.all(late.map(({ address }) => ports.room.summary(address)));
        const told = late.filter((_letter, at) => may[at]);
        if (told.length === 0) return;
        const standard = contactFloodTemplate({ ...shared, url: urls.list, limit: CONTACT_EMAILS_PER_HOUR });
        const own = !told.some(isConfirmed) ? null : await settings.words('contact_messages_summary', {
          'shop.name': store.name,
          'messages.limit': String(CONTACT_EMAILS_PER_HOUR),
          'messages.received_at': receivedAt,
          'messages.url': urls.list,
        }, language);
        await sendEach(told, floodId(storeId, message.at), (mail, letter) =>
          ports.send({ ...mail, ...(own && isConfirmed(letter) ? own : standard), metadata: { kind: 'contact-flood', storeId } }).catch((error: unknown) => {
            // Said already this hour, which is the point of the shared id.
            if (!isDuplicate(error)) throw error;
          }));
      })(),
    ]);
    for (const one of done) if (one.status === 'rejected') throw one.reason;
  } catch (error) {
    // Turned off is a choice somebody made, and the start-up log says so.
    if (error instanceof MailDisabledError) return;
    // The name only: a database error can quote the row it was writing.
    const name = error instanceof Error ? ((error as { code?: string }).code ?? error.name) : 'unknown';
    ports.warn(`contact message ${message.id} was stored, but no email could be queued (${name})`);
  }
}

interface Letter {
  readonly address: string;
  /** Its place among everybody who could be told. */
  readonly at: number;
}

/** Everybody gets theirs, whatever became of somebody else's. The first failure is told after that. */
async function sendEach(
  letters: readonly Letter[],
  id: string,
  send: (mail: { readonly id: string; readonly to: string }, letter: Letter) => Promise<unknown>,
): Promise<void> {
  const sent = await Promise.allSettled(letters.map((letter) => send({ id: copyId(id, letter.at), to: letter.address }, letter)));
  for (const one of sent) if (one.status === 'rejected') throw one.reason;
}

/** One letter each, so nobody sees who else was told. The first has the id itself. */
const copyId = (id: string, at: number): string =>
  at === 0 ? id : `contact-copy-${createHash('sha256').update(`${id} ${at}`).digest('hex').slice(0, 40)}`;

/** Takes back every email about a message that is still waiting. */
export async function forgetContactNotice(messageId: string, forget: (id: string) => Promise<void>): Promise<void> {
  for (let at = 0; at <= MAX_RECIPIENTS; at += 1) await forget(copyId(messageId, at));
}

export const contactUrls = (adminUrl: string, handle: string) => {
  const list = `${adminUrl}/store/${encodeURIComponent(handle)}/messages`;
  return { list, message: (id: string) => `${list}/${encodeURIComponent(id)}` };
};

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

/** MySQL's and PostgreSQL's answer to a second row with the same key. */
export const isDuplicate = (error: unknown): boolean =>
  ['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code));

/** One per store and clock hour, whichever process gets there first. */
const floodId = (storeId: string, at: Date): string =>
  `contact-flood-${createHash('sha256').update(`${storeId} ${Math.floor(at.getTime() / HOUR_MS)}`).digest('hex').slice(0, 40)}`;

/** Written for the store's own clock. */
export function storeTime(at: Date, store: Pick<ContactNoticeStore, 'locale' | 'timeZone'>): string {
  const write = (locale: string, timeZone: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone }).format(at);
  try {
    return write(store.locale, store.timeZone);
  } catch {
    return `${write('en', 'UTC')} UTC`;
  }
}

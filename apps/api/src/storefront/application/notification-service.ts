/**
 * Storefront · application/notification-service.ts
 * What a store has decided about its emails: whether they are sent, who gets
 * them besides the store itself, and what they say.
 *
 * WHAT IS CHANGED HERE IS WHAT IS SENT. `noticeSettings` is what the sending
 * side reads, and it renders with the same code as the preview. A template that
 * stopped rendering is not a reason to lose a message: the platform's own words
 * go out instead, and the log names the store and the template.
 *
 * A recipient is a person of this store who may read its messages, looked up
 * again at every sending. Somebody who left, or lost that right, gets nothing
 * more, whatever is stored here.
 * Layer: application.
 */

import { contactFloodTemplate, contactMessageTemplate, mailbox, type MailLanguage, type MailTemplate } from '../../core/mail';
import {
  isNotification, MAX_RECIPIENTS, NOTIFICATIONS, NotificationRefused, SWITCHED,
  type NotificationKind, type NotificationName, type NotificationValues, type TemplateSource,
} from '../domain/notifications';
import { CONTACT_EMAILS_PER_HOUR, contactUrls, storeTime, type ContactNoticeStore, type NoticeSettings } from './contact-notice';
import { renderNotification } from './notification-mail';

export interface StoredNotification {
  readonly name: string;
  readonly enabled: boolean;
  /** Null while the store has not worded it. */
  readonly source: TemplateSource | null;
  readonly version: number;
}

export interface NoticePerson {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
}

export interface NotificationPorts {
  all(): Promise<readonly StoredNotification[]>;
  find(name: string): Promise<StoredNotification | null>;
  setEnabled(name: string, enabled: boolean): Promise<void>;
  /** False when the stored version is not `expected` any more. */
  saveSource(name: string, source: TemplateSource | null, expected: number): Promise<boolean>;
  recipients(): Promise<readonly string[]>;
  addRecipient(userId: string): Promise<void>;
  /** False when nobody was removed. */
  removeRecipient(userId: string): Promise<boolean>;
  /**
   * Addresses whose holder confirmed them, in small letters: the accounts of the
   * people of this store, and the store's own once confirmed through its link.
   */
  confirmed(): Promise<ReadonlySet<string>>;
  /** The people of this store who may read its messages now. */
  readers(): Promise<readonly NoticePerson[]>;
  store(): Promise<ContactNoticeStore | null>;
  language(locale: string): MailLanguage;
  brandName(): string;
  adminUrl(): string;
  now(): Date;
  warn(line: string): void;
}

const named = (name: string): NotificationName => {
  if (isNotification(name)) return name;
  throw new NotificationRefused('notifications.error.unknown', undefined, {}, 404, 'not_found');
};

export class NotificationService {
  constructor(private readonly ports: NotificationPorts) {}

  /** A partner is told names, and no colleague's address. */
  async overview(mayManage: boolean, forPartner = false) {
    const [stored, told] = await Promise.all([this.ports.all(), this.told()]);
    const { main, recipients, readers, confirmed } = told;
    const mark = (person: NoticePerson) => ({
      ...person, email: forPartner ? null : person.email, confirmed: confirmed.has(person.email.toLowerCase()),
    });
    return {
      notifications: (Object.keys(NOTIFICATIONS) as NotificationName[]).map((name) => {
        const row = stored.find((entry) => entry.name === name);
        return {
          name,
          audience: 'staff' as const,
          enabled: name === SWITCHED ? (row?.enabled ?? true) : null,
          changed: Boolean(row?.source),
        };
      }),
      mainRecipient: main && {
        ...main,
        email: forPartner && main.from === 'owner' ? null : main.email,
        confirmed: confirmed.has(main.email.toLowerCase()),
      },
      recipients: recipients.map(mark),
      mayChoose: mayManage && !forPartner,
      candidates: mayManage && !forPartner ? readers.filter((reader) => !recipients.includes(reader)).map(mark) : [],
      maxRecipients: MAX_RECIPIENTS,
    };
  }

  async setEnabled(name: string, enabled: unknown): Promise<{ name: string; enabled: boolean }> {
    if (named(name) !== SWITCHED || typeof enabled !== 'boolean') throw new NotificationRefused('notifications.error.switch');
    await this.ports.setEnabled(name, enabled);
    return { name, enabled };
  }

  async template(name: string, forPartner = false) {
    const known = named(name);
    const store = await this.ownStore();
    const row = await this.ports.find(known);
    const language = this.ports.language(store.locale);
    const kind: NotificationKind = NOTIFICATIONS[known];
    const source = row?.source ?? kind.defaults[language];
    const { main, recipients, confirmed } = await this.told();
    const told = [...new Set([main, ...recipients].flatMap((one) => (one ? [one.email.toLowerCase()] : [])))];
    return {
      name: known,
      subject: source.subject,
      body: source.body,
      changed: Boolean(row?.source),
      // These get the platform's words whatever the store has written.
      unconfirmed: told.filter((email) => !confirmed.has(email) && (!forPartner || (main?.from === 'store' && email === main.email.toLowerCase()))),
      version: row?.version ?? 0,
      subjectValues: kind.subjectValues,
      values: kind.values,
      // Stored by an older version of the platform, it may no longer render.
      preview: row?.source ? await this.drawn(known, source, store).catch(() => null) : this.standard(known, language, store),
    };
  }

  async preview(name: string, given: { readonly subject?: unknown; readonly body?: unknown }) {
    const known = named(name);
    return this.drawn(known, sourceFrom(given), await this.ownStore());
  }

  /** Stored only when it renders. */
  async save(
    name: string,
    given: { readonly subject?: unknown; readonly body?: unknown; readonly version?: unknown },
    forPartner = false,
  ) {
    const known = named(name);
    const source = sourceFrom(given);
    await this.drawn(known, source, await this.ownStore());
    await this.write(known, source, given.version);
    return this.template(known, forPartner);
  }

  /** Back to the platform's words, also those it will have later. */
  async revert(name: string, version: unknown, forPartner = false) {
    const known = named(name);
    if ((await this.ports.find(known))?.source) await this.write(known, null, version);
    return this.template(known, forPartner);
  }

  async addRecipient(userId: unknown): Promise<NoticePerson> {
    const readers = await this.ports.readers();
    const person = readers.find((reader) => reader.userId === userId);
    // Somebody of another store reads the same as somebody who does not exist.
    if (!person) throw new NotificationRefused('notifications.error.person');
    const chosen = await this.ports.recipients();
    if (chosen.includes(person.userId)) return person;
    // One who has left still takes a place in the table, and none here.
    if (readers.filter((reader) => chosen.includes(reader.userId)).length >= MAX_RECIPIENTS) {
      throw new NotificationRefused('notifications.error.tooManyPeople', undefined, { max: MAX_RECIPIENTS });
    }
    await this.ports.addRecipient(person.userId);
    return person;
  }

  async removeRecipient(userId: string): Promise<{ removed: true }> {
    if (!(await this.ports.removeRecipient(userId))) {
      throw new NotificationRefused('notifications.error.personGone', undefined, {}, 404, 'not_found');
    }
    return { removed: true };
  }

  /** What the sending side asks for. */
  async noticeSettings(): Promise<NoticeSettings> {
    const stored = await this.ports.all();
    const enabled = stored.find(({ name }) => name === SWITCHED)?.enabled ?? true;
    if (!enabled) return { enabled, recipients: async () => [], confirmed: async () => new Set(), words: async () => null };
    return {
      enabled,
      recipients: async () => {
        const chosen = await this.ports.recipients();
        if (chosen.length === 0) return [];
        const readers = await this.ports.readers();
        return readers.filter(({ userId }) => chosen.includes(userId)).slice(0, MAX_RECIPIENTS).map(({ email }) => email);
      },
      confirmed: () => this.ports.confirmed(),
      words: (name, values, language) => this.ownWords(stored, name, values, language),
    };
  }

  /** Who gets these emails now, and which addresses are confirmed. */
  private async told() {
    const [chosen, readers, store, confirmed] = await Promise.all([
      this.ports.recipients(), this.ports.readers(), this.ports.store(), this.ports.confirmed(),
    ]);
    const own = mailbox(store?.contactEmail ?? '');
    const owner = mailbox(store?.ownerEmail ?? '');
    const main = own ? { email: own, from: 'store' as const } : owner ? { email: owner, from: 'owner' as const } : null;
    return { main, readers, confirmed, recipients: readers.filter(({ userId }) => chosen.includes(userId)) };
  }

  private async ownWords(
    stored: readonly StoredNotification[],
    name: NotificationName,
    values: NotificationValues,
    language: MailLanguage,
  ): Promise<MailTemplate | null> {
    const source = stored.find((entry) => entry.name === name)?.source;
    if (!source) return null;
    try {
      return (await renderNotification({ kind: NOTIFICATIONS[name], source, values, language, brand: this.ports.brandName() })).mail;
    } catch (error) {
      // The name and never the message: it can quote what a visitor wrote.
      this.ports.warn(`the store's own ${name} email did not render (${error instanceof Error ? error.name : 'unknown'}); the standard one was sent`);
      return null;
    }
  }

  private async write(name: NotificationName, source: TemplateSource | null, version: unknown): Promise<void> {
    const expected = Number(version);
    if (Number.isInteger(expected) && expected >= 0 && (await this.ports.saveSource(name, source, expected))) return;
    throw new NotificationRefused('notifications.error.changed', undefined, {}, 409, 'conflict');
  }

  private async drawn(name: NotificationName, source: TemplateSource, store: ContactNoticeStore) {
    const language = this.ports.language(store.locale);
    const { mail, removed } = await renderNotification({
      kind: NOTIFICATIONS[name], source, language, brand: this.ports.brandName(), values: this.sample(language, store),
    }).catch((error: unknown) => {
      if (error instanceof NotificationRefused) throw error;
      throw new NotificationRefused('notifications.error.render', 'body');
    });
    return { subject: mail.subject, html: mail.html, removed };
  }

  /** Not worded by the store: the platform's own email, as the sending side makes it. */
  private standard(name: NotificationName, language: MailLanguage, store: ContactNoticeStore) {
    const sample = this.sample(language, store);
    const text = (key: string) => String(sample[key]);
    const shared = { language, brand: this.ports.brandName(), storeName: store.name };
    const mail = name === 'contact_message'
      ? contactMessageTemplate({
          ...shared, url: text('message.url'), receivedAt: text('message.received_at'), canReply: true,
          from: { name: text('sender.name'), email: text('sender.email') }, page: text('message.page'), body: text('message.body'),
        })
      : contactFloodTemplate({
          ...shared, url: text('messages.url'), receivedAt: text('messages.received_at'), limit: CONTACT_EMAILS_PER_HOUR,
        });
    return { subject: mail.subject, html: mail.html, removed: [] as readonly string[] };
  }

  /** Made up, except for the store. Nothing a visitor wrote is ever in a preview. */
  private sample(language: MailLanguage, store: ContactNoticeStore): NotificationValues {
    const at = storeTime(this.ports.now(), store);
    const urls = contactUrls(this.ports.adminUrl(), store.handle);
    return {
      'shop.name': store.name,
      'message.received_at': at,
      'message.body': language === 'fr' ? 'Bonjour,\nLivrez-vous le samedi ?' : 'Hello,\nAre you open on Saturday?',
      'message.page': '/pages/contact',
      'message.url': urls.list,
      'message.can_reply': true,
      'sender.name': 'Alex Martin',
      'sender.email': 'alex@example.com',
      'messages.limit': String(CONTACT_EMAILS_PER_HOUR),
      'messages.received_at': at,
      'messages.url': urls.list,
    };
  }

  private async ownStore(): Promise<ContactNoticeStore> {
    const store = await this.ports.store();
    if (!store) throw new NotificationRefused('notifications.error.unknown', undefined, {}, 404, 'not_found');
    return store;
  }
}

function sourceFrom({ subject, body }: { readonly subject?: unknown; readonly body?: unknown }): TemplateSource {
  if (typeof subject !== 'string') throw new NotificationRefused('notifications.error.subject.empty', 'subject');
  if (typeof body !== 'string') throw new NotificationRefused('notifications.error.body.empty', 'body');
  return { subject: subject.trim(), body };
}

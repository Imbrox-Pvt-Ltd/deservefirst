/**
 * Core · mail/domain/mail.ts
 * What an email is, and what happened to it.
 *
 * Every message carries BOTH html and text. A text part is not a fallback
 * nobody reads — it is what a spam filter scores, what a watch renders, and
 * what someone using a screen reader in a plain-text client actually hears. A
 * message with only html arrives looking suspicious to the filter and empty to
 * the reader.
 *
 * Deliveries are recorded whichever transport sent them, because "did the
 * verification email go out?" is the first question asked when somebody cannot
 * get in, and it must be answerable without reading server logs.
 * Layer: domain.
 */

export type MailTransportMode = 'smtp' | 'memory' | 'disabled';

/** The mail settings cannot work. Thrown while starting, so the platform does not. */
export class MailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailConfigError';
  }
}

/** Email is off here, which is a state somebody chose and not a failure to retry. */
export class MailDisabledError extends Error {
  readonly status = 422;
  readonly reason = 'mail.error.disabled';
  constructor() {
    super('Email is turned off on this platform, so nothing was sent.');
    this.name = 'MailDisabledError';
  }
}

export interface SendMailInput {
  /**
   * The caller's own id for this message. It can be taken back with it, and a
   * second message with the same one is refused as a duplicate.
   */
  readonly id?: string;
  readonly to: string | readonly string[];
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly replyTo?: string;
  /** When the link inside stops working. Nothing is sent after that. */
  readonly expiresAt?: Date;
  /**
   * Why this was sent — `{ kind: 'email-verification', userId }`. Strings only,
   * so a record is safe to show in the developer mailbox and safe to log.
   */
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface MailDelivery {
  readonly id: string;
  readonly transport: MailTransportMode;
  /** `queued` means stored for delivery: a mail server answers after the request has. */
  readonly status: 'queued' | 'sent' | 'failed';
  readonly to: readonly string[];
  readonly subject: string;
  readonly providerMessageId: string | null;
  readonly createdAt: Date;
  readonly html: string;
  readonly text: string;
  readonly metadata: Readonly<Record<string, string>> | null;
  readonly error: string | null;
}

export class MailRuleError extends Error {
  readonly status = 422;
  constructor(detail: string) {
    super(detail);
    this.name = 'MailRuleError';
  }
}

/** Whitespace, and the commas people paste in from a spreadsheet. */
export function normalizeRecipients(to: string | readonly string[]): readonly string[] {
  const list = Array.isArray(to) ? to : String(to).split(',');
  return list.map((address) => address.trim().toLowerCase()).filter((address) => address !== '');
}

/**
 * Checked before anything is queued, not after.
 *
 * A message with no recipient or no subject is a bug in the caller, and finding
 * out at the transport means finding out in a log rather than in a test.
 */
export function assertSendable(input: SendMailInput): void {
  if (normalizeRecipients(input.to).length === 0) {
    throw new MailRuleError('An email needs at least one recipient.');
  }
  if (input.subject.trim() === '') {
    throw new MailRuleError('An email needs a subject.');
  }
  if (input.text.trim() === '') {
    // Deliberately as strict as the html check. See the file header.
    throw new MailRuleError('An email needs a text part as well as html.');
  }
}

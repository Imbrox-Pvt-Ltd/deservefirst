/**
 * Core · mail/infrastructure/sealed-mail.ts
 * Encrypts a message while it waits in the queue.
 *
 * `verification_tokens` keeps only the hash of a link's secret, so that reading
 * the database does not let anybody reset a password. A queue with the message
 * in plain text would undo that.
 * Layer: infrastructure.
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export interface MailContent {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly replyTo: string | null;
  readonly date: string;
}

const NONCE = 12;
const TAG = 16;

export class MailSealer {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = Buffer.from(hkdfSync('sha256', secret, '', 'deservefirst mail queue', 32));
  }

  /** Bound to the message id, so one row's content cannot be moved to another. */
  seal(id: string, content: MailContent): string {
    const nonce = randomBytes(NONCE);
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce).setAAD(Buffer.from(id));
    const sealed = Buffer.concat([cipher.update(JSON.stringify(content), 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), sealed]).toString('base64');
  }

  /** Throws when the secret has changed or the row was altered. */
  open(id: string, sealed: string): MailContent {
    const bytes = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, NONCE), {
      authTagLength: TAG,
    })
      .setAAD(Buffer.from(id))
      .setAuthTag(bytes.subarray(NONCE, NONCE + TAG));
    const opened = Buffer.concat([decipher.update(bytes.subarray(NONCE + TAG)), decipher.final()]);
    return JSON.parse(opened.toString('utf8')) as MailContent;
  }
}

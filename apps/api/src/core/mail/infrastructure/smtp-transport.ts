/**
 * Core · mail/infrastructure/smtp-transport.ts
 * Handing one message to a mail server.
 *
 * It uses nodemailer's connection rather than its `sendMail`, because the
 * question that decides a retry is WHERE it stopped: a connection lost before
 * the body went out is safe to repeat, and one lost after it is not.
 *
 * Certificates are always verified, and `NODE_TLS_REJECT_UNAUTHORIZED` does not
 * change that. A private authority is added with `NODE_EXTRA_CA_CERTS`.
 * Layer: infrastructure.
 */

import { connect, type Socket } from 'node:net';
import { Readable } from 'node:stream';

import MailComposer from 'nodemailer/lib/mail-composer';
import SMTPConnection from 'nodemailer/lib/smtp-connection';

import { redactReply } from '../domain/address';
import {
  MailSendError,
  type DeliveryHooks,
  type MailDeliverer,
  type OutgoingMail,
} from '../domain/delivery';
import type { SmtpSettings } from './smtp-settings';

type Phase = 'connect' | 'auth' | 'envelope' | 'body' | 'handed-over';

interface SmtpFailure extends Error {
  code?: string;
  originalCode?: string;
  responseCode?: number;
  response?: string;
}

const CERTIFICATE = /certificate|CERT_|altnames|SELF_SIGNED|UNABLE_TO_(VERIFY|GET_ISSUER)/i;
const TIMED_OUT = /timed? ?out/i;

/**
 * A mail server on this machine, on either of its addresses.
 *
 * Asked by name, the client believes a name server that knows only `::1`, and
 * drops `127.0.0.1` when no IPv4 network was up at its first letter. It keeps
 * the second answer until the process ends, so every letter would be given up.
 */
function connectLocally(port: number, timeoutMs: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: 'localhost',
      port,
      autoSelectFamily: true,
      lookup: (_name, _options, answer) =>
        answer(null, [
          { address: '127.0.0.1', family: 4 },
          { address: '::1', family: 6 },
        ]),
    });
    socket.setTimeout(timeoutMs, () => socket.destroy(Object.assign(new Error('Timed out'), { code: 'ETIMEDOUT' })));
    socket.once('error', reject);
    socket.once('connect', () => {
      socket.setTimeout(0);
      resolve(socket);
    });
  });
}

function explain(error: SmtpFailure, phase: Phase): MailSendError {
  // Checked first: this is our own refusal, on its way back through the client.
  if (error instanceof MailSendError) return error;

  const reply = error.responseCode ?? null;
  if (reply !== null && reply >= 400) {
    const permanent = reply >= 500;
    // A refused login may quote the credentials, so only its number is kept.
    const said = phase === 'auth' ? `The server answered ${reply}.` : redactReply(error.response ?? '');
    if (phase === 'auth') return new MailSendError('auth', permanent, said, reply);
    if (error.code === 'ETLS') return new MailSendError('tls', permanent, said, reply);
    return new MailSendError(permanent ? 'rejected' : 'deferred', permanent, said, reply);
  }
  if (phase === 'handed-over') {
    return new MailSendError(
      'unconfirmed',
      true,
      'The message was sent in full, but the server never confirmed it. It may have arrived.',
    );
  }

  const cause = `${error.originalCode ?? ''} ${error.code ?? ''} ${error.message}`;
  if (CERTIFICATE.test(cause)) {
    return new MailSendError('certificate', true, 'The server certificate could not be verified.');
  }
  if (phase === 'auth' && (error.code === 'EAUTH' || error.code === 'ENOAUTH')) {
    return new MailSendError('auth', true, 'The server offers no way to sign in that this platform can use.');
  }
  if (error.code === 'EENVELOPE' || error.code === 'EMESSAGE') {
    return new MailSendError('message', true, 'The server cannot take this message or this address.');
  }
  if (error.code === 'ETIMEDOUT' || TIMED_OUT.test(error.message)) {
    return new MailSendError('timeout', false, 'The server took too long to answer.');
  }
  if (error.code === 'EDNS') return new MailSendError('dns', false, 'The host name could not be found.');
  if (error.code === 'ETLS') return new MailSendError('tls', false, 'The encrypted connection could not be set up.');
  return new MailSendError('connection', false, 'The connection failed or was closed.');
}

export class SmtpTransport implements MailDeliverer {
  readonly mode = 'smtp' as const;

  constructor(
    private readonly settings: SmtpSettings,
    /** For tests, which run their own certificate authority. Not a setting. */
    private readonly trust: { readonly ca?: string } = {},
  ) {}

  get timeoutMs(): number {
    return this.settings.sendTimeoutMs;
  }

  private compose(mail: OutgoingMail): Promise<Buffer> {
    const { fromName, fromEmail } = this.settings;
    const message = new MailComposer({
      from: { name: fromName, address: fromEmail },
      to: { name: '', address: mail.to },
      ...(mail.replyTo ? { replyTo: { name: '', address: mail.replyTo } } : {}),
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      date: mail.date,
      messageId: `<${mail.id}@${fromEmail.slice(fromEmail.lastIndexOf('@') + 1)}>`,
      // So an out-of-office reply does not answer a password reset.
      headers: { 'Auto-Submitted': 'auto-generated' },
      disableFileAccess: true,
      disableUrlAccess: true,
    }).compile();
    return new Promise((resolve, reject) => {
      message.build((error, built) => (error ? reject(error) : resolve(built as Buffer)));
    });
  }

  async deliver(mail: OutgoingMail, hooks: DeliveryHooks = {}): Promise<void> {
    const body = await this.compose(mail).catch(() => {
      throw new MailSendError('message', true, 'The message could not be put together.');
    });

    const { settings } = this;
    const local =
      settings.host.toLowerCase() === 'localhost'
        ? await connectLocally(settings.port, settings.connectTimeoutMs).catch((error: SmtpFailure) => {
            throw explain(error, 'connect');
          })
        : null;
    const connection = new SMTPConnection({
      // Also the name a certificate must carry, whichever address answered.
      host: settings.host,
      ...(local ? { connection: local } : {}),
      port: settings.port,
      secure: settings.tls === 'implicit',
      requireTLS: settings.tls === 'starttls',
      ignoreTLS: settings.tls === 'none',
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2', ...this.trust },
      connectionTimeout: settings.connectTimeoutMs,
      greetingTimeout: settings.connectTimeoutMs,
      dnsTimeout: settings.connectTimeoutMs,
      socketTimeout: settings.sendTimeoutMs,
      socketCloseTimeout: 1000,
      allowInternalNetworkInterfaces: true,
      // It logs addresses and the account name.
      logger: false,
    });

    let phase: Phase = 'connect';
    let timer: NodeJS.Timeout | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        connection.on('error', reject);
        // The socket's own limit is on silence. A server that sends a byte now
        // and then would never reach it.
        timer = setTimeout(
          () => reject(Object.assign(new Error('Timed out'), { code: 'ETIMEDOUT' })),
          settings.sendTimeoutMs,
        );

        const step = <T extends unknown[]>(next: (...values: T) => void) =>
          (error?: Error | null, ...values: T) => (error ? reject(error) : next(...values));

        const transfer = () => {
          phase = 'envelope';
          const source = new Readable({
            // First called when the server has answered 354 to DATA.
            read() {
              phase = 'body';
              Promise.resolve(hooks.beforeBody?.()).then(
                () => {
                  this.push(body);
                  this.push(null);
                },
                () =>
                  this.destroy(
                    new MailSendError('connection', false, 'The delivery could not be recorded, so nothing was sent.'),
                  ),
              );
            },
          });
          source.once('end', () => (phase = 'handed-over'));
          connection.send(
            { from: settings.fromEmail, to: [mail.to] },
            source,
            step(() => {
              hooks.onStep?.('accepted');
              resolve();
            }),
          );
        };

        connection.connect(
          step(() => {
            if (settings.tls !== 'none' && !connection.secure) {
              reject(new MailSendError('tls', true, 'The connection is not encrypted.'));
              return;
            }
            hooks.onStep?.('connected');
            if (!settings.auth) return transfer();
            phase = 'auth';
            connection.login(
              { user: settings.auth.user, pass: settings.auth.pass },
              step(() => {
                hooks.onStep?.('authenticated');
                transfer();
              }),
            );
          }),
        );
      });
      connection.quit();
    } catch (error) {
      connection.close();
      throw explain(error as SmtpFailure, phase);
    } finally {
      clearTimeout(timer);
    }
  }
}

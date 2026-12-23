/**
 * Platform CLI · mail-test.mjs
 * `platform mail:test <address>` — sends one email now and says how far it got.
 *
 * It goes straight to the mail server, past the queue, so the answer is on the
 * screen and not in a table an hour later. It uses the same settings and the
 * same code as real mail. The password is never printed.
 *
 * `pnpm mail:test` is the same thing with `.env` read first.
 * Layer: tooling.
 */

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));

/** What to check, for each reason a delivery stops. */
const ADVICE = {
  dns: 'Check SMTP_HOST for a typing mistake.',
  connection: 'Check SMTP_HOST and SMTP_PORT, and that a firewall lets this machine reach them.',
  timeout: 'Check SMTP_HOST and SMTP_PORT. A firewall that drops traffic looks like this.',
  tls: 'Check SMTP_TLS: port 465 needs implicit, port 587 needs starttls.',
  certificate:
    'SMTP_HOST must be the name on the certificate. For a private authority, set NODE_EXTRA_CA_CERTS.',
  auth: 'Check SMTP_USERNAME and SMTP_PASSWORD. Some providers need an app password.',
  rejected: 'The server refused it. Check that it may send from MAIL_FROM_EMAIL, and the address.',
  deferred: 'The server is not taking mail right now. Real mail would be tried again. Try later.',
  message: 'The server does not support this address or message.',
  unconfirmed: 'Look in the mailbox before trying again.',
};

const STEPS = {
  connected: (settings) => (settings.tls === 'none' ? 'Connected, NOT encrypted' : 'Connected, encrypted'),
  authenticated: () => 'Signed in',
  accepted: () => 'Message accepted by the server',
};

export async function sendTestEmail(args, env = process.env, print = console.log) {
  const known = /^--lang=(en|fr)$/;
  const names = args.filter((arg) => !arg.startsWith('--'));
  if (names.length !== 1 || args.some((arg) => arg.startsWith('--') && !known.test(arg))) {
    throw new Error('Usage: mail:test <address> [--lang=en|fr]');
  }
  const dist = join(ROOT, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first: pnpm -r run build');

  const require = createRequire(import.meta.url);
  const mail = require(join(dist, 'core/mail/index.js'));
  const { branding, platformEnv } = require(join(ROOT, 'packages/config/dist/index.js'));

  const to = mail.mailbox(names[0]);
  if (!to) throw new Error('That is not an email address mail can be sent to.');

  const config = mail.mailConfigFromEnv(env, platformEnv(env.NODE_ENV));
  if (config.transport?.trim().toLowerCase() === 'disabled') {
    throw new Error('MAIL_TRANSPORT=disabled, so this platform sends no email. See .env.example.');
  }
  if (!config.smtpHost?.trim() && config.transport?.trim().toLowerCase() !== 'smtp') {
    throw new Error('SMTP_HOST is not set, so this platform sends no email. See .env.example.');
  }
  const settings = mail.smtpSettings(config);
  print(`Server   ${settings.host}:${settings.port}, SMTP_TLS=${settings.tls}`);
  print(`Sign-in  ${settings.auth ? `as ${settings.auth.user}` : 'none'}`);
  print(`From     ${settings.fromEmail}`);
  print(`To       ${to}\n`);

  const language = args.includes('--lang=fr') ? 'fr' : 'en';
  const template = mail.testEmailTemplate({ language, brand: branding.platformName });
  try {
    await new mail.SmtpTransport(settings).deliver(
      { id: randomUUID(), to, ...template, replyTo: null, date: new Date() },
      { onStep: (step) => print(`  ok  ${STEPS[step](settings)}`) },
    );
  } catch (error) {
    const reply = error.responseCode ? ` (server code ${error.responseCode})` : '';
    throw new Error(`${error.code}${reply}: ${error.message}\n  ${ADVICE[error.code] ?? ''}`);
  }
  print('\nSent. Accepted is not the same as delivered: check the mailbox, and its spam folder.');
}

/** The command: prints, and sets the exit code. */
export async function runMailTest(args) {
  try {
    await sendTestEmail(args);
  } catch (error) {
    console.error(`\nNOT SENT. ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runMailTest(process.argv.slice(2));
}

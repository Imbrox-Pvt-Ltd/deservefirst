/**
 * Core · mail/tests/smtp-settings.test.mjs
 * Which mail settings are taken, and which stop the platform from starting.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { MailConfigError, createMailTransport, mailConfigFromEnv, smtpSettings } from '../../../../dist/core/mail/index.js';

const good = {
  env: 'production', smtpHost: 'mail.example.test', fromEmail: 'no-reply@example.test',
  webPublicUrl: 'https://admin.example.test',
};
const read = (over = {}) => smtpSettings({ ...good, ...over });

test('the port and the encryption follow from each other', () => {
  const pair = (over) => { const { port, tls } = read(over); return [port, tls]; };
  assert.deepEqual(pair({}), [587, 'starttls']);
  assert.deepEqual(pair({ smtpPort: '465' }), [465, 'implicit']);
  assert.deepEqual(pair({ smtpTls: 'IMPLICIT' }), [465, 'implicit']);
  assert.deepEqual(pair({ smtpTls: 'none', smtpHost: '127.0.0.1' }), [25, 'none']);
  assert.deepEqual(pair({ smtpPort: '2525' }), [2525, 'starttls']);
});

test('every setting that cannot work is refused by name, without its value', () => {
  const secret = 'hunter2-hunter2';
  for (const [over, name] of [
    [{ smtpHost: '' }, 'SMTP_HOST'],
    [{ smtpHost: `smtp://${secret}` }, 'SMTP_HOST'],
    [{ smtpHost: 'mail.example.test:587' }, 'SMTP_HOST'],
    [{ smtpPort: secret }, 'SMTP_PORT'],
    [{ smtpPort: '70000' }, 'SMTP_PORT'],
    [{ smtpPort: '465', smtpTls: 'starttls' }, 'SMTP_TLS'],
    [{ smtpTls: secret }, 'SMTP_TLS'],
    [{ smtpUsername: 'me' }, 'SMTP_PASSWORD'],
    [{ smtpPassword: secret }, 'SMTP_USERNAME'],
    [{ fromEmail: undefined }, 'MAIL_FROM_EMAIL'],
    [{ fromEmail: 'a@b.com\r\nBcc: c@d.com' }, 'MAIL_FROM_EMAIL'],
    [{ smtpConnectTimeoutSeconds: '0' }, 'SMTP_CONNECT_TIMEOUT_SECONDS'],
    [{ smtpSendTimeoutSeconds: '9999' }, 'SMTP_SEND_TIMEOUT_SECONDS'],
    [{ webPublicUrl: '' }, 'WEB_PUBLIC_URL'],
    [{ webPublicUrl: 'admin.example.test' }, 'WEB_PUBLIC_URL'],
  ]) {
    assert.throws(() => read(over), (error) =>
      error instanceof MailConfigError && error.message.includes(name) && !error.message.includes(secret), JSON.stringify(over));
  }
});

test('a password is sent unencrypted only to this machine, in development', () => {
  const plain = { smtpTls: 'none', smtpUsername: 'me', smtpPassword: ' p ' };
  for (const host of ['localhost', '127.0.0.1', '::1']) {
    assert.deepEqual(read({ ...plain, env: 'development', smtpHost: host }).auth, { user: 'me', pass: ' p ' });
    for (const env of ['production', 'prod', undefined]) {
      assert.throws(() => read({ ...plain, env, smtpHost: host }), /unencrypted/, `${env} ${host}`);
    }
  }
});

test('nothing goes unencrypted to another machine, with a password or without, anywhere', () => {
  for (const env of ['development', 'test', 'production', undefined]) {
    for (const host of ['mail.example.test', 'postfix', '10.0.0.4', '127.evil.test', 'localhost.evil.test', '::2']) {
      for (const login of [{}, { smtpUsername: 'me', smtpPassword: 'p' }]) {
        assert.throws(
          () => createMailTransport({ ...good, ...login, env, smtpTls: 'none', smtpHost: host }),
          (error) => error instanceof MailConfigError && /SMTP_TLS=none.*reset links/.test(error.message),
          `${env} ${host}`,
        );
      }
    }
    // A relay on this machine that encrypts onwards needs no password.
    assert.equal(read({ env, smtpTls: 'none', smtpHost: 'localhost' }).auth, null);
  }
});

test('the setting SMTP_TLS replaced stops the start, whatever it said', () => {
  const old = (value, config) => createMailTransport({ ...config, ...mailConfigFromEnv({ SMTP_SECURE: value }) });
  for (const value of ['true', 'false', '0', 'starttls']) {
    for (const config of [good, { env: 'development' }, { transport: 'disabled' }]) {
      assert.throws(() => old(value, config), (error) =>
        error instanceof MailConfigError && /SMTP_SECURE.*SMTP_TLS/.test(error.message), value);
    }
  }
  assert.equal(createMailTransport({ smtpSecure: '' }).mode, 'memory');
});

test('the choice between sending and capturing is never a guess', () => {
  assert.equal(createMailTransport({}).mode, 'memory');
  assert.equal(createMailTransport({ transport: ' Memory ' }).mode, 'memory');
  assert.equal(createMailTransport(good).mode, 'smtp');
  assert.throws(() => createMailTransport({ transport: 'smtp' }), MailConfigError);
  assert.throws(() => createMailTransport({ transport: 'sendgrid' }), MailConfigError);
  assert.throws(() => createMailTransport({ ...good, transport: 'memory' }), MailConfigError);
});

test('the environment names are the documented ones', () => {
  const settings = smtpSettings(mailConfigFromEnv({
    SMTP_HOST: 'mail.example.test', SMTP_PORT: '2465', SMTP_TLS: 'implicit', SMTP_USERNAME: 'me', SMTP_PASSWORD: 'p',
    SMTP_CONNECT_TIMEOUT_SECONDS: '3', SMTP_SEND_TIMEOUT_SECONDS: '20', MAIL_FROM_NAME: 'Shop',
    MAIL_FROM_EMAIL: 'shop@example.test', WEB_PUBLIC_URL: 'https://admin.example.test',
  }, 'production'));
  assert.deepEqual(settings, {
    host: 'mail.example.test', port: 2465, tls: 'implicit', auth: { user: 'me', pass: 'p' },
    fromName: 'Shop', fromEmail: 'shop@example.test', connectTimeoutMs: 3000, sendTimeoutMs: 20000,
  });
});

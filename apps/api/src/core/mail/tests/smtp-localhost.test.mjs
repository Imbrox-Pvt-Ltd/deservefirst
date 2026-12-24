/**
 * Core · mail/tests/smtp-localhost.test.mjs
 * A mail server on the same machine is found whatever the network looks like.
 *
 * In a file, and so a process, of its own: the mail client remembers addresses.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import dns from 'node:dns';
import { networkInterfaces } from 'node:os';
import { after, before, test } from 'node:test';

import { SmtpTransport } from '../../../../dist/core/mail/index.js';
import { certificateFor, startFakeSmtp } from './fake-smtp.mjs';

const resolver = dns.Resolver.prototype;
const { resolve4, resolve6 } = resolver;
let certificate;

before(() => {
  certificate = certificateFor('localhost');
  // What a network with IPv6 and no IPv4 yet can answer.
  resolver.resolve4 = (_name, done) => done(Object.assign(new Error('none'), { code: dns.NOTFOUND }));
  resolver.resolve6 = (_name, done) => done(null, ['::1']);
});
after(() => Object.assign(resolver, { resolve4, resolve6 }));

const deliver = (server, tls, ca = certificate.cert) =>
  new SmtpTransport(
    {
      host: 'localhost', port: server.port, tls, auth: null, fromName: '', fromEmail: 'no-reply@shop.test',
      connectTimeoutMs: 1500, sendTimeoutMs: 3000,
    },
    { ca },
  ).deliver({
    id: 'mail-1', to: 'ada@example.test', subject: 'Reset', replyTo: null, text: 't', html: 'h', date: new Date(),
  });

const ways = [['none', {}], ['starttls', { secure: true }], ['implicit', { secure: true, implicit: true }]];

async function reachedOn(address) {
  for (const [tls, { secure = false, implicit }] of ways) {
    const server = await startFakeSmtp({ address, implicit, certificate: secure ? certificate : undefined });
    try {
      await deliver(server, tls);
      assert.deepEqual(server.messages.map((message) => message.secure), [secure], tls);
    } finally {
      await server.close();
    }
  }
}

test('it is reached on 127.0.0.1 when the name server knows only ::1', () => reachedOn('127.0.0.1'));

const hasIPv6 = Object.values(networkInterfaces()).flat().some(({ address }) => address === '::1');
test('it is reached when it listens on ::1 only', { skip: hasIPv6 ? false : 'this machine has no ::1' }, () =>
  reachedOn('::1'));

test('its certificate must still be for localhost', async () => {
  const other = certificateFor('mail.example.test');
  for (const implicit of [false, true]) {
    const server = await startFakeSmtp({ implicit, certificate: other });
    try {
      await assert.rejects(deliver(server, implicit ? 'implicit' : 'starttls', other.cert), { code: 'certificate' });
      assert.equal(server.messages.length, 0);
    } finally {
      await server.close();
    }
  }
});

test('a local server that is not running is tried again later', async () => {
  const server = await startFakeSmtp();
  await server.close();
  await assert.rejects(deliver(server, 'none'), { code: 'connection', permanent: false });
});

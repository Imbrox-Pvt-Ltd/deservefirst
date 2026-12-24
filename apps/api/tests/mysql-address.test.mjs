/**
 * apps/api · tests/mysql-address.test.mjs
 * A database on another machine: encrypted and checked, or refused in words.
 *
 * The server is a few packets of the protocol, so the driver, the certificate
 * and our settings are the real ones. It notes the password when it is given
 * one, which must never happen before the certificate is known to be good.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import tls from 'node:tls';

import { mysqlSecurity } from '../dist/core/database/mysql-address.js';
import { createMysqlPool } from '../dist/core/database/mysql-executor.js';

const folder = mkdtempSync(join(tmpdir(), 'df-mysql-'));
const at = (name) => join(folder, name);
const SECRET = 'a-database-password';
const openssl = (...args) => execFileSync('openssl', args, { cwd: folder, stdio: 'ignore' });

const packet = (sequence, body) => Buffer.concat([Buffer.from([body.length & 255, body.length >> 8, 0, sequence]), body]);
const TLS_BIT = 0x800;
const greeting = (withTls) => {
  const flags = 0x000fa28d | (withTls ? TLS_BIT : 0) | 0x00080000;
  const head = Buffer.from([flags & 255, (flags >> 8) & 255, 45, 2, 0, (flags >> 16) & 255, (flags >> 24) & 255, 21]);
  return packet(0, Buffer.concat([
    Buffer.from([10]), Buffer.from('8.4.0\0'), Buffer.from([1, 0, 0, 0]), Buffer.from('12345678\0'), head,
    Buffer.alloc(10), Buffer.from('901234567890\0'), Buffer.from('caching_sha2_password\0'),
  ]));
};
const FINE = Buffer.from([0, 0, 0, 2, 0, 0, 0]);

/** MySQL 8 that has not seen this user since it started, so it wants the password itself. */
function database({ certificate }) {
  const heard = { passwords: [], encrypted: 0 };
  const talk = (socket, secure) => {
    let buffered = Buffer.alloc(0);
    let step = 'login';
    const receive = (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      while (buffered.length >= 4 && buffered.length >= 4 + buffered.readUIntLE(0, 3)) {
        const size = buffered.readUIntLE(0, 3);
        const sequence = buffered[3];
        const body = buffered.subarray(4, 4 + size);
        buffered = buffered.subarray(4 + size);
        if (step === 'login' && !secure && size === 32) {
          socket.removeAllListeners('data');
          // The start of the encryption may have come in the same piece.
          socket.pause();
          socket.unshift(buffered);
          const wrapped = new tls.TLSSocket(socket, { isServer: true, key: readFileSync(at(`${certificate}.key`)), cert: readFileSync(at(`${certificate}.crt`)) });
          wrapped.on('secure', () => { heard.encrypted += 1; });
          wrapped.on('error', () => socket.destroy());
          return talk(wrapped, true);
        }
        if (step === 'login') {
          step = 'password';
          socket.write(packet(sequence + 1, Buffer.from([1, 4])));
        } else if (step === 'password') {
          step = 'ready';
          heard.passwords.push(body.toString().replace(/\0$/, ''));
          socket.write(packet(sequence + 1, FINE));
        } else if (body[0] === 1) {
          socket.end();
        } else {
          socket.write(packet(1, FINE));
        }
      }
    };
    socket.on('data', receive);
    socket.on('error', () => {});
  };
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    talk(socket, false);
    socket.write(greeting(certificate !== undefined));
  });
  return new Promise((resolve) => server.listen(0, '0.0.0.0', () => resolve({
    port: server.address().port, heard, stop: () => { for (const socket of sockets) socket.destroy(); server.close(); },
  })));
}

const ask = async (url) => {
  const pool = await createMysqlPool(url, 1);
  try { await pool.query('DO 1'); } finally { await pool.end().catch(() => {}); }
};

before(() => {
  for (const authority of ['ours', 'theirs']) {
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${authority}`, '-keyout', `${authority}.key`, '-out', `${authority}.pem`);
  }
  for (const [name, host] of [['right', 'localhost'], ['elsewhere', 'other.example']]) {
    writeFileSync(at(`${name}.ext`), `subjectAltName=DNS:${host}`);
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', `/CN=${host}`, '-keyout', `${name}.key`, '-out', `${name}.csr`);
    openssl('x509', '-req', '-in', `${name}.csr`, '-CA', 'ours.pem', '-CAkey', 'ours.key', '-CAcreateserial', '-days', '2', '-extfile', `${name}.ext`, '-out', `${name}.crt`);
  }
});
after(() => rmSync(folder, { recursive: true, force: true }));

test('with its certificate checked, the password is sent encrypted', async () => {
  const server = await database({ certificate: 'right' });
  try {
    await ask(`mysql://blog:${SECRET}@localhost:${server.port}/blog?tls=${at('ours.pem')}`);
    assert.deepEqual(server.heard, { passwords: [SECRET], encrypted: 1 });
  } finally { server.stop(); }
});

test('a strange authority, another name and no encryption are refused before the password', async () => {
  for (const [certificate, authority, words] of [
    ['right', at('theirs.pem'), /certificate of the database on localhost was refused/],
    ['right', 'system', /certificate of the database on localhost was refused/],
    ['elsewhere', at('ours.pem'), /certificate of the database on localhost was refused/],
    [undefined, at('ours.pem'), /does not offer it/],
  ]) {
    const server = await database({ certificate });
    try {
      await assert.rejects(ask(`mysql://blog:${SECRET}@localhost:${server.port}/blog?tls=${authority}`), { name: 'DatabaseAddressError', message: words });
      assert.deepEqual(server.heard.passwords, [], `${certificate} by ${authority}`);
    } finally { server.stop(); }
  }
});

test('without encryption another machine is refused, in words that name the choice', async () => {
  const server = await database({});
  try {
    // Not one of the names that mean this machine, though it is.
    await assert.rejects(ask(`mysql://blog:${SECRET}@0.0.0.0:${server.port}/blog`), (error) => {
      assert.equal(error.name, 'DatabaseAddressError');
      assert.match(error.message, /\?tls=.*\?allowPublicKeyRetrieval=true/);
      assert.ok(!error.message.includes(SECRET));
      return true;
    });
    assert.deepEqual(server.heard.passwords, []);
  } finally { server.stop(); }
});

test('the address says how it is reached', () => {
  const of = (url) => mysqlSecurity(new URL(url));
  for (const here of ['127.0.0.1', 'localhost', '[::1]']) assert.deepEqual(of(`mysql://a:b@${here}/x`), { allowPublicKeyRetrieval: true });
  assert.deepEqual(of('mysql://a:b@db.internal/x'), { allowPublicKeyRetrieval: false });
  assert.deepEqual(of('mysql://a:b@127.0.0.1.example.com/x'), { allowPublicKeyRetrieval: false });
  assert.deepEqual(of('mysql://a:b@db.internal/x?allowPublicKeyRetrieval=true'), { allowPublicKeyRetrieval: true });
  assert.deepEqual(of('mysql://a:b@db.internal/x?tls=system&allowPublicKeyRetrieval=true'), {
    allowPublicKeyRetrieval: false, ssl: { rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' },
  });
  assert.throws(() => of('mysql://a:b@10.0.0.4/x?tls=system'), /not 10\.0\.0\.4/);
  assert.throws(() => of('mysql://a:b@db.internal/x?tls=/nowhere.pem'), /not a file/);
});

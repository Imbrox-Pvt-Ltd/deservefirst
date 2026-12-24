/**
 * Core · mail/tests/fake-smtp.mjs
 * A mail server on this machine that misbehaves on request.
 *
 * It speaks enough SMTP to be delivered to, and `on` replaces its answer at any
 * step: a reply, `drop` to cut the connection, or `hang` to say nothing. It
 * keeps what it received and sends nothing on, so no test can reach a real
 * mailbox. Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TLSSocket, createSecureContext } from 'node:tls';

/** Made on each run: a private key in the repository looks like a leak. */
export function certificateFor(name) {
  const folder = mkdtempSync(join(tmpdir(), 'fake-smtp-'));
  const file = (part) => join(folder, part);
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${name}`,
      '-addext', `subjectAltName=DNS:${name}`, '-keyout', file('key.pem'), '-out', file('cert.pem'),
    ], { stdio: 'ignore' });
    return { key: readFileSync(file('key.pem'), 'utf8'), cert: readFileSync(file('cert.pem'), 'utf8') };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * @param options.certificate from `certificateFor`; without it there is no TLS
 * @param options.implicit    encrypted from the first byte
 * @param options.login       `{ user, pass }` it accepts
 * @param options.on          answers by step: greeting, starttls, auth, mail,
 *                            rcpt, data, partway, body. A function is asked
 *                            each time and may return undefined for the usual.
 * @param options.address     where it listens
 */
export async function startFakeSmtp({ certificate, implicit = false, login, on = {}, port = 0, address = '127.0.0.1' } = {}) {
  const server = { messages: [], commands: [], connections: 0, on };
  const sockets = new Set();
  const context = certificate ? createSecureContext(certificate) : null;
  const secured = (socket) => new TLSSocket(socket, { isServer: true, secureContext: context });

  const serve = (socket, secure, greet) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    let buffer = '';
    let mode = 'command';
    let envelope = {};
    let signedIn = null;

    const answer = async (step, usual) => {
      const asked = typeof server.on[step] === 'function' ? await server.on[step]() : server.on[step];
      if (asked === 'hang') return false;
      if (asked === 'drop') {
        socket.destroy();
        return false;
      }
      const reply = asked ?? usual;
      if (reply) socket.write(`${reply}\r\n`);
      return /^[23]/.test(reply ?? '2');
    };

    const command = async (line) => {
      const verb = line.split(' ')[0].toUpperCase();
      server.commands.push(verb === 'AUTH' ? 'AUTH' : line);
      if (verb === 'EHLO') {
        const offers = ['fake', 'SMTPUTF8'];
        if (context && !secure) offers.push('STARTTLS');
        if (login) offers.push('AUTH PLAIN');
        socket.write(offers.map((offer, i) => `250${i === offers.length - 1 ? ' ' : '-'}${offer}\r\n`).join(''));
      } else if (verb === 'STARTTLS') {
        if (!context) return void socket.write('502 not supported\r\n');
        if (!(await answer('starttls', '220 go ahead'))) return;
        socket.removeAllListeners('data');
        serve(secured(socket), true, false);
      } else if (verb === 'AUTH') {
        const [, user, pass] = Buffer.from(line.split(' ')[2] ?? '', 'base64').toString().split('\0');
        const right = user === login?.user && pass === login?.pass;
        signedIn = right ? user : null;
        await answer('auth', right ? '235 welcome' : `535 5.7.8 no: ${line.split(' ')[2]}`);
      } else if (verb === 'MAIL') {
        envelope = { from: line, to: [] };
        await answer('mail', '250 ok');
      } else if (verb === 'RCPT') {
        if (await answer('rcpt', '250 ok')) envelope.to.push(/<(.*?)>/.exec(line)[1]);
      } else if (verb === 'DATA') {
        if (await answer('data', '354 go ahead')) mode = 'body';
      } else if (verb === 'QUIT') {
        socket.end('221 bye\r\n');
      } else {
        socket.write('250 ok\r\n');
      }
    };

    let busy = Promise.resolve();
    const take = async () => {
      for (;;) {
        if (mode === 'body') {
          if (server.on.partway === 'drop') return void socket.destroy();
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          const raw = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          mode = 'command';
          if (await answer('body', '250 2.0.0 queued')) {
            server.messages.push({ ...envelope, raw, secure, signedIn });
          }
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        await command(line);
      }
    };
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      busy = busy.then(take);
    });
    if (greet) void answer('greeting', '220 fake ESMTP');
  };

  const listener = createServer((socket) => {
    server.connections += 1;
    serve(implicit ? secured(socket) : socket, implicit, true);
  });
  await new Promise((resolve) => listener.listen(port, address, resolve));

  return Object.assign(server, {
    port: listener.address().port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => listener.close(resolve));
    },
  });
}

/** Waits for the server to be reached, and says so when it never is. */
export async function within(ms, what, happening) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The fake mail server waited ${ms} ms: ${what}.`)), ms);
  });
  try {
    return await Promise.race([happening, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** One part of a message, decoded. */
export function partOf(raw, type) {
  const [, head, body] =
    new RegExp(`(Content-Type: ${type}[\\s\\S]*?)\\r\\n\\r\\n([\\s\\S]*?)(?:\\r\\n--|$)`).exec(raw) ?? [];
  if (/base64/.test(head)) return Buffer.from(body, 'base64').toString('utf8');
  if (/quoted-printable/.test(head)) {
    const bytes = body
      .replace(/=\r\n/g, '')
      .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return body;
}

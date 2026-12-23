/**
 * Web · lib/forwarded-headers.ts
 * Makes the forwarded headers true before anything reads them.
 *
 * A named proxy is believed. From anybody else they are removed, and the
 * framework then fills them in from the connection.
 * Layer: web/lib.
 */

import { Server, type IncomingMessage } from 'node:http';

import { trustedProxies, visitorOf, type Trusts } from '@deservefirst/config/dist/trusted-proxies';

/** Browsers send a few hundred characters. */
const USER_AGENT_MAX = 1_000;

export function settle(request: Pick<IncomingMessage, 'headers' | 'socket'>, trusts: Trusts): void {
  const { headers, socket } = request;
  const peer = socket.remoteAddress;
  const visitor = visitorOf(peer, headers, trusts);

  headers['x-forwarded-for'] = visitor.address;
  if (visitor.scheme) headers['x-forwarded-proto'] = visitor.scheme;
  else delete headers['x-forwarded-proto'];
  if (!trusts(peer)) {
    delete headers['x-forwarded-host'];
    delete headers['x-forwarded-port'];
  }
  // The framework looks for crawlers in it, several times for one page, with a
  // pattern whose time grows with the square of the length.
  const agent = headers['user-agent'];
  if (agent && agent.length > USER_AGENT_MAX) headers['user-agent'] = agent.slice(0, USER_AGENT_MAX);
}

/** On every server in this process, because the framework owns the one it made. */
export function settleForwardedHeaders(): void {
  const trusts = trustedProxies(process.env);
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, ...sent: Parameters<typeof emit>) {
    if (String(sent[0]) === 'request') settle(sent[1] as IncomingMessage, trusts);
    return emit.apply(this, sent);
  } as typeof emit;
}

/**
 * Core · http/open-requests.ts
 * What the server still owes somebody, so that stopping can wait for it.
 *
 * Closing a server waits for every connection, and a browser or a proxy keeps
 * its connections open with nothing to say. Here a connection counts only while
 * a request on it is unanswered, and work counts until its handler has ended:
 * an upload whose connection was cut still has a file to clear away.
 * Layer: core.
 */

import type { Server, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { finished } from 'node:stream';

interface Answer {
  readonly raw: ServerResponse;
  readonly sent: boolean;
  then(done: () => void, failed?: (error: Error) => void): void;
}

/**
 * Lets a handler that waits for its answer end when the visitor hangs up.
 *
 * Since Fastify 5.12 `return reply` and `await reply` never end after that, so
 * neither did the handler, what comes after it, or the stop that waits for it.
 */
function endsWithConnection(reply: Answer): void {
  reply.then = (done, failed) => {
    if (reply.sent) return done();
    finished(reply.raw, (error) =>
      error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE' && failed ? failed(error) : done(),
    );
  };
}

export class OpenRequests {
  /** Requests not yet answered, for each connection. */
  private readonly connections = new Map<Socket, number>();
  private readonly handlers = new Set<Promise<unknown>>();
  private leaving = false;

  watch(server: Server): void {
    server.on('connection', (socket: Socket) => {
      this.connections.set(socket, 0);
      socket.once('close', () => this.connections.delete(socket));
    });
    server.prependListener('request', ({ socket }, response) => {
      this.count(socket, 1);
      response.once('close', () => {
        this.count(socket, -1);
        if (this.leaving) this.hangUp(socket);
      });
    });
  }

  /** The same handler, known to be at work until it settles. */
  following<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
    const { handlers } = this;
    return function (this: unknown, ...args: A): R {
      endsWithConnection(args[1] as Answer);
      const answer = handler.apply(this, args);
      if (answer instanceof Promise) {
        const settled: Promise<unknown> = answer.then(() => {}, () => {}).finally(() => handlers.delete(settled));
        handlers.add(settled);
      }
      return answer;
    };
  }

  /** How many handlers have not ended. */
  get atWork(): number {
    return this.handlers.size;
  }

  /**
   * Hangs up on whoever has nothing outstanding, now and as each is answered.
   * After `ms` the rest are cut off. Resolves with how many that were, once
   * every handler has ended.
   */
  async finish(ms: number): Promise<number> {
    this.leaving = true;
    for (const socket of this.connections.keys()) this.hangUp(socket);
    for (const until = Date.now() + ms; this.unanswered > 0 && Date.now() < until; ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const cut = this.unanswered;
    for (const socket of this.connections.keys()) socket.destroy();
    while (this.handlers.size > 0) await Promise.all(this.handlers);
    return cut;
  }

  private get unanswered(): number {
    return [...this.connections.values()].filter((requests) => requests > 0).length;
  }

  private count(socket: Socket, by: 1 | -1): void {
    const requests = this.connections.get(socket);
    if (requests !== undefined) this.connections.set(socket, requests + by);
  }

  /** What was already written still leaves. */
  private hangUp(socket: Socket): void {
    if (this.connections.get(socket) === 0) socket.destroySoon();
  }
}

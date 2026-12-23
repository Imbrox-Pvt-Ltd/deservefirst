/**
 * Web · slow-uploads.cjs
 * Gives a request hours to arrive instead of the runtime's five minutes.
 *
 * A gigabyte video over an ordinary connection takes longer than that, and the
 * runtime cuts it off part way with nothing the sender can act on. The framework
 * creates its server itself and has no setting for this, so `start.mjs` loads
 * this first. Headers must still arrive within a minute, which is what stops a
 * connection being held open by sending nothing.
 * Layer: web.
 */

const http = require('node:http');

const SIX_HOURS = 6 * 60 * 60 * 1000;
const createServer = http.createServer;

http.createServer = function (options, listener) {
  const server =
    typeof options === 'function' ? createServer.call(http, options) : createServer.call(http, options ?? {}, listener);
  server.requestTimeout = SIX_HOURS;
  return server;
};

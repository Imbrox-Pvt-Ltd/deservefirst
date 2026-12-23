/**
 * Core · http/broken-request.ts
 * An answer for a request the server could not read far enough to route.
 *
 * A mistyped or cut-off address is something a person can have in front of
 * them, so it gets a short page and not the framework's own JSON.
 * Layer: core/http.
 */

import type { Socket } from 'node:net';

const escape = (text: string): string =>
  text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

/** Complete in itself: no store, theme or script is known yet. */
export function plainPage(locale: string, message: string, home: string): string {
  const lang = escape(locale === '' ? 'en' : locale.toLowerCase());
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(message)}</title>
<style>:root{color-scheme:light dark}body{max-width:30rem;margin:20vh auto;padding:0 1.5rem;font:1.0625rem/1.6 system-ui,sans-serif;text-align:center}h1{font-size:1.4rem;line-height:1.3}</style>
</head>
<body>
<h1>${escape(message)}</h1>
<p><a href="/">${escape(home)}</a></p>
</body>
</html>
`;
}

export interface BrokenRequestWords {
  /** The page for this, in the language the request asked for, as far as it can be read. */
  page(status: number, acceptLanguage: string | null): string;
}

/** For `clientErrorHandler`: there is no request yet, only what arrived. */
export function answerBrokenRequest(words: BrokenRequestWords) {
  return (error: Error & { code?: string; rawPacket?: unknown }, socket: Socket): void => {
    if (error.code === 'ECONNRESET' || socket.destroyed) return;
    const packet = Buffer.isBuffer(error.rawPacket) ? error.rawPacket.subarray(0, 32_768).toString('latin1') : '';
    const status = error.code === 'HPE_HEADER_OVERFLOW' ? 431 : error.code === 'ERR_HTTP_REQUEST_TIMEOUT' ? 408 : 400;
    // Node's own check: an answer already on its way must not get another in the middle of it.
    const answering = (socket as Socket & { _httpMessage?: { headersSent: boolean } })._httpMessage;
    if (socket.writable && !answering?.headersSent) {
      const language = /\r\naccept-language: ?([^\r\n]{1,200})/i.exec(packet)?.[1] ?? null;
      const body = words.page(status, language);
      const reason = { 400: 'Bad Request', 408: 'Request Timeout', 431: 'Request Header Fields Too Large' }[status];
      socket.write(
        `HTTP/1.1 ${status} ${reason}\r\ncontent-type: text/html; charset=utf-8\r\ncache-control: no-store\r\n` +
          `x-content-type-options: nosniff\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`,
      );
    }
    socket.destroySoon();
  };
}

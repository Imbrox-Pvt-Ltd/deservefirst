/**
 * Storefront · engine/token-queue.ts
 * Makes parsing a long template cost what the template is long.
 *
 * The parser takes its tokens off the front of an array one by one, and past
 * some tens of thousands each of those moves all the others: a file of 80,000
 * small tags took eight seconds. Every reader only asks for the next token and
 * how many are left, so a place in the array answers both.
 * Layer: engine.
 */

class TokenQueue {
  private at = 0;
  constructor(private readonly tokens: readonly unknown[]) {}
  get length(): number {
    return this.tokens.length - this.at;
  }
  shift(): unknown {
    return this.at < this.tokens.length ? this.tokens[this.at++] : undefined;
  }
}

interface TokenParser {
  parseTokens(this: TokenParser, tokens: unknown): unknown[];
}

const told = new WeakSet<object>();

/** Takes one parser and changes its class: the library makes a new one for each file. */
export function parseTokensInOrder(one: object): void {
  const parser = Object.getPrototypeOf(one) as TokenParser;
  if (told.has(parser)) return;
  told.add(parser);
  const { parseTokens } = parser;
  parser.parseTokens = function (tokens) {
    return parseTokens.call(this, Array.isArray(tokens) ? new TokenQueue(tokens) : tokens);
  };
}

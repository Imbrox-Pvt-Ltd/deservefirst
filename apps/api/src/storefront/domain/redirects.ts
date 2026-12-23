/**
 * Storefront · domain/redirects.ts
 * URL redirects: what happens when a merchant renames something.
 *
 * A handle is part of a URL, so renaming a product breaks every link to it —
 * search results, printed cards, other people's blog posts. A redirect is how
 * that stops being a 404, and PLAN/07 lists it as missing for a reason: without
 * one, a merchant tidying up their product titles quietly destroys their own
 * search traffic and finds out weeks later.
 *
 * Three things here are not obvious and each is a real defect if skipped:
 *
 *   **Loops.** `a → b` and `b → a` is an infinite redirect. Browsers give up
 *   and show an error page, which is worse than the 404 the redirect replaced.
 *   Detected when the rule is saved, not when a visitor finds it.
 *
 *   **Chains.** `a → b → c` costs the visitor two round trips and search
 *   engines stop following after a handful. Resolved to the final target so a
 *   chain of any length is one hop.
 *
 *   **Open redirects.** A destination a VISITOR can influence turns the
 *   merchant's domain into a phishing relay. Staff may name another site, in
 *   full; a request never adds to that address, not even its query string.
 * Layer: domain (pure).
 */

export interface RedirectRule {
  /** The path that no longer exists, e.g. `/products/old-handle`. */
  readonly from: string;
  /** Where it goes now: a path on this store, or a full address elsewhere. */
  readonly to: string;
}

/**
 * Why a redirect was refused, as a KEY (§4.9.4 / R32 / **B74-002**).
 *
 * Every one of these used to be an English sentence written at the throw site,
 * which is where it stayed all the way to the merchant: Batch 74 proved a
 * French banner announcing **Erreur :** with an English lecture inside it. A
 * key is the only thing a catalogue can look up, and the sentence a merchant
 * reads is built from it in their own language.
 *
 * Named for the rule that failed rather than the field it failed on. A field
 * says WHERE and a `pointer` already carries that; this says WHY, which is the
 * entire value of the message.
 */
export type RedirectRefusal =
  | 'redirect.rule.targetOffSite'
  | 'redirect.rule.fromNotPath'
  | 'redirect.rule.selfLoop'
  | 'redirect.rule.circle'
  | 'redirect.rule.tooLong'
  | 'redirect.rule.reserved'
  | 'redirect.rule.changed'
  | 'redirect.rule.homePage'
  | 'redirect.rule.sourceTaken'
  | 'redirect.rule.notFound'
  | 'redirect.import.emptyFile'
  | 'redirect.import.noRows'
  | 'redirect.import.noPathColumn'
  | 'redirect.import.tooManyRows'
  /**
   * A throw this service did not author, seen while importing a row.
   *
   * Deliberately a key rather than the caught error's `message`: a sentence
   * from somewhere else is still English, and passing it through as data is how
   * the English gets back in after a batch like this one.
   */
  | 'redirect.rule.unknown';

/**
 * The values a refusal carries, and the whole list on purpose.
 *
 * Every member is either a NUMBER or something the merchant typed — a path
 * from the form, the target already stored against it, the column names in
 * their own file. **No member is a platform-written English phrase**, which is
 * the rule **B58-005** exists to hold: a `{param}` carrying a sentence
 * translates nothing, it just moves the English one level in and hides it from
 * every check.
 */
export interface RedirectRefusalParams {
  /** A path the merchant typed. */
  readonly from?: string;
  /** A target the merchant typed, or one already stored for that source. */
  readonly to?: string;
  /** The column names their file actually had, joined by punctuation. */
  readonly headers?: string;
  readonly count?: number;
  readonly max?: number;
}

/**
 * The English fragment a LOG carries for a refusal.
 *
 * Beside the union rather than at the throw site, and that placement IS the
 * fix: an `Error` needs a `message`, and a `message` written where it is thrown
 * is exactly the string that reached the merchant before this batch. Here there
 * is one copy, it is plainly an operator's sentence, and nothing renders it to
 * a person — what a merchant reads is looked up from `reason` (§4.9.4).
 *
 * Same shape as the discounts module's `ruleDetail`, deliberately: two modules
 * inventing two ways to say "here is why" is how the second one ends up without
 * a catalogue.
 */
export function refusalDetail(reason: RedirectRefusal, params: RedirectRefusalParams): string {
  switch (reason) {
    case 'redirect.rule.targetOffSite':
      return 'a target must be a path starting with "/" or a full http(s) address';
    case 'redirect.rule.fromNotPath':
      return 'the path being redirected must start with "/"';
    case 'redirect.rule.selfLoop':
      return 'a path cannot redirect to itself';
    case 'redirect.rule.tooLong':
      return 'a path is longer than the table can hold';
    case 'redirect.rule.reserved':
      return 'that path belongs to the platform and cannot be redirected';
    case 'redirect.rule.changed':
      return 'the rule was changed by somebody else since it was read';
    case 'redirect.rule.circle':
      return 'that rule and an existing one would send a visitor in a circle';
    case 'redirect.rule.homePage':
      return 'the home page cannot be redirected';
    case 'redirect.rule.sourceTaken':
      return `that path already redirects to "${String(params.to)}"`;
    case 'redirect.rule.notFound':
      return 'no redirect with that id in this store';
    case 'redirect.import.emptyFile':
      return 'the import arrived with no file content';
    case 'redirect.import.noRows':
      return 'that file has no rows';
    case 'redirect.import.noPathColumn':
      return `no column names a path to redirect; the file has: ${String(params.headers)}`;
    case 'redirect.import.tooManyRows':
      return `that file has ${String(params.count)} rules and this import takes ${String(params.max)} at a time`;
    case 'redirect.rule.unknown':
      return 'the rule was refused by something that did not say why';
  }
}

export class RedirectError extends Error {
  readonly params: RedirectRefusalParams;

  constructor(
    readonly rule: RedirectRule,
    readonly reason: RedirectRefusal,
    params: RedirectRefusalParams = {},
  ) {
    /**
     * The rule is still in the MESSAGE, because a log line naming neither path
     * is useless to whoever is reading it at 3am. It is not in the merchant's
     * sentence: the screen has the form in front of it and does not need to be
     * told what was just typed.
     */
    super(`"${rule.from}" → "${rule.to}": ${refusalDetail(reason, params)}`);
    this.name = 'RedirectError';
    this.params = params;
  }
}

/**
 * How many hops a chain may be resolved through.
 *
 * A ceiling rather than unlimited: rules are merchant data and a cycle that
 * slipped past validation must not hang a request. Ten is far more than any
 * real chain and cheap to walk.
 */
export const MAX_REDIRECT_CHAIN = 10;

/** What the `path` and `target` columns hold. */
export const MAX_REDIRECT_PATH = 255;

/** Addresses the platform keeps, and everything under them. */
const RESERVED_PREFIXES: readonly string[] = [
  '/apps',
  '/application',
  '/cart',
  '/carts',
  '/orders',
  '/services',
  '/shop',
];
/** Kept themselves; what is under them may be redirected. */
const RESERVED_PATHS: readonly string[] = ['/products', '/collections', '/collections/all'];

export function isReservedPath(path: string): boolean {
  const asked = path.toLowerCase();
  return (
    RESERVED_PATHS.includes(asked) ||
    RESERVED_PREFIXES.some((prefix) => asked === prefix || asked.startsWith(`${prefix}/`))
  );
}

/**
 * Normalises a path for comparison.
 *
 * Query and fragment are dropped, the trailing slash goes, and case is lowered.
 * A redirect table that treated `/Products/Hat` and `/products/hat/` as three
 * different rules would need the merchant to enter all of them.
 */
export function normaliseRedirectPath(path: string): string {
  const withoutQuery = String(path ?? '').split('?')[0]!.split('#')[0]!.trim();
  const lowered = withoutQuery.toLowerCase();
  const trimmed = lowered.length > 1 ? lowered.replace(/\/+$/, '') : lowered;
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * A full web address, in its one normal spelling, or null.
 *
 * Read strictly, because the address a merchant sees in the list has to be the
 * one a visitor reaches. Refused: every scheme but http and https; a host the
 * parser had to guess (`https:evil.test`, `//evil.test`); backslashes and
 * control characters, which browsers quietly rewrite; and a user name before
 * the host, whose only use here is making `https://yourshop.com@evil.test` look
 * like somewhere else.
 */
export function externalTargetOf(target: string): string | null {
  const value = String(target ?? '').trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0020\u007f-\u009f\\]/.test(value)) return null;
  const authority = /^https?:\/\/([^/?#]+)/i.exec(value)?.[1];
  if (!authority || authority.includes('@')) return null;
  try {
    const url = new URL(value);
    return url.hostname === '' || url.username !== '' || url.password !== '' ? null : url.href;
  } catch {
    return null;
  }
}

/**
 * A target as a rule should hold it: a path here, or a full address elsewhere.
 *
 * A full address naming one of this store's OWN hosts is a path in disguise.
 * Left as it is, `/a` to `https://this-shop/a` is a loop no check would see.
 */
export function normaliseRedirectTarget(target: string, ownHosts: readonly string[] = []): string {
  const value = String(target ?? '').trim();
  const external = externalTargetOf(value);
  if (external === null) return value;
  const url = new URL(external);
  return ownHosts.some((host) => host.toLowerCase() === url.hostname)
    ? // A path may itself begin with two slashes, which would name a host.
      `${url.pathname.replace(/^\/+/, '/')}${url.search}${url.hash}`
    : external;
}

/**
 * Whether a target is somewhere a rule may send a visitor.
 *
 * A path on this store, or a web address a member of staff wrote out in full.
 * That is not an open redirect: the destination is the merchant's own choice,
 * stored with the rule, and nothing in a request can change it.
 */
export function isSafeRedirectTarget(target: string): boolean {
  const value = String(target ?? '').trim();
  if (externalTargetOf(value) !== null) return true;

  // Protocol-relative `//evil.test` is an absolute URL wearing a disguise.
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  // Control characters and backslashes are how a target smuggles a second URL
  // past a naive check; browsers normalise `\` to `/`.
  return !/[\u0000-\u0020\\]/.test(value);
}

export function assertRedirectValid(rule: RedirectRule): void {
  if (!isSafeRedirectTarget(rule.to)) {
    throw new RedirectError(rule, 'redirect.rule.targetOffSite', { to: rule.to });
  }
  if (!rule.from.startsWith('/')) {
    throw new RedirectError(rule, 'redirect.rule.fromNotPath', { from: rule.from });
  }
  if (normaliseRedirectPath(rule.from) === normaliseRedirectPath(rule.to)) {
    // A rule pointing at itself is an immediate loop.
    throw new RedirectError(rule, 'redirect.rule.selfLoop', { from: rule.from });
  }
}

/**
 * The compiled table a request is matched against.
 *
 * Built once from the merchant's rules, so a lookup is a map read rather than a
 * scan — a store with ten thousand redirects should cost the same per request
 * as one with ten.
 */
export interface RedirectTable {
  readonly size: number;
  /** The final destination for a path, or null. Chains already resolved. */
  resolve(path: string): string | null;
}

export interface CompileResult {
  readonly table: RedirectTable;
  /** Rules refused, with why. Shown to the merchant rather than discarded. */
  readonly rejected: readonly { rule: RedirectRule; reason: string }[];
}

/**
 * Compiles rules into a table, refusing the ones that would misbehave.
 *
 * Refused rather than dropped silently: a merchant who typed a loop needs to
 * know, and a redirect that vanished without explanation is indistinguishable
 * from one that was never saved.
 */
export function compileRedirects(
  stored: readonly RedirectRule[],
  /** Every host this store answers on; see `normaliseRedirectTarget`. */
  ownHosts: readonly string[] = [],
): CompileResult {
  const rules = stored.map((rule) => ({ ...rule, to: normaliseRedirectTarget(rule.to, ownHosts) }));
  const rejected: { rule: RedirectRule; reason: string }[] = [];
  const direct = new Map<string, string>();

  for (const rule of rules) {
    try {
      assertRedirectValid(rule);
    } catch (error) {
      rejected.push({ rule, reason: (error as Error).message });
      continue;
    }

    const from = normaliseRedirectPath(rule.from);
    if (direct.has(from)) {
      // Two rules for one path: whichever loaded second would win, and which
      // that is depends on row order.
      rejected.push({ rule, reason: `"${from}" already redirects somewhere else` });
      continue;
    }
    direct.set(from, rule.to);
  }

  /** Follows a chain to its end, refusing to circle. */
  const resolveChain = (start: string): string | null => {
    let current = direct.get(normaliseRedirectPath(start));
    if (current === undefined) return null;

    const seen = new Set<string>([normaliseRedirectPath(start)]);

    for (let hop = 0; hop < MAX_REDIRECT_CHAIN; hop++) {
      // Another site is where this table stops having a say.
      if (externalTargetOf(current) !== null) return current;
      const key = normaliseRedirectPath(current);
      if (seen.has(key)) {
        /**
         * A cycle. The visitor gets nothing rather than a redirect loop: a
         * browser error page is worse than the 404 this was meant to fix, and
         * the 404 is at least the theme's own.
         */
        return null;
      }
      const next = direct.get(key);
      if (next === undefined) return current;
      seen.add(key);
      current = next;
    }

    // Longer than the ceiling. Treated as a cycle for the same reason.
    return null;
  };

  const resolved = new Map<string, string>();
  for (const from of direct.keys()) {
    const destination = resolveChain(from);
    if (destination !== null) resolved.set(from, destination);
    else {
      rejected.push({
        rule: { from, to: direct.get(from) as string },
        reason: 'this redirect loops back on itself',
      });
    }
  }

  return {
    table: {
      size: resolved.size,
      resolve: (path) => resolved.get(normaliseRedirectPath(path)) ?? null,
    },
    rejected,
  };
}

/**
 * The redirect for a request, preserving its query string.
 *
 * A campaign link carries `?utm_source`, and dropping it on redirect loses the
 * attribution the merchant is paying for. The target's own query wins where
 * both have the same key, since the merchant wrote it deliberately.
 *
 * Another site gets exactly the address that was written: nothing a visitor
 * brings may add to it, and what they bring is not that site's to read.
 */
export function redirectFor(table: RedirectTable, path: string, query = ''): string | null {
  const destination = table.resolve(path);
  if (destination === null) return null;
  if (query === '' || externalTargetOf(destination) !== null) return destination;

  const [address = '/', fragment] = destination.split('#');
  const [targetPath = '/', targetQuery = ''] = address.split('?');
  const merged = new URLSearchParams(query);
  for (const [key, value] of new URLSearchParams(targetQuery)) merged.set(key, value);

  const rendered = merged.toString();
  return `${targetPath}${rendered === '' ? '' : `?${rendered}`}${fragment ? `#${fragment}` : ''}`;
}

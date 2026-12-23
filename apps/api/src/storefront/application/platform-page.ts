/**
 * Storefront · application/platform-page.ts
 * What we serve on a storefront host that has no store behind it.
 *
 * Someone reaching this has almost always mistyped a store name or followed a
 * link to a shop that closed. A bare "Not found" tells them nothing and leaves
 * them nowhere, on a page carrying our own domain — so this is a branded page
 * with somewhere to go.
 *
 * Three constraints shape it, and each one rules something out:
 *
 *   **It must not reveal which stores exist.** So there is no suggestion, no
 *   "did you mean", and the same page answers an unknown host and a store that
 *   has closed. A helpful hint here is a store-enumeration oracle.
 *
 *   **It must not be indexed.** It is served on thousands of hostnames that
 *   have nothing behind them; without `noindex` a search engine would collect
 *   every one of them under our domain.
 *
 *   **It must not need the database.** It is the answer when lookup found
 *   nothing, and it is also what a flood of requests to random subdomains
 *   hits — a page that queried on the way out would make that flood expensive.
 *
 * Every brand value comes from config (§33.1), so renaming the platform renames
 * this page too.
 * Layer: application.
 */

import { branding } from '@deservefirst/config';

import { escapeHtml } from '../engine';
import { shopperMessage } from './shopper-messages';

export interface PlatformPageOptions {
  /** The hostname that was asked for, shown back so the typo is visible. */
  readonly host?: string;
  /**
   * Why there is nothing here, when the platform can tell.
   *
   * `unknown` is the default and the safe one: an address nobody owns. A store
   * that EXISTS but has no theme is a different situation with a different
   * audience — it is almost always the merchant who has just made it, clicking
   * "View store" — and telling them there is no store at their own address is
   * both wrong and alarming.
   *
   * `suspended` says the store is unavailable and no more: why is between the
   * platform and the merchant.
   *
   * Never says which stores exist: `no-theme` is only ever reached for a host
   * that resolved, so it discloses nothing a visitor could not already infer.
   */
  readonly reason?:
    | 'unknown'
    | 'no-theme'
    /** The store is there and its online store is switched off. Sent as a 503. */
    | 'unavailable'
    /** An operator suspended the whole store. Sent as a 503. */
    | 'suspended';
  /**
   * The language to speak, when anything is known about it (**B67-004**).
   *
   * This page is the hardest one on the platform to localise honestly, because
   * there is usually **no store** — so there is no merchant's language to
   * follow. What the visitor's browser asked for is the only signal, and it is
   * exactly the signal `Accept-Language` exists for. The `no-theme` case is
   * different: a store DID resolve, so its own default language is known and
   * is a better answer than the browser's preference — the audience there is
   * almost always the merchant, looking at their own half-built shop.
   *
   * Empty falls back to English, which is what this page always was.
   */
  readonly locale?: string;
}

/**
 * The page itself.
 *
 * Self-contained: inline styles, no scripts, no external requests. It has to
 * render correctly when it is the only thing that worked.
 */
export function renderStoreNotFoundPage(options: PlatformPageOptions = {}): string {
  const platform = escapeHtml(branding.platformName);
  const marketing = escapeHtml(`https://${branding.domains.marketing}`);
  const support = escapeHtml(branding.supportEmail);
  const host = options.host ? escapeHtml(options.host) : null;
  const locale = options.locale ?? '';
  const t = (key: string, values: Readonly<Record<string, string | number>> = {}): string =>
    escapeHtml(shopperMessage(locale, key, values));
  /**
   * The same sentence, with one value allowed to carry markup.
   *
   * The template comes from our own catalogue and is trusted; the VALUE is a
   * hostname somebody typed and is not. So the value is escaped first and the
   * template is not escaped at all — which is what lets the host keep the
   * `<code>` styling it has always had while the sentence around it moves into
   * the catalogue. Escaping the assembled string instead would have printed
   * `&lt;code&gt;` at a visitor.
   */
  const tWithHost = (key: string): string =>
    shopperMessage(locale, key, { host: `<code>${escapeHtml(options.host ?? '')}</code>` });
  const lang = escapeHtml((locale === '' ? 'en' : locale).toLowerCase());

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t('store.notFound.title')} &middot; ${platform}</title>
${options.reason === 'unavailable' ? '' : '<meta name="robots" content="noindex, nofollow">'}
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font: 16px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background: #fafafa; color: #1a1a1a;
  }
  main { max-width: 30rem; text-align: center; }
  h1 { font-size: 1.5rem; line-height: 1.3; margin: 0 0 0.75rem; font-weight: 600; }
  p { margin: 0 0 1rem; color: #565656; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em;
    background: rgba(0,0,0,0.06); padding: 0.15em 0.4em; border-radius: 4px; word-break: break-all;
  }
  .actions { margin-top: 1.5rem; display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
  a.button {
    display: inline-block; padding: 0.6rem 1.1rem; border-radius: 8px; text-decoration: none;
    background: #1a1a1a; color: #fff; font-weight: 500;
  }
  a.quiet { color: #565656; text-decoration: underline; align-self: center; }
  footer { margin-top: 2rem; font-size: 0.875rem; color: #767676; }
  footer a { color: inherit; }
  @media (prefers-color-scheme: dark) {
    body { background: #141414; color: #f2f2f2; }
    p { color: #a8a8a8; }
    code { background: rgba(255,255,255,0.1); }
    a.button { background: #f2f2f2; color: #141414; }
    a.quiet, footer { color: #a8a8a8; }
  }
</style>
</head>
<body>
<main>
  ${
    options.reason === 'suspended'
      ? `<h1>${t('store.suspended.heading')}</h1>
  <p>${t('store.suspended.body')}</p>`
      : options.reason === 'unavailable'
      ? `<h1>${t('store.unavailable.heading')}</h1>
  <p>${t('store.unavailable.body')}</p>`
      : options.reason === 'no-theme'
      ? `<h1>${t('store.noTheme.heading')}</h1>
  ${host ? `<p>${tWithHost('store.noTheme.host')}</p>` : ''}
  <p>${t('store.noTheme.body')}</p>
  <div class="actions">
    <a class="button" href="${marketing}">${t('store.notFound.about', { platform: branding.platformName })}</a>
  </div>`
      : `<h1>${t('store.notFound.heading')}</h1>
  ${host ? `<p>${tWithHost('store.notFound.host')}</p>` : ''}
  <p>${t('store.notFound.body')}</p>
  <div class="actions">
    <a class="button" href="${marketing}">${t('store.notFound.about', { platform: branding.platformName })}</a>
    <a class="quiet" href="${marketing}/start">${t('store.notFound.start')}</a>
  </div>`
  }
  <footer>
    ${t('store.footer', { platform: branding.platformName })} <a href="mailto:${support}">${support}</a>
  </footer>
</main>
</body>
</html>
`;
}

export interface PasswordPageOptions {
  readonly storeName: string;
  readonly locale: string;
  /** The merchant's plain text, line breaks kept. */
  readonly message: string | null;
  /** False when no password is set, so there is nothing to type. */
  readonly hasPassword: boolean;
  /** Where the right password leads. */
  readonly returnTo: string;
  readonly error?: string;
}

/**
 * A private store's page when its theme cannot draw one.
 *
 * A theme somebody uploads may have no password template, one that fails, or
 * one with nowhere to type the password. A store must be private whichever it
 * is, and a visitor who was given the password must be able to use it. Like the
 * page above it needs nothing else to work.
 */
export function renderPasswordPage(options: PasswordPageOptions): string {
  const t = (key: string): string => escapeHtml(shopperMessage(options.locale, key));
  const name = escapeHtml(options.storeName);
  const lang = escapeHtml((options.locale === '' ? 'en' : options.locale).toLowerCase());
  const message = options.message ? escapeHtml(options.message).replace(/\n/g, '<br>') : '';
  const error = options.error ? escapeHtml(options.error) : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<meta name="robots" content="noindex, nofollow">
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font: 16px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background: #fafafa; color: #1a1a1a;
  }
  main { width: 100%; max-width: 24rem; overflow-wrap: anywhere; }
  .name { margin: 0 0 1.5rem; font-weight: 600; }
  h1 { font-size: 1.5rem; line-height: 1.3; margin: 0 0 0.75rem; }
  p { margin: 0 0 1rem; }
  label { display: block; margin-bottom: 0.375rem; font-weight: 500; }
  input[type="password"] {
    width: 100%; padding: 0.625rem 0.75rem; font: inherit; color: inherit;
    background: transparent; border: 1px solid #767676; border-radius: 8px;
  }
  button {
    margin-top: 1rem; padding: 0.625rem 1.25rem; font: inherit; font-weight: 500; cursor: pointer;
    background: #1a1a1a; color: #fff; border: 0; border-radius: 8px;
  }
  input:focus-visible, button:focus-visible { outline: 3px solid #0b6bcb; outline-offset: 2px; }
  .error { margin: 0.5rem 0 0; color: #a51d1d; }
  @media (prefers-color-scheme: dark) {
    body { background: #141414; color: #f2f2f2; }
    button { background: #f2f2f2; color: #141414; }
    .error { color: #ff9c9c; }
  }
</style>
</head>
<body>
<main>
  <p class="name">${name}</p>
  <h1>${t('storefront.password.heading')}</h1>
  ${message ? `<p>${message}</p>` : ''}
  ${
    options.hasPassword
      ? `<p>${t('storefront.password.body')}</p>
  <form action="/password" method="post" accept-charset="UTF-8">
    <input type="hidden" name="return_to" value="${escapeHtml(options.returnTo)}">
    <label for="password">${t('storefront.password.label')}</label>
    <input id="password" type="password" name="password" autocomplete="current-password" required${
      error ? ' aria-invalid="true" aria-describedby="password-error"' : ''
    }>
    ${error ? `<p class="error" id="password-error" role="alert">${error}</p>` : ''}
    <button type="submit">${t('storefront.password.submit')}</button>
  </form>`
      : `<p>${t('storefront.password.shut')}</p>`
  }
</main>
</body>
</html>
`;
}

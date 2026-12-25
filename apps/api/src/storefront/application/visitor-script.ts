/**
 * Storefront · application/visitor-script.ts
 * The cookie banner, the opt-out, and whatever waits for an answer, as a page
 * carries them.
 *
 * A kept page serves every visitor, so nothing here is about one of them: the
 * page names the regions and what is waiting, and the script decides in the
 * browser. The script is one file for all stores, kept for good under the hash
 * in its address; only a small block of data belongs to the store.
 *
 * What waits: the custom pixels, and every frame, object and embed of another
 * site in the page (a film, a map). Those are written without their address, so
 * the browser has nothing to ask for before the script says so. Pictures and
 * media files are not held, and the settings say so.
 * Layer: application.
 */

import { createHash } from 'node:crypto';

import { escapeHtml } from '../engine';
import { usableNonce } from '../domain/csp';
import { withFramesHeld } from '../domain/held-frames';
import { pixelPath, type PixelCard } from '../domain/pixels';
import { OPT_OUT_HANDLE, type RegionChoice, type VisitorPrivacy } from '../domain/visitor-privacy';
import { REGION_ZONES } from '../domain/visitor-regions';
import { shopperMessage } from './shopper-messages';

export interface PagePrivacy {
  readonly settings: VisitorPrivacy;
  readonly pixels: readonly PixelCard[];
}

/** Whether a page has anything to ask or to load. */
export const asksAnything = ({ settings, pixels }: PagePrivacy): boolean =>
  settings.banner.on || settings.optOut.on || pixels.length > 0;

/** What the page tells the script. */
interface PageFacts {
  readonly ask: readonly RegionChoice[] | null;
  readonly position: string;
  readonly scheme: string;
  readonly policy: string | null;
  readonly out: { readonly regions: readonly RegionChoice[]; readonly url: string } | null;
  readonly pixels: readonly { readonly src: string; readonly purposes: readonly string[]; readonly sells: boolean }[];
  readonly page: string;
  readonly words: Readonly<Record<string, string>>;
}

const WORDS = [
  'title', 'text', 'policy', 'accept', 'decline', 'manage', 'save', 'close', 'links', 'choices', 'necessary',
  'necessary.help', 'preferences', 'preferences.help', 'analytics', 'analytics.help', 'marketing', 'marketing.help',
  'embed', 'embed.open', 'out.link', 'out.signal',
] as const;

/** Also where the words for a browser without JavaScript go in, once the page is drawn: a page describes itself with its own text. */
const OPT_OUT_STATUS = '<p role="status" data-df-said></p>';

export function withVisitorPrivacy(html: string, page: PagePrivacy & {
  readonly nonce: string | null;
  readonly locale: string;
  /** The language prefix of the page's address, `/fr` or nothing. */
  readonly prefix: string;
  readonly pageType: string;
  /** The store's written privacy policy, when it has one. */
  readonly policyUrl: string | null;
}): string {
  if (!asksAnything(page)) return html;
  const { settings: { banner, optOut }, locale, prefix } = page;
  const words = Object.fromEntries(WORDS.map((name) => [name, shopperMessage(locale, `privacy.${name}`)]));
  const facts: PageFacts = {
    ask: banner.on ? banner.regions : null,
    position: banner.position,
    scheme: banner.scheme,
    policy: page.policyUrl,
    out: optOut.on ? { regions: optOut.regions, url: `${prefix}/pages/${OPT_OUT_HANDLE}` } : null,
    pixels: page.pixels.map((pixel) => ({ src: pixelPath(pixel), purposes: pixel.purposes, sells: pixel.sellsData })),
    page: page.pageType,
    words: { ...words, ...(banner.on && banner.title ? { title: banner.title } : {}), ...(banner.on && banner.text ? { text: banner.text } : {}) },
  };
  const nonce = usableNonce(page.nonce);
  const tags =
    `<script type="application/json" id="df-privacy">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>` +
    `<script${nonce ? ` nonce="${nonce}"` : ''} src="${VISITOR_SCRIPT.path}" defer></script>`;
  const drawn = html.replace(OPT_OUT_STATUS, (status) =>
    `${status}<noscript><p>${escapeHtml(shopperMessage(locale, 'privacy.out.noscript'))}</p></noscript>`);
  const body = banner.on ? withFramesHeld(drawn) : drawn;
  const at = body.lastIndexOf('</body>');
  return at === -1 ? body + tags : body.slice(0, at) + tags + body.slice(at);
}

/**
 * What the opt-out page says. The script adds the button: one, whose words
 * change, because a theme's own style for buttons shows a `hidden` one.
 */
export function optOutBody(locale: string, own: string | null): string {
  const words = (key: string) => escapeHtml(shopperMessage(locale, key));
  const text = own === null
    ? `<p>${words('privacy.out.text')}</p>`
    : own === '' ? '' : own.split(/\n{2,}/).map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join('');
  return (
    `${text}<div data-df-opt-out data-done="${words('privacy.out.done')}" data-do="${words('privacy.out.do')}" data-undo="${words('privacy.out.undo')}">${OPT_OUT_STATUS}</div>`
  );
}

/* Runs in the visitor's browser, never here: `toString()` below ships its text. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;
declare const document: any;
declare const location: any;
declare const navigator: any;
declare const history: any;
declare const MutationObserver: any;
declare const MessageChannel: any;

function browserSide(zones: Record<string, string>): void {
  const facts = JSON.parse(document.getElementById('df-privacy').textContent) as PageFacts;
  const { words } = facts;
  const purposes = ['preferences', 'analytics', 'marketing'];
  const secure = location.protocol === 'https:';
  // `__Host-`: no other store on the platform's domain can write it.
  const cookie = secure ? '__Host-df_privacy' : 'df_privacy';

  // ---- where, and what was answered before
  const zone = ((): string => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();
  const placed = zone.includes('/') && !zone.startsWith('Etc/');
  const inside = (regions: readonly string[]): boolean =>
    !placed ||
    regions.some((region) => region === '*' || (zones[region] ?? '').split(' ').some((area) => {
      const cut = area.indexOf('/');
      return zone.startsWith(area.slice(0, cut + 1)) && area.slice(cut + 1).split(',').includes(zone.slice(cut + 1));
    }));

  // pattern-from: the name of our own cookie.
  const kept = new RegExp(`(?:^|; )${cookie}=1-([01]{3}|x)-([01])(?:;|$)`).exec(document.cookie);
  let choice: string | null = kept && kept[1] !== 'x' ? kept[1] ?? null : null;
  let out = kept?.[2] === '1';
  /** The browser says it for its owner on every site. */
  const signal = navigator.globalPrivacyControl === true;
  const asks = facts.ask !== null && inside(facts.ask);

  const allows = (purpose: string): boolean => {
    if (choice !== null) return choice[purposes.indexOf(purpose)] === '1';
    // Nobody is asked while the banner is off, so nobody has allowed anything.
    return facts.ask !== null && !asks;
  };

  // ---- what waited for an answer
  const page = (() => {
    const clean = (address: string): string => {
      try {
        const url = new URL(address);
        const kept = [...url.searchParams].filter(([name]) => name.startsWith('utm_'));
        return url.origin + url.pathname + (kept.length ? `?${new URLSearchParams(kept)}` : '');
      } catch {
        return '';
      }
    };
    return { type: facts.page, url: clean(location.href), title: document.title, referrer: clean(document.referrer) };
  })();
  const events: any[] = [];
  const running = new Map<string, { frame: any; port: any }>();
  const publish = (name: string, data: Record<string, unknown> = {}): void => {
    const event = { id: `${Date.now()}-${events.length}`, name, timestamp: new Date().toISOString(), data: { page, ...data } };
    events.push(event);
    running.forEach(({ port }) => port?.postMessage(event));
  };
  const pixels = (): void => {
    facts.pixels.forEach(({ src, purposes: needs, sells }) => {
      const may = needs.every(allows) && !((out || signal) && (sells || needs.includes('marketing')));
      const now = running.get(src);
      if (!may) {
        now?.frame.remove();
        running.delete(src);
      } else if (!now) {
        const frame = document.createElement('iframe');
        const one: { frame: any; port: any } = { frame, port: null };
        frame.setAttribute('sandbox', 'allow-scripts');
        // Or its `document.referrer` is the whole address of the page, which `clean` keeps from it.
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.hidden = true;
        frame.tabIndex = -1;
        frame.setAttribute('aria-hidden', 'true');
        frame.addEventListener('load', () => {
          const { port1, port2 } = new MessageChannel();
          one.port = port1;
          // Its origin is nobody's, so it cannot be named here. It is told of events and of nothing else.
          frame.contentWindow.postMessage('events', '*', [port2]);
          events.forEach((event) => port1.postMessage(event));
        }, { once: true });
        frame.src = src;
        running.set(src, one);
        document.body.append(frame);
      }
    });
  };

  /** What opens other sites, each with the attributes that were taken off it. */
  const embeds = new Map<any, readonly (readonly [string, string])[]>();
  const embed = (frame: any, addresses: readonly (readonly [string, string])[], may = allows('marketing')): void => {
    if (may) {
      if (!addresses.some(([name]) => name === 'srcdoc')) frame.removeAttribute('srcdoc');
      addresses.forEach(([name, value]) => {
        if (frame.getAttribute(name) !== value) frame.setAttribute(name, value);
      });
      return;
    }
    // Only this one kind can say what is missing.
    if (['OBJECT', 'EMBED', 'FRAME'].includes(frame.tagName)) {
      addresses.forEach(([name]) => frame.removeAttribute(name));
      return;
    }
    const text = document.createElement('div');
    const link = document.createElement('a');
    text.append(`${words.embed} `, link);
    link.textContent = words['embed.open'];
    link.setAttribute('href', '#cookie-preferences');
    link.setAttribute('target', '_parent');
    link.setAttribute('style', 'color:inherit');
    text.setAttribute('style', 'display:grid;place-content:center;gap:.5em;min-height:90vh;text-align:center;font:16px/1.4 system-ui,sans-serif;color:#303030;background:#f1f1f1');
    frame.setAttribute('srcdoc', text.outerHTML);
    frame.removeAttribute('src');
  };
  /** Held to be safe, and of this store after all: the browser reads the address, so nothing is guessed. */
  const isOwn = ([name, value]: readonly [string, string]): boolean => {
    if (name === 'srcdoc') return false;
    try {
      return new URL(value, document.baseURI || location.href).origin === location.origin;
    } catch {
      return false;
    }
  };
  const HELD = ['src', 'srcdoc', 'data'];
  const held = HELD.map((name) => `[data-df-${name}]`).join();
  const collect = (from: any): void => {
    const found = [...(from.matches?.(held) ? [from] : []), ...(from.querySelectorAll?.(held) ?? [])];
    found.forEach((frame) => {
      const addresses = HELD.flatMap((name) => {
        const value = frame.getAttribute(`data-df-${name}`);
        frame.removeAttribute(`data-df-${name}`);
        return value === null ? [] : [[name, value] as const];
      });
      if (addresses.every(isOwn)) return embed(frame, addresses, true);
      embeds.set(frame, addresses);
      embed(frame, addresses);
    });
  };

  // ---- remembering
  const listeners: (() => void)[] = [];
  const settle = (): void => {
    document.cookie = `${cookie}=1-${choice ?? 'x'}-${out ? 1 : 0}; path=/; max-age=31536000; samesite=lax${secure ? '; secure' : ''}`;
    pixels();
    embeds.forEach((addresses, frame) => (frame.isConnected ? embed(frame, addresses) : embeds.delete(frame)));
    listeners.forEach((listener) => listener());
    document.dispatchEvent(new CustomEvent('customerprivacychange'));
  };

  // ---- the banner and the choices, where no theme can restyle or cover them
  const make = (tag: string, text = '', set: Record<string, string> = {}): any => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    Object.entries(set).forEach(([name, value]) => element.setAttribute(name, value));
    return element;
  };
  const button = (text: string, act: () => void, main = false): any => {
    const element = make('button', text, { type: 'button', ...(main ? { class: 'main' } : {}) });
    element.addEventListener('click', act);
    return element;
  };
  let open: () => void = () => undefined;

  if (facts.ask !== null) {
    const host = make('div', '', { id: 'df-privacy-banner' });
    const root = host.attachShadow({ mode: 'open' });
    const style = make('style');
    style.nonce = own;
    style.textContent =
      ':host{all:initial}*{box-sizing:border-box}[hidden]{display:none!important}' +
      '.bar,dialog{--ground:#fff;--ink:#202223;--line:#8c9196;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--ground);border:1px solid var(--line)}' +
      '.dark{--ground:#1a1c1d;--ink:#f3f3f3;--line:#8c9196}' +
      '.bar{position:fixed;z-index:2147483000;inset:auto 0 0 0;padding:20px;max-height:80vh;overflow:auto;border-width:1px 0 0}' +
      '.bar.bottom-left,.bar.bottom-right{inset:auto 16px 16px;border-width:1px;border-radius:12px;max-width:420px}.bar.bottom-right{margin-inline-start:auto}' +
      '.bar.bottom .in{display:flex;flex-wrap:wrap;gap:16px 32px;align-items:center;justify-content:space-between;max-width:1200px;margin:auto}.bar.bottom .say{flex:1 1 320px}' +
      'h2{font-size:17px;line-height:1.3;margin:0 0 6px}p{margin:0}a{color:inherit}.act{display:flex;flex-wrap:wrap;gap:8px}.say+.act{margin-top:16px}.bar.bottom .act{margin-top:0}' +
      'button{font:inherit;font-weight:600;min-height:44px;padding:8px 16px;border:1px solid var(--ink);border-radius:8px;background:var(--ground);color:var(--ink);cursor:pointer}button.main{background:var(--ink);color:var(--ground)}' +
      'button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #2c6ecb;outline-offset:2px}' +
      'dialog{width:min(520px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;border-radius:12px;padding:24px}dialog::backdrop{background:rgba(0,0,0,.5)}' +
      'label{display:grid;grid-template-columns:20px 1fr;gap:2px 12px;padding:12px 0;border-top:1px solid var(--line)}label input{width:18px;height:18px;margin:3px 0 0}label b{font-weight:600}label span{grid-column:2}dialog p+label{margin-top:16px}dialog .act{margin-top:16px}';

    const answer = (next: string): void => {
      choice = next;
      bar.hidden = true;
      if (dialog.open) dialog.close();
      settle();
    };
    const scheme = facts.scheme === 'dark' ? ' dark' : '';
    const bar = make('section', '', { class: `bar ${facts.position}${scheme}`, 'aria-labelledby': 'bar-title' });
    const within = make('div', '', { class: 'in' });
    const say = make('div', '', { class: 'say' });
    const line = make('p', words.text);
    if (facts.policy) line.append(' ', make('a', words.policy, { href: facts.policy }));
    say.append(make('h2', words.title, { id: 'bar-title' }), line);
    const act = make('div', '', { class: 'act' });
    act.append(
      button(words.manage!, () => open()),
      button(words.decline!, () => answer('000'), true),
      button(words.accept!, () => answer('111'), true),
    );
    within.append(say, act);
    bar.append(within);

    const dialog = make('dialog', '', { class: scheme.trim(), 'aria-labelledby': 'choices-title' });
    const boxes = purposes.map((purpose) => {
      const box = make('input', '', { type: 'checkbox', name: purpose });
      const label = make('label');
      label.append(box, make('b', words[purpose]), make('span', words[`${purpose}.help`]));
      return { box, label };
    });
    const always = make('label');
    always.append(
      make('input', '', { type: 'checkbox', checked: '', disabled: '' }),
      make('b', words.necessary),
      make('span', words['necessary.help']),
    );
    const done = make('div', '', { class: 'act' });
    done.append(
      button(words.save!, () => answer(boxes.map(({ box }) => (box.checked ? '1' : '0')).join('')), true),
      button(words.decline!, () => answer('000')),
      button(words.accept!, () => answer('111')),
      button(words.close!, () => dialog.close()),
    );
    dialog.append(make('h2', words.choices, { id: 'choices-title' }), make('p', words.text), always, ...boxes.map(({ label }) => label), done);
    root.append(style, bar, dialog);
    open = () => {
      boxes.forEach(({ box }, index) => { box.checked = choice?.[index] === '1'; });
      if (!dialog.open) dialog.showModal();
    };
    bar.hidden = !asks || choice !== null;
    // First in the page, so the first Tab reaches it.
    document.body.prepend(host);
    const asked = (): void => {
      if (location.hash !== '#cookie-preferences') return;
      history.replaceState(history.state, '', location.pathname + location.search);
      open();
    };
    window.addEventListener('hashchange', asked);
    asked();
  }

  // ---- the ways back to an answer, at the end of the page
  const outHere = facts.out !== null && (inside(facts.out.regions) || out);
  if (asks || outHere) {
    const links = make('nav', '', { 'aria-label': words.links! });
    links.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:center;padding:16px;font-size:14px';
    const link = (text: string, href: string): void => {
      const element = make('a', text, { href });
      element.style.cssText = 'color:inherit;text-decoration:underline';
      links.append(element);
    };
    if (asks) link(words.choices!, '#cookie-preferences');
    if (outHere) link(words['out.link']!, facts.out!.url);
    document.body.append(links);
  }

  const form = document.querySelector('[data-df-opt-out]');
  if (form) {
    const said = form.querySelector('p');
    const own = form.dataset;
    const button = make('button', '', { type: 'button', class: 'button btn' });
    const show = (): void => {
      said.textContent = signal ? words['out.signal'] : out ? own.done : '';
      button.textContent = out ? own.undo : own.do;
    };
    button.addEventListener('click', () => {
      out = !out;
      settle();
    });
    listeners.push(show);
    show();
    // A signal is the browser's to take back, not this page's.
    if (!signal) said.after(button);
  }

  // ---- start
  collect(document.documentElement);
  if (facts.ask !== null) {
    new MutationObserver((changes: any[]) =>
      changes.forEach(({ addedNodes }) => addedNodes.forEach(collect)),
    ).observe(document.documentElement, { childList: true, subtree: true });
  }
  pixels();
  publish('page_viewed');
  const viewed: Record<string, string> = { product: 'product_viewed', collection: 'collection_viewed', article: 'article_viewed' };
  if (viewed[facts.page]) publish(viewed[facts.page]!);
  if (facts.page === 'search') {
    const query = new URLSearchParams(location.search).get('q');
    if (query) publish('search_submitted', { query });
  }
  document.addEventListener('submit', (event: any) => {
    // Which form, and never what was typed in it.
    publish('form_submitted', { form: event.target.elements?.form_type?.value ?? null });
  }, true);

  /** For a theme that loads something of its own and wants to ask first. */
  window.customerPrivacy = Object.freeze({
    allows,
    optedOut: () => out || signal,
    open: () => open(),
  });
  document.dispatchEvent(new CustomEvent('customerprivacychange'));
}

const SCRIPT = `(function(){var own=document.currentScript&&document.currentScript.nonce||"";(${browserSide.toString()})(${JSON.stringify(REGION_ZONES)})})();`;
/** The nonce of the tag that loads this file; see the wrapper above. */
declare const own: string;

export const VISITOR_SCRIPT = {
  body: SCRIPT,
  path: `/platform/visitor-privacy.js?v=${createHash('sha256').update(SCRIPT).digest('hex').slice(0, 16)}`,
} as const;

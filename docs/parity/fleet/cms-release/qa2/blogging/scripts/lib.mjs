// QA round 2 · lib.mjs — browser helpers. Every context is temporary and closed by run().
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire('/Users/isk/ISK/www/PROJECTS/AI/WORK/MARC/scrape/');
const pw = require('playwright-core');
export const Q = '/private/tmp/claude-501/s/268579897983/scratchpad/qa2b';
export const WEB = process.env.QWEB ?? 'http://localhost:6221', API = 'http://127.0.0.1:6121';
export const site = (h, p = '/') => `http://${h}.localhost:6121${p}`;
export const log = (...a) => console.log(...a);
export async function run(fn, { engine = 'chromium', state, save, viewport = { width: 1280, height: 900 }, ...ctx } = {}) {
  const b = await pw[engine].launch({ headless: true });
  const file = state && `${Q}/${state}.json`;
  const c = await b.newContext({ viewport, ...ctx, ...(file && existsSync(file) ? { storageState: file } : {}) });
  const p = await c.newPage(); watch(p);
  try { await fn(p, c, b); if (save) await c.storageState({ path: `${Q}/${save}.json` }); }
  catch (e) { log('!! ERR', e.message.slice(0, 900)); await p.screenshot({ path: `${Q}/shots/err.png` }).catch(() => {}); process.exitCode = 1; }
  finally { await b.close(); }
}
export function watch(p) {
  p.on('pageerror', (e) => log('  [pageerror]', e.message.slice(0, 200)));
  p.on('console', (m) => m.type() === 'error' && log('  [console]', m.text().slice(0, 220)));
  p.on('response', (r) => r.status() >= 400 && log('  [http]', r.status(), r.request().method(), r.url().slice(0, 160)));
}
export const shot = (p, n, full = false) => p.screenshot({ path: `${Q}/shots/${n}.png`, fullPage: full });
export const text = (p, sel = 'main') => p.locator(sel).first().innerText();
export async function get(url, o = {}) { const r = await fetch(url, { redirect: 'manual', ...o }); return { status: r.status, loc: r.headers.get('location'), type: r.headers.get('content-type'), body: await r.text() }; }
export const H = 'crumb-crust-maya-s-bakery-sdn7', A = `${WEB}/store/${H}`;
export const ctx = { state: process.env.QSTATE ?? 'j1', save: process.env.QSTATE ?? 'j1', ignoreHTTPSErrors: true, timezoneId: 'America/New_York', locale: 'en-US' };
/** Visible text without the options of any select. */
export const body = (p, sel = 'main') => p.locator(sel).first().evaluate((e) => { const c = e.cloneNode(true); return e.innerText.replace([...e.querySelectorAll('select')].map(() => '').join(''), '') && (() => { let t = e.innerText; for (const s of e.querySelectorAll('select')) t = t.replace([...s.options].map((o) => o.text).join('\n'), `[${s.selectedOptions[0]?.text}]`); return t; })(); });
export const mail = async () => JSON.parse((await get(API + '/2026-01/dev/mail?limit=50')).body).data.messages;
export const ed = (p) => p.locator('[contenteditable=true]').first();
export const html = (p) => ed(p).evaluate((e) => e.innerHTML);
export async function save(p) { await p.getByRole('button', { name: /^(Save|Enregistrer)$/ }).first().click(); await p.waitForTimeout(1800); }

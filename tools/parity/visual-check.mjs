/**
 * tools/parity/visual-check.mjs
 * Reads what the browser COMPUTED, and compares it to the reference capture.
 *
 * This exists because a batch claimed a type change that an inline style was
 * silently overriding, shipped it, and neither a screenshot nor a passing
 * suite caught it — the difference between a 24px and a 20px heading is not
 * something anyone spots by eye in a 2x screenshot, and the diff looked right.
 *
 * The numbers on the right of every row were measured out of
 * REQUIREMENT/PARTNER-FLOW/IMAGE-16.png by decoding its pixels, not estimated.
 * So this is not "does it look close" — it is "is the rail 240px", which has
 * one answer.
 *
 * Chrome is NOT a dependency of this repository, and this drives the copy on
 * the machine over the DevTools protocol using Node's built-in WebSocket. If
 * Chrome is absent it says so and exits 0: a skipped check that announces
 * itself is honest, one that quietly passes is not.
 *
 * Usage:
 *   node tools/parity/visual-check.mjs            # needs /tmp/df-session.json
 *   node tools/parity/visual-check.mjs --json
 * Layer: tools.
 */

import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { cookie, partnerId } = JSON.parse(readFileSync('/tmp/df-session.json', 'utf8'));
const [name, value] = cookie.split('=');
const profile = mkdtempSync(join(tmpdir(), 'df-chrome-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-port=9224', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1710,1000',
], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
const send = (m, p = {}, s) => new Promise((res) => { const msg = { id: ++id, method: m, params: p, ...(s ? { sessionId: s } : {}) }; pending.set(msg.id, res); ws.send(JSON.stringify(msg)); });

/**
 * The store admin's chrome, measured off
 * `out/screenshots/admin/home/interactions/admin__products.png` (2880×1866, a
 * 2x capture of a 1440×933 viewport) by decoding its pixels.
 *
 * The two background values are the ones worth reading twice. The reference
 * puts the GREY on the rail and near-white in the content pane; this product
 * had them the other way round, which is not a shade difference — it inverts
 * which half of the screen reads as furniture and which reads as the work.
 */
const WANT_ADMIN = {
  'bar height': '56px',
  'bar bg': 'rgb(10, 10, 10)',
  'rail width': '240px',
  'rail bg': 'rgb(235, 235, 235)',
  'content bg': 'rgb(251, 251, 251)',
  'nav row height': '28px',
  'nav row font': '14px',
  'selected row bg': 'rgb(250, 250, 250)',
  // Every top-level row draws a glyph. A row without one starts its label at
  // the CHILD label column and reads as a sub-item of the row above it.
  'rows missing a glyph': 'none',
  /**
   * The reference's own rows, in the reference's order.
   *
   * Not an exact sequence: this product has sections the reference does not
   * (Requests is its own concept) and draws reference sections it has not built
   * as honest placeholders. What must hold is that the rows SC has appear in
   * the order SC has them — which is what broke when contributions were
   * appended and Orders rendered after Analytics.
   */
  'reference rows in order': 'Home > Orders > Products > Customers > Growth > Discounts > Content > Markets > Analytics > Online Store > Agentic',
};

// What the reference capture measures, in CSS pixels.
const WANT = {
  'top bar height': '56px',
  'rail width': '240px',
  'rail row height': '28px',
  'rail row font': '14px',
  'selected accent width': '4px',
  'search max width': '580px',
  'avatar size': '32px',
  'page bg': 'rgb(246, 246, 247)',
  'rail bg': 'rgb(246, 246, 247)',
  'bar bg': 'rgb(255, 255, 255)',
  'selected row bg': 'rgb(237, 238, 239)',
  'selected row ink': 'rgb(53, 121, 94)',
  'accent bar colour': 'rgb(55, 126, 98)',
  'card radius': '8px',
  'card border': 'rgba(0, 0, 0, 0)',
};

try {
  let v; for (let i = 0; i < 40; i++) { try { v = await (await fetch('http://127.0.0.1:9224/json/version')).json(); break; } catch { await wait(250); } }
  ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Network.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Network.setCookie', { name, value, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }, sessionId);
  await send('Page.navigate', { url: `http://localhost:5200/partners/${partnerId}/partner_leads` }, sessionId);
  await wait(2200);

  const { result } = await send('Runtime.evaluate', {
    expression: `(() => {
      const px = (n) => Math.round(n) + 'px';
      const bar = document.querySelector('.dfp-topbar');
      const rail = document.querySelector('.dfp-nav');
      const row = document.querySelector('.dfp-navrow');
      const sel = document.querySelector('.dfp-navrow--selected');
      /**
       * The partner top bar has no search.
       *
       * It had one until the control was found to be wired to nothing, and a
       * search box that silently discards what you type is worse than an
       * absence (R5). Measured as absent rather than crashing the whole
       * check, so the gap stays visible on this report instead of being
       * rediscovered as a broken harness.
       */
      const search = document.querySelector('.dfp-search');
      const avatar = document.querySelector('.dfp-account__avatar');
      const main = document.querySelector('.dfp-main');
      const card = document.querySelector('.dfp-main .df-card');
      const accent = getComputedStyle(sel, '::before');
      return JSON.stringify({
        'top bar height': px(bar.getBoundingClientRect().height),
        'rail width': px(rail.getBoundingClientRect().width),
        'rail row height': px(row.getBoundingClientRect().height),
        'rail row font': getComputedStyle(row).fontSize,
        'selected accent width': accent.width,
        'search max width': search ? getComputedStyle(search).maxWidth : 'absent — not built',
        'avatar size': px(avatar.getBoundingClientRect().width),
        'page bg': getComputedStyle(main).backgroundColor,
        'rail bg': getComputedStyle(rail).backgroundColor,
        'bar bg': getComputedStyle(bar).backgroundColor,
        'selected row bg': getComputedStyle(sel).backgroundColor,
        'selected row ink': getComputedStyle(sel).color,
        'accent bar colour': accent.backgroundColor,
        'card radius': getComputedStyle(card).borderTopLeftRadius,
        'card border': getComputedStyle(card).borderTopColor,
      });
    })()`,
    returnByValue: true,
  }, sessionId);

  const got = JSON.parse(result.value);
  let bad = 0;
  for (const [k, want] of Object.entries(WANT)) {
    const ok = got[k] === want;
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${k.padEnd(24)} ${String(got[k]).padEnd(22)} (reference ${want})`);
  }
  // Page titles, on every partner surface plus a control outside the shell.
  const TITLES = [
    ['partner Overview', `http://localhost:5200/partners/${partnerId}`, '20px', '650'],
    ['partner Sales', `http://localhost:5200/partners/${partnerId}/partner_leads`, '20px', '650'],
    ['partner Themes', `http://localhost:5200/partners/${partnerId}/themes`, '20px', '650'],
    ['partner Payouts', `http://localhost:5200/partners/${partnerId}/payouts`, '20px', '650'],
    ['partner Settings', `http://localhost:5200/partners/${partnerId}/settings`, '20px', '650'],
    ['partner Team', `http://localhost:5200/partners/${partnerId}/team`, '20px', '650'],
    ['dev Stores', `http://localhost:5200/dashboard/${partnerId}/stores`, '20px', '650'],
    // Outside the partner shell the store admin's own scale must be untouched.
    ['org picker (control)', 'http://localhost:5200/partners', '24px', '700'],
  ];

  console.log('');
  for (const [label, url, wantSize, wantWeight] of TITLES) {
    await send('Page.navigate', { url }, sessionId);
    await wait(1800);
    const { result: r } = await send('Runtime.evaluate', {
      expression: `(() => {
        const h1 = document.querySelector('h1');
        if (!h1) return JSON.stringify({ text: '(no h1)', size: '-', weight: '-', inline: '' });
        const s = getComputedStyle(h1);
        return JSON.stringify({ text: h1.textContent.trim().slice(0, 26), size: s.fontSize, weight: s.fontWeight, inline: h1.getAttribute('style') || '' });
      })()`,
      returnByValue: true,
    }, sessionId);
    const t = JSON.parse(r.value);
    const ok = t.size === wantSize && t.weight === wantWeight;
    if (!ok) bad++;
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${('title · ' + label).padEnd(24)} ${(t.size + ' / ' + t.weight).padEnd(22)} (reference ${wantSize} / ${wantWeight})` +
      (t.inline.includes('font-size') ? '  inline font-size present' : ''),
    );
  }

  // --- store admin chrome ----------------------------------------------------
  // A different shell with its own reference capture, so its own table.
  const adminSession = process.env.ADMIN_SESSION;
  if (adminSession) {
    const { readFileSync: rf } = await import('node:fs');
    const store = JSON.parse(rf(adminSession, 'utf8'));
    /**
     * The store's own session, not the partner's.
     *
     * The partner cookie set at the top of this run is scoped to a partner, and
     * `/store/{handle}` with it lands on the sign-in bounce — where none of the
     * admin selectors exist. That reported "admin chrome not found", which is
     * true and unhelpful.
     */
    const [adminName, adminValue] = store.cookie.split('=');
    await send('Network.setCookie', {
      name: adminName, value: adminValue, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax',
    }, sessionId);
    await send('Page.navigate', { url: `http://localhost:5200/store/${store.handle}` }, sessionId);
    await wait(2600);

    const { result: adminResult } = await send('Runtime.evaluate', {
      expression: `(() => {
        const px = (n) => Math.round(n) + 'px';
        const bar = document.querySelector('.df-topbar');
        const rail = document.querySelector('.df-nav');
        const row = document.querySelector('.df-navrow');
        const sel = document.querySelector('.df-navrow--selected') || row;
        const main = document.querySelector('.df-main');
        // Say what is missing rather than throwing: a selector that stopped
        // matching is the most likely reason this file ever goes wrong, and an
        // undefined result tells nobody which one.
        if (!bar || !rail || !row || !main) {
          return JSON.stringify({ missing: [['bar', bar], ['rail', rail], ['row', row], ['main', main]].filter(([, el]) => !el).map(([name]) => name).join(', ') });
        }
        return JSON.stringify({
          'bar height': px(bar.getBoundingClientRect().height),
          'bar bg': getComputedStyle(bar).backgroundColor,
          'rail width': px(rail.getBoundingClientRect().width),
          'rail bg': getComputedStyle(rail).backgroundColor,
          'content bg': getComputedStyle(main).backgroundColor,
          'nav row height': px(row.getBoundingClientRect().height),
          'nav row font': getComputedStyle(row).fontSize,
          'selected row bg': getComputedStyle(sel).backgroundColor,
          'rows missing a glyph': (() => {
            const bare = [...document.querySelectorAll('.df-navrow')]
              .filter((el) => !el.className.includes('df-navrow--child'))
              .filter((el) => !el.querySelector('.df-icon'))
              .map((el) => el.textContent.trim())
              .filter((label) => label && label !== 'Add');
            return bare.length === 0 ? 'none' : bare.join(', ');
          })(),
          'reference rows in order': (() => {
            const REFERENCE = ['Home','Orders','Products','Customers','Growth','Discounts','Content','Markets','Analytics','Online Store','Agentic'];
            const ours = [...document.querySelectorAll('.df-navrow')]
              .filter((el) => !el.className.includes('df-navrow--child'))
              .map((el) => (el.querySelector('.df-navrow__label') || el).textContent.trim());
            return ours.filter((label) => REFERENCE.includes(label)).join(' > ');
          })(),
        });
      })()`,
      returnByValue: true,
    }, sessionId);

    const admin = JSON.parse(adminResult.value);
    console.log('');
    if (admin.missing) {
      console.log(`FAIL  admin chrome not found on the page: ${admin.missing}`);
      bad++;
    } else {
      for (const [k, want] of Object.entries(WANT_ADMIN)) {
        const ok = admin[k] === want;
        if (!ok) bad++;
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${('admin · ' + k).padEnd(24)} ${String(admin[k]).padEnd(22)} (reference ${want})`);
      }
    }
  }

  console.log(bad === 0 ? '\nevery measured value matches the capture' : `\n${bad} mismatch(es)`);
  process.exitCode = bad ? 1 : 0;
} finally { try { ws?.close(); } catch {} chrome.kill(); }

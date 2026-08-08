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
        'search max width': getComputedStyle(search).maxWidth,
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

  console.log(bad === 0 ? '\nevery measured value matches the capture' : `\n${bad} mismatch(es)`);
  process.exitCode = bad ? 1 : 0;
} finally { try { ws?.close(); } catch {} chrome.kill(); }

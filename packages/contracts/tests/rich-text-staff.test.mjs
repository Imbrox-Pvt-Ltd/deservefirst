/**
 * Contracts · tests/rich-text-staff.test.mjs
 * The `staffContent` profile: what it adds, and everything it still refuses.
 *
 * The first test matters most. The profile exists so that colour and video can
 * be stored for staff WITHOUT anybody else's input being held to a looser rule,
 * so the default profile is pinned to removing every one of these.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { sanitiseRichText } from '../dist/rich-text.js';
import { imageStyleFor, readImageLayout, videoEmbedFrom } from '../dist/rich-text-staff.js';

const staff = (input) => sanitiseRichText(input, 'staffContent').html;
const VIDEO = 'https://www.youtube.com/embed/dQw4w9WgXcQ';

test('the default profile still strips colour, alignment and every iframe', () => {
  const input =
    '<p style="text-align: center">A</p><span style="color: #ff0000">B</span>' +
    `<iframe src="${VIDEO}"></iframe>`;
  for (const result of [sanitiseRichText(input), sanitiseRichText(input, 'default')]) {
    assert.equal(result.html, '<p>A</p><span>B</span>');
    assert.deepEqual(result.removed, ['iframe', 'style']);
  }
});

test('colour and alignment are kept, rebuilt in one spelling', () => {
  assert.equal(
    staff('<p style="TEXT-ALIGN:Center;color:rgb(255, 0, 10)">A</p>'),
    '<p style="color: #ff000a; text-align: center">A</p>',
  );
  assert.equal(
    staff('<span style="background-color:#FA0">A</span>'),
    '<span style="background-color: #ffaa00">A</span>',
  );
});

test('no other property and no other value gets through', () => {
  for (const css of [
    'color: url(https://evil.test/x)',
    'color: var(--x)',
    'color: expression(alert(1))',
    'color: red',
    'color: rgb(300,0,0)',
    'color: #ff',
    'color: #fff !important',
    'c\\6f lor: #ffffff',
    'color: \\75 rl(x)',
    'color: #fff/**/',
    'co/**/lor: #fff',
    'background: #fff url(https://evil.test/x)',
    'background-image: url(https://evil.test/x)',
    'position: fixed',
    'text-align: start',
    'color&#58; #ffffff',
    'color',
  ]) {
    const result = sanitiseRichText(`<p style="${css}">A</p>`, 'staffContent');
    assert.equal(result.html, '<p>A</p>', css);
    assert.ok(result.removed.includes('style'), css);
  }
});

test('a good declaration survives a bad neighbour without carrying it along', () => {
  assert.equal(
    staff('<p style="position:fixed;color:#000000;background:url(x)">A</p>'),
    '<p style="color: #000000">A</p>',
  );
});

test('a known video is rebuilt with fixed restrictions', () => {
  const html = staff(
    `<iframe src="https://youtube.com/embed/dQw4w9WgXcQ?autoplay=1&amp;start=30" srcdoc="<script>x</script>"` +
      ` name="top" onload="x()" sandbox="allow-top-navigation" allow="camera" width="640" height="360" title="Tour">fallback</iframe>`,
  );
  assert.equal(
    html,
    `<iframe src="${VIDEO}?start=30" title="Tour" width="640" height="360" loading="lazy"` +
      ' referrerpolicy="strict-origin-when-cross-origin"' +
      ' sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" allowfullscreen=""></iframe>',
  );
  assert.match(staff('<iframe src="https://player.vimeo.com/video/76979871?h=8272103f6e"></iframe>'), /h=8272103f6e"/);
  assert.match(staff('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>'), /youtube-nocookie/);
});

test('an iframe that only resembles a video host is dropped with its content', () => {
  for (const src of [
    'http://www.youtube.com/embed/dQw4w9WgXcQ',
    '//www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com.evil.test/embed/dQw4w9WgXcQ',
    'https://evil-youtube.com/embed/dQw4w9WgXcQ',
    'https://wwwXyoutube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com@evil.test/embed/dQw4w9WgXcQ',
    'https://user:pass@www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com:8443/embed/dQw4w9WgXcQ',
    'https://www.youtube.com\\@evil.test/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/redirect?q=https://evil.test',
    'https://www.youtube.com/embed/../redirect',
    'https://www.youtube.com/embed/dQw4w9WgXcQ/../../x',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/76979871',
    'https://player.vimeo.com.evil.test/video/76979871',
    'javascript:alert(1)',
    '&#106;avascript:alert(1)',
    'https&colon;//www.youtube.com/embed/dQw4w9WgXcQ',
    'data:text/html,x',
    '',
  ]) {
    const result = sanitiseRichText(`<p>a</p><iframe src="${src}">payload</iframe><p>b</p>`, 'staffContent');
    assert.equal(result.html, '<p>a</p><p>b</p>', src);
    assert.ok(result.removed.includes('iframe'), src);
  }
});

test('nested and malformed frames cannot smuggle anything through', () => {
  const nested = staff(`<iframe src="${VIDEO}"><iframe src="https://evil.test"></iframe><script>x</script></iframe>`);
  assert.ok(!/evil|script>|x</.test(nested), nested);
  assert.equal((nested.match(/<iframe/g) ?? []).length, 1);

  const unclosed = staff(`<p>a</p><iframe src="${VIDEO}"><script>alert(1)</script>`);
  assert.ok(!unclosed.includes('alert'), unclosed);
  assert.ok(unclosed.endsWith('</iframe>'), unclosed);

  // A second src is the one a naive reader might use; a browser uses the first.
  assert.equal(staff(`<iframe src="https://evil.test" src="${VIDEO}"></iframe>`), '');

  const title = staff(`<iframe src="${VIDEO}" title='"><script>alert(1)</script>'></iframe>`);
  assert.ok(!title.includes('<script'), title);
});

test('everything the default profile refuses is still refused', () => {
  assert.equal(staff('<p onclick="x()">a</p><script>x</script>'), '<p>a</p>');
  for (const href of [
    'javascript:alert(1)', 'java\tscript:alert(1)', 'java&#9;script:alert(1)',
    'javascript&colon;alert(1)', '&#106;avascript:alert(1)', '&#x6a;avascript:alert(1)',
    'data:text/html,x', '//evil.test', '&#99999999999;',
  ]) {
    assert.ok(!staff(`<a href="${href}">x</a>`).includes('href='), href);
  }
  // A named reference that spells a slash is kept as text, not decoded to a host.
  assert.ok(staff('<a href="&sol;&sol;evil.test">x</a>').includes('&amp;sol;'));
});

test('a character reference is not escaped a second time', () => {
  const input = '<p>Fish &amp; chips&nbsp;&lt;3</p><a href="/s?a=1&amp;b=2" title="A &amp; B">x</a>';
  assert.equal(staff(input), input);
  assert.equal(staff('<p>A & B</p>'), '<p>A &amp; B</p>');
});

test('a second pass changes nothing', () => {
  for (const input of [
    '<p style="color:rgb(1,2,3);text-align:right">A & B</p>',
    `<iframe src="${VIDEO}?start=9" title="A & 'B'"></iframe>`,
    '<table><tbody><tr><td style="background-color:#eee" colspan="2">x</td></tr></tbody></table>',
  ]) {
    const once = staff(input);
    assert.equal(staff(once), once);
    assert.deepEqual(sanitiseRichText(once, 'staffContent').removed, []);
  }
});

test('the addresses people actually paste become an embed', () => {
  assert.equal(videoEmbedFrom('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s'), `${VIDEO}?start=30`);
  assert.equal(videoEmbedFrom('https://youtu.be/dQw4w9WgXcQ?si=abc'), VIDEO);
  assert.equal(videoEmbedFrom('https://www.youtube.com/shorts/dQw4w9WgXcQ'), VIDEO);
  assert.equal(videoEmbedFrom('https://vimeo.com/76979871'), 'https://player.vimeo.com/video/76979871');
  assert.equal(videoEmbedFrom(`<iframe width="1" src="${VIDEO}"></iframe>`), VIDEO);
  for (const no of ['https://evil.test/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'hello', '']) {
    assert.equal(videoEmbedFrom(no), null, no);
  }
});

// --- heading 1 and image layout ----------------------------------------------

test('a first-level heading is for staff; the default profile still unwraps it', () => {
  assert.equal(staff('<h1 onclick="x()">A</h1>'), '<h1>A</h1>');
  const plain = sanitiseRichText('<h1>A</h1>');
  assert.equal(plain.html, 'A');
  assert.deepEqual(plain.removed, ['h1']);
});

test('the default profile still strips every image style', () => {
  const result = sanitiseRichText('<img src="/a.png" style="float: left; margin: 10px">');
  assert.equal(result.html, '<img src="/a.png">');
  assert.deepEqual(result.removed, ['style']);
});

const img = (css) => sanitiseRichText(`<img src="/a.png" style="${css}">`, 'staffContent');

test('image layout is rebuilt in one spelling, and a second pass changes nothing', () => {
  for (const [css, kept] of [
    ['FLOAT:Left;margin:10px', 'float: left; margin: 10px'],
    ['display:block;margin-left:auto;margin-right:auto', 'display: block; margin: 0 auto'],
    ['margin: 4px 8px 4px 8px', 'margin: 4px 8px'],
    ['margin: 1px 2px 3px', 'margin: 1px 2px 3px'],
    ['margin: 1px 2px 3px 4px', 'margin: 1px 2px 3px 4px'],
    ['float: right; display: block', 'float: right'],
  ]) {
    const once = img(css);
    assert.equal(once.html, `<img src="/a.png" style="${kept}">`, css);
    assert.deepEqual(once.removed, [], css);
    assert.equal(staff(once.html), once.html, css);
  }
});

test('no other image property or value gets through', () => {
  for (const css of [
    'position: fixed', 'position:absolute;top:0;left:0', 'width: 100vw', 'height: 9999px', 'z-index: 99',
    'margin: -10px', 'margin-top: -999px', 'margin: 201px', 'margin: 9999px', 'margin: 10em', 'margin: 5%',
    'margin: calc(1px)', 'margin: var(--x)', 'margin: 1px 2px 3px 4px 5px', 'margin: 10px !important',
    'margin: 1\\30 px', 'margin: 10px/**/', 'mar\\67 in: 10px', 'margin-inline: 10px', 'margin: 1e2px',
    'float: inline-start', 'float: left !important', 'float: url(x)', 'display: none', 'display: flex',
    'background: url(https://evil.test/x)', 'content: url(https://evil.test/x)', 'color: #ffffff',
    'text-align: center', 'transform: scale(99)', 'margin&#58; 10px', 'margin',
  ]) {
    const result = img(css);
    assert.equal(result.html, '<img src="/a.png">', css);
    assert.ok(result.removed.includes('style'), css);
  }
  // And layout belongs to pictures: text cannot float over the page around it.
  assert.equal(staff('<p style="float: left; margin: 10px; display: block">A</p>'), '<p>A</p>');
});

test('every layout the editor can set survives the save and reads back as it was set', () => {
  for (const align of [null, 'left', 'center', 'right']) {
    for (const wrap of align === 'left' || align === 'right' ? [false, true] : [false]) {
      for (const spacing of [0, 12, 200]) {
        const layout = { align, wrap, spacing };
        const css = imageStyleFor(layout);
        const stored = css === '' ? '<img src="/a.png">' : `<img src="/a.png" style="${css}">`;
        assert.equal(staff(stored), stored);
        assert.deepEqual(readImageLayout(css), layout, css);
      }
    }
  }
});

test('a picture keeps its caption', () => {
  const body = '<figure><img src="/a.jpg" alt="Loom"><figcaption>The loom, <em>1902</em></figcaption></figure>';
  assert.match(staff(body), /<figure><img[^>]*><figcaption>The loom, <em>1902<\/em><\/figcaption><\/figure>/);
  assert.doesNotMatch(sanitiseRichText(body).html, /<fig/, 'a visitor’s comment has none');
});

const FILE = 'https://shop.test/files/s1/files/0000-tour.mp4?v=ab';
const PLAYER = `<video src="${FILE}" title="Tour" controls="" preload="metadata" playsinline="" style="max-width: 100%; height: auto"></video>`;

test('a video file becomes a player with controls that never plays by itself', () => {
  const html = staff(
    `<video src="${FILE}" poster="/files/s1/files/cover.jpg" autoplay loop muted onplay="x()" style="position:fixed" title="Tour" width="1280" height="720">old browser</video>`,
  );
  assert.equal(
    html,
    `<video src="${FILE}" poster="/files/s1/files/cover.jpg" title="Tour" width="1280" height="720" controls="" preload="metadata" playsinline="" style="max-width: 100%; height: auto; aspect-ratio: 1280 / 720"></video>`,
  );
  assert.equal(staff(html), html, 'saving again changes nothing');
  assert.equal(staff(`<video controls title="Tour"><source src="${FILE}" type="video/mp4"><p>No player</p></video>`), PLAYER);
});

test('a video anybody else writes is still taken out', () => {
  const result = sanitiseRichText(`<p>a</p>${PLAYER}`);
  assert.equal(result.html, '<p>a</p>');
  assert.deepEqual(result.removed, ['video']);
});

test('a video with an address that could run or hide something is no video', () => {
  for (const src of ['javascript:alert(1)', 'java\tscript:alert(1)', '&#106;avascript:alert(1)', 'data:video/mp4;base64,AA', 'blob:https://x/1', '//evil.test/a.mp4', 'mailto:a@b.co', '#a', '']) {
    const result = sanitiseRichText(`<p>a</p><video src="${src}"></video>`, 'staffContent');
    assert.equal(result.html, '<p>a</p>', src);
    assert.deepEqual(result.removed, ['video'], src);
  }
  assert.doesNotMatch(staff(`<video src="${FILE}" poster="javascript:alert(1)"></video>`), /poster/);
  assert.doesNotMatch(staff(`<video src="${FILE}" title='"><script>alert(1)</script>'></video>`), /<script/);
  assert.doesNotMatch(staff(`<video src="${FILE}"><script>alert(1)</script></video>`), /alert/);
  assert.equal(staff(`<video src="${FILE}" title="Tour"><p>After</p>`), `${PLAYER}<p>After</p>`, 'an unclosed one does not swallow the post');
});

test('many videos that are never closed are read in one pass', () => {
  const started = Date.now();
  staff(`<video src="${FILE}">`.repeat(40_000));
  staff('<video><source'.repeat(80_000));
  staff(`${'<video>'.repeat(200_000)}</video>`);
  assert.ok(Date.now() - started < 4000);
});

/**
 * Contracts · tests/rich-text.test.mjs
 * The body a merchant types, and everything a shopper's browser must not run.
 *
 * The theme renders `{{ page.content }}` unescaped — matching the reference,
 * and the reason this file exists. Before it, a `<script>` typed into the page
 * editor was stored verbatim and served to every visitor of that storefront:
 * stored XSS reachable by anyone holding `content.manage`, which an agency can
 * be granted.
 *
 * The corpus below is deliberately adversarial. Each case is a technique that
 * defeats a sanitiser somebody wrote in a hurry: entity-encoded schemes,
 * control characters inside `javascript:`, `>` inside a quoted attribute,
 * comments hiding a tag, an unclosed tag swallowing the page, and payloads that
 * only appear once an outer tag is unwrapped.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { sanitiseRichText, isRichTextClean } from '../dist/rich-text.js';

const clean = (input) => sanitiseRichText(input).html;

test('ordinary formatting survives untouched', () => {
  const input =
    '<p>Our <strong>story</strong> began in <em>1998</em>.</p>' +
    '<ul><li>One</li><li>Two</li></ul>' +
    '<h2>Where to find us</h2>';
  assert.equal(clean(input), input);
  assert.equal(isRichTextClean(input), true);
});

test('a script tag and its contents are removed together', () => {
  /**
   * The content goes with the tag. Unwrapping `<script>` and keeping its body
   * emits the payload as text, which the next thing to concatenate it puts back
   * together.
   */
  const result = sanitiseRichText('<p>Hi</p><script>window.x=1</script><p>Bye</p>');
  assert.equal(result.html, '<p>Hi</p><p>Bye</p>');
  assert.ok(!result.html.includes('window.x'));
  assert.ok(result.removed.includes('script'));
});

test('event handlers are stripped from tags that are otherwise fine', () => {
  const result = sanitiseRichText('<img src="/a.png" alt="A" onerror="alert(1)">');
  assert.ok(!result.html.includes('onerror'));
  assert.ok(result.html.includes('src="/a.png"'));
  assert.ok(result.removed.includes('onerror'));
});

test('javascript: is refused however it is spelled', () => {
  const vectors = [
    '<a href="javascript:alert(1)">x</a>',
    '<a href="JaVaScRiPt:alert(1)">x</a>',
    // A tab inside the scheme: browsers strip it, naive checks do not.
    '<a href="java\tscript:alert(1)">x</a>',
    '<a href="java&#9;script:alert(1)">x</a>',
    // Entity-encoded colon.
    '<a href="javascript&colon;alert(1)">x</a>',
    '<a href="&#106;avascript:alert(1)">x</a>',
  ];
  for (const vector of vectors) {
    const html = clean(vector);
    assert.ok(!/javascript/i.test(html), `leaked: ${vector} → ${html}`);
    assert.ok(!html.includes('href='), `kept a refused href: ${vector} → ${html}`);
  }
});

test('data: and protocol-relative URLs are refused', () => {
  // A data: URL carries its own document, and `//evil.test` is absolute.
  assert.ok(!clean('<img src="data:image/svg+xml;base64,PHN2Zz4=">').includes('src='));
  assert.ok(!clean('<a href="//evil.test">x</a>').includes('href='));
  assert.ok(!clean('<a href="data:text/html,<script>alert(1)</script>">x</a>').includes('href='));
});

test('ordinary links and images keep working', () => {
  assert.ok(clean('<a href="https://example.test/x">x</a>').includes('href="https://example.test/x"'));
  assert.ok(clean('<a href="/pages/about">x</a>').includes('href="/pages/about"'));
  assert.ok(clean('<a href="mailto:hi@example.test">x</a>').includes('href="mailto:'));
  assert.ok(clean('<img src="/files/a.png" alt="A">').includes('alt="A"'));
});

test('a new tab gets rel=noopener', () => {
  // Without it the opened page can navigate the store through window.opener.
  const html = clean('<a href="https://example.test" target="_blank">x</a>');
  assert.match(html, /rel="noopener noreferrer"/);
});

test('a link as the text editor writes it is stored whole, for both profiles', () => {
  const link = '<p><a href="/pages/about" title="About us" target="_blank" rel="noopener noreferrer">Linked</a></p>';
  for (const profile of ['default', 'staffContent']) assert.equal(sanitiseRichText(link, profile).html, link);
});

test('a > inside a quoted attribute does not cut the tag in half', () => {
  /**
   * A regex that stops at the first `>` splits this tag, emits the remainder as
   * text, and hands an attacker a way to reassemble markup past the sanitiser.
   */
  const html = clean('<a href="/x" title="a > b">link</a>');
  // The tag survived whole, its href intact and the `>` kept as text in the
  // title — rather than the tag ending early and `b">link</a>` escaping as content.
  assert.ok(html.startsWith('<a '), html);
  assert.ok(html.includes('href="/x"'), html);
  assert.ok(html.includes('>link</a>'), html);
});

test('a comment cannot smuggle a tag past the parser', () => {
  const html = clean('<!-- <script>alert(1)</script> --><p>ok</p>');
  assert.equal(html, '<p>ok</p>');
});

test('unknown tags are unwrapped but their text is kept', () => {
  // A merchant's words are theirs even when the wrapper is not something we
  // render. Losing the text would look like the save dropped their content.
  assert.equal(clean('<marquee>Sale on now</marquee>'), 'Sale on now');
  assert.equal(clean('<custom-element>Hello</custom-element>'), 'Hello');
});

test('iframes, objects and svg go with their contents', () => {
  for (const tag of ['iframe', 'object', 'embed', 'svg', 'style', 'noscript']) {
    const html = clean(`<p>a</p><${tag}>payload</${tag}><p>b</p>`);
    assert.equal(html, '<p>a</p><p>b</p>', `${tag} leaked: ${html}`);
  }
});

test('an unclosed tag is closed rather than swallowing the page', () => {
  // Rendered into a theme, an unclosed div eats everything after it.
  assert.equal(clean('<p>Half a paste'), '<p>Half a paste</p>');
  assert.equal(clean('<div><p>x'), '<div><p>x</p></div>');
});

test('a stray closing tag closes nothing', () => {
  assert.equal(clean('</p>Text'), 'Text');
  assert.equal(clean('<p>a</p></div>'), '<p>a</p>');
});

test('text is escaped so it cannot become markup', () => {
  assert.equal(clean('5 < 6 & 7 > 2'), '5 &lt; 6 &amp; 7 &gt; 2');
  // A lone `<` a merchant typed is text, not a broken tag.
  assert.equal(clean('a < b'), 'a &lt; b');
});

test('sanitising twice changes nothing more', () => {
  /**
   * Not a nicety: the body is sanitised on every save, so a merchant who edits
   * a page twice must not watch their own content erode.
   */
  const messy = '<p>Hi <b onclick="x()">there</b></p><script>bad()</script><marquee>go</marquee>';
  const once = clean(messy);
  assert.equal(clean(once), once);
  assert.equal(isRichTextClean(once), true);
});

test('what was removed is reported, not silently dropped', () => {
  // A merchant whose tracking snippet vanished needs to be told why.
  const result = sanitiseRichText('<script>a</script><p onclick="b()">x</p>');
  assert.ok(result.removed.includes('script'));
  assert.ok(result.removed.includes('onclick'));
});

test('a character reference is kept as it is, however many times it is saved', () => {
  /**
   * What reaches this function is HTML, so `A & B` arrives as `A &amp; B`. This
   * used to escape that `&` again on every save: `&amp;amp;`, then
   * `&amp;amp;amp;`, printed on the storefront character for character.
   */
  const input = '<p>Fish &amp; chips&nbsp;&lt;3 &#8212; &#x2014;</p><a href="/s?a=1&amp;b=2" title="A &amp; B">x</a>';
  let html = input;
  for (let save = 0; save < 3; save += 1) html = clean(html);
  assert.equal(html, input);
  assert.equal(clean('<p>A & B</p>'), '<p>A &amp; B</p>');
  assert.equal(clean('<a href="/s?a=1&b=2">x</a>'), '<a href="/s?a=1&amp;b=2">x</a>');
});

test('an encoded tag stays text in both profiles, in every spelling', () => {
  const kept = [
    '&lt;script&gt;alert(1)&lt;/script&gt;',
    '&#60;script&#62;alert(1)&#60;/script&#62;',
    '&#060;script&#0062;',
    '&#x3c;script&#x3E;',
    '&#X3C;img src=x onerror=alert(1)&#X3E;',
    '&amp;lt;script&amp;gt;',
  ];
  // With no semicolon the `&` is escaped, so nobody has to guess where it ends.
  const spelled = [
    ['&ltscript&gtalert(1)', '&amp;ltscript&amp;gtalert(1)'],
    ['&#60script&#62', '&amp;#60script&amp;#62'],
    ['&#x3cscript&#x3e', '&amp;#x3cscript&amp;#x3e'],
    ['&#99999999999;', '&amp;#99999999999;'],
    ['&#;&#x;&;&', '&amp;#;&amp;#x;&amp;;&amp;'],
  ];
  for (const profile of ['default', 'staffContent']) {
    for (const [input, expected] of [...kept.map((text) => [text, text]), ...spelled]) {
      for (const [before, after] of [['', ''], ['<p>', '</p>'], ['<p title="', '"></p>']]) {
        const once = sanitiseRichText(before + input + after, profile).html;
        assert.equal(once, before + expected + after, `${profile}: ${input}`);
        assert.equal(sanitiseRichText(once, profile).html, once, `${profile} twice: ${input}`);
      }
    }
  }
});

test('a reference inside a real tag cannot finish, open or escape one', () => {
  for (const profile of ['default', 'staffContent']) {
    const run = (input) => sanitiseRichText(input, profile).html;
    assert.equal(run('<p title="a&quot; onclick=&quot;x()">b</p>'), '<p title="a&quot; onclick=&quot;x()">b</p>');
    assert.equal(run('<&#115;cript>x'), '&lt;&#115;cript&gt;x');
    assert.equal(run('&lt;<b>script</b>&gt;'), '&lt;<b>script</b>&gt;');
    for (const href of ['&#106;avascript:x', '&#106avascript:x', '&#x6a;avascript:x', 'java&Tab;script:x', '&#99999999999;']) {
      assert.ok(!run(`<a href="${href}">x</a>`).includes('href='), `${profile}: ${href}`);
    }
    // A reference that could spell a host is text in an address, not decoded.
    assert.match(run('<a href="&sol;&sol;evil.test">x</a>'), /href="&amp;sol;&amp;sol;evil\.test"/);
  }
});

test('a list may start later than 1, and only at a number', () => {
  assert.equal(sanitiseRichText('<ol start="3"><li>c</li></ol>').html, '<ol start="3"><li>c</li></ol>');
  for (const start of ['-1', '3"x', 'x', '', '99999999']) {
    assert.equal(sanitiseRichText(`<ol start='${start}'><li>c</li></ol>`).html, '<ol><li>c</li></ol>', start);
  }
  assert.equal(sanitiseRichText('<ul start="3"><li>c</li></ul>').html, '<ul><li>c</li></ul>');
});

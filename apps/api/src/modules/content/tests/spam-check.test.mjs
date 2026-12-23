/**
 * Content · tests/spam-check.test.mjs
 * What counts as spam, and above all what does not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CommentService } from '../../../../dist/modules/content/application/comment-service.js';
import { LocalSpamCheck } from '../../../../dist/modules/content/application/spam-check.js';
import { scoreComment } from '../../../../dist/modules/content/domain/index.js';

const judge = (body, over = {}) =>
  scoreComment({
    authorName: 'Ann', body, trapped: false, elapsedMs: 40_000,
    otherPostsWithText: 0, spamFromSender: 0, ...over,
  });
const rules = (verdict) => verdict.reasons.map((reason) => reason.rule);

const ORDINARY = {
  English: 'Lovely write-up. I washed mine at 40 degrees and it came out fine!',
  French: 'Merci pour cet article ! J’ai essayé la recette ce week-end, c’était délicieux.',
  Arabic: 'شكرا جزيلا على هذا المقال الرائع، لقد استفدت منه كثيرا.',
  Japanese: 'とても参考になりました。次の記事も楽しみにしています。',
  Hindi: 'बहुत अच्छा लेख है, धन्यवाद। क्या आप इसका दूसरा भाग भी लिखेंगे?',
  Russian: 'Спасибо за статью! Очень полезно, жду продолжения.',
  short: 'Thanks!',
  emoji: '👍👍',
};

test('ordinary comments score nothing, in any script', () => {
  for (const [name, body] of Object.entries(ORDINARY)) {
    assert.deepEqual(judge(body), { spam: false, score: 0, reasons: [] }, name);
  }
});

test('one link, a bare link and a long comment with sources are not spam', () => {
  assert.equal(judge('I wrote about this too: https://example.org/linen').spam, false);
  assert.equal(judge('https://example.org/linen').spam, false);
  assert.equal(judge('参考：https://example.org/a').spam, false);
  const long = 'I disagree with the second point, and here is why. '.repeat(90);
  assert.equal(judge(long).score, 0);
  const sources = Array.from({ length: 12 }, (_, n) => `https://example.org/${n}`).join(' ');
  assert.equal(judge(`${long.slice(0, 2000)} ${sources}`).spam, false);
});

test('no single habit of an honest visitor is enough', () => {
  for (const over of [
    { elapsedMs: 500 }, { otherPostsWithText: 9 }, { spamFromSender: 9 },
    { authorName: 'www.example.org' },
  ]) {
    assert.equal(judge(ORDINARY.English, over).spam, false, JSON.stringify(over));
  }
  // A busy shared address, and one link.
  assert.equal(judge('See https://example.org/x for more', { spamFromSender: 9 }).spam, false);
  // Topics that spam also talks about.
  for (const body of [
    'The specialist said cialis was the wrong thing to take with it.',
    'We went to the casino in Nice for the architecture. https://example.org/nice',
    'Le casino en ligne de mon oncle a fermé.',
    'Use <a href="https://example.org">text</a> for the link.',
  ]) {
    assert.equal(judge(body).spam, false, body);
  }
});

test('clear spam is caught, with every reason counted', () => {
  assert.deepEqual(rules(judge('ok', { trapped: true })), ['honeypot']);
  assert.equal(judge('ok', { trapped: true }).spam, true);

  const links = judge('http://a.test http://b.test http://c.test');
  assert.equal(links.spam, true);
  assert.deepEqual(links.reasons, [
    { rule: 'links', points: 2, count: 3 },
    { rule: 'onlyLinks', points: 3, count: 3 },
  ]);

  assert.equal(judge('Buy cheap viagra http://a.test').spam, true);
  assert.equal(judge('[url=http://a.test]online casino[/url]').spam, true);
  assert.equal(
    judge('Visit my page at http://a.test for the best prices', { otherPostsWithText: 3 }).spam,
    true,
  );
});

test('a hostile comment is scored quickly', () => {
  for (const body of ['<a '.repeat(1666), 'bitcoin '.repeat(625), 'telegram +1'.repeat(450), 'www.'.repeat(1250)]) {
    const start = performance.now();
    judge(body);
    assert.ok(performance.now() - start < 200, body.slice(0, 12));
  }
});

const QUIET = { otherPostsWithText: async () => 0, spamMarkedByStaff: async () => 0 };

function serviceWith(checker, policy = 'open') {
  const rows = [];
  const service = new CommentService(
    { insert: async (row) => void rows.push(row), recentFrom: async () => [] },
    { policyOf: async () => policy },
    { newId: () => 'c1', now: () => new Date(), recordTimeline: async () => {}, emit: async () => {} },
    checker,
  );
  const submit = (over = {}) =>
    service.submit({
      postId: 'p1', blogId: 'b1', authorName: 'Ann', authorEmail: 'a@b.co', body: 'Hello there',
      ipHash: 'h', userAgent: null, ...over,
    });
  return { submit, rows };
}

test('spam is stored as spam under either policy, and the rest follows the policy', async () => {
  for (const [policy, usual] of [['open', 'published'], ['moderated', 'pending']]) {
    const { submit, rows } = serviceWith(new LocalSpamCheck(QUIET), policy);
    assert.equal((await submit()).status, usual);
    const spam = await submit({ trapped: true });
    assert.equal(spam.status, 'spam');
    assert.equal(spam.publishedAt, null);
    assert.equal(rows.length, 2, 'kept, never dropped');
    assert.deepEqual(rows[1].spam.reasons, [{ rule: 'honeypot', points: 5, count: 1 }]);
  }
});

test('a checker that hangs or fails holds nobody up and accuses nobody', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const check of [() => new Promise(() => {}), async () => { throw new Error('down'); }]) {
    const { submit } = serviceWith({ check });
    const start = performance.now();
    const comment = await submit();
    assert.equal(comment.status, 'published');
    assert.equal(comment.spam, null);
    assert.ok(performance.now() - start < 1500);
  }
});

test('when history is unavailable the words are still judged', async (t) => {
  t.mock.method(console, 'error', () => {});
  const never = () => new Promise(() => {});
  const { submit } = serviceWith(
    new LocalSpamCheck({ otherPostsWithText: never, spamMarkedByStaff: never }, 20),
  );
  assert.equal((await submit({ trapped: true })).status, 'spam');
});

test('repeats are only looked up for text long enough to be somebody’s own', async () => {
  const asked = [];
  const checker = new LocalSpamCheck({
    ...QUIET,
    otherPostsWithText: async (body) => (asked.push(body), 1),
  });
  const { submit } = serviceWith(checker);
  await submit({ body: 'Great post, thanks!' });
  assert.equal(asked.length, 0);
  await submit({ body: 'x'.repeat(40) });
  assert.equal(asked.length, 1);
});

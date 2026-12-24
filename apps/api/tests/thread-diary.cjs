/**
 * apps/api · tests/thread-diary.cjs
 * Loaded into an API before it starts: its render threads write down whose page
 * they were given and how it ended, one line each, in the file `THREAD_DIARY`.
 * Layer: tests.
 */
const { appendFileSync } = require('node:fs');
const { isMainThread, parentPort, threadId } = require('node:worker_threads');

if (!isMainThread && parentPort && process.env.THREAD_DIARY) {
  const say = (...words) => appendFileSync(process.env.THREAD_DIARY, `${threadId} ${words.join(' ')}\n`);
  const { on, postMessage } = parentPort;
  parentPort.on = function heard(event, listener) {
    if (event !== 'message') return on.call(this, event, listener);
    return on.call(this, event, (job) => {
      if (job?.storeId) say('begins', job.storeId, job.path);
      listener(job);
    });
  };
  parentPort.postMessage = function said(message, ...rest) {
    if (message?.type === 'outcome') say('ends', message.outcome.kind);
    if (message?.type === 'failed') say('ends', 'failed');
    return postMessage.call(this, message, ...rest);
  };
}

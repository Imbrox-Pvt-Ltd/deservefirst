/**
 * API · render-thread.ts
 * One render thread: the platform, asked for nothing but pages.
 *
 * It composes the same platform `main.ts` does and answers with the same
 * handler, so a page is the same page wherever it is rendered. It listens on no
 * port and starts no job. `storefront/infrastructure/render-pool.ts` runs it,
 * one job at a time, and stops it when a theme will not end.
 * Layer: transport.
 */

import { parentPort } from 'node:worker_threads';

import { bootstrap } from './composition-root';
import type { ThreadJob } from './storefront/api';
import { LARGEST_PAGE, RenderAbandoned } from './storefront/application';
import { surfaceKey } from './storefront/domain';
import type { RenderThreadMessage } from './storefront/infrastructure';

async function start(): Promise<void> {
  const port = parentPort;
  if (!port) throw new Error('render-thread.ts runs as a thread, started by the API.');
  const say = (message: RenderThreadMessage) => port.postMessage(message);

  let entered = '';
  const platform = await bootstrap({
    renderWatch: {
      entering: (template) => {
        entered = template;
        say({ type: 'entering', template });
      },
    },
  });

  /** What each store looked like the last time this thread rendered it. */
  const seen = new Map<string, string>();

  port.on('message', (job: ThreadJob) => {
    void (async () => {
      entered = job.path;
      if (job.kind === 'install-check' || job.kind === 'publish-check') {
        const response = await platform.checkTheme(job);
        port.postMessage(
          { type: 'outcome', outcome: { kind: 'done', response } } satisfies RenderThreadMessage,
          // Handed over rather than copied: a theme can be a hundred megabytes.
          'theme' in response ? [response.theme.bytes] : [],
        );
        return;
      }
      const state = `${job.epoch}|${job.themeVersion}|${surfaceKey(job.surface)}`;
      if (seen.get(job.storeId) !== state) {
        // It changed on the thread that answers requests, and nothing told
        // this one. Whatever is remembered here is from before.
        await platform.forgetForRendering(job.storeId);
        seen.set(job.storeId, state);
      }
      const response = await platform.storefront.renderJob(job);
      say({
        type: 'outcome',
        outcome:
          typeof response.body === 'string' && response.body.length > LARGEST_PAGE
            ? { kind: 'limited', reason: 'size', template: entered, where: null }
            : { kind: 'done', response },
      });
    })().catch((error: Error) => {
      if (error instanceof RenderAbandoned) {
        say({
          type: 'outcome',
          outcome: { kind: 'limited', reason: error.reason, template: error.template, where: error.where },
        });
        return;
      }
      say({ type: 'failed', name: error.name, message: error.message });
    });
  });

  say({ type: 'ready' });
}

start().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[storefront] a render thread could not start', error);
  process.exit(1);
});

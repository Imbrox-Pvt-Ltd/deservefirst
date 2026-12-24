/**
 * Storefront · api/render-isolation.ts
 * Rendering a theme on another thread, and what a visitor gets when it fails.
 *
 * A theme is a stranger's program. The engine's own limit is checked between
 * template nodes, so it does nothing inside one: comparing two nested lists can
 * run for years, and while it runs no other store is answered. Only stopping
 * the thread stops that, which is why a page is rendered on a thread that can
 * be stopped, and never on the one that answers requests.
 *
 * This file is the requesting side: what is sent, what is kept for a bad day,
 * and the answer when the render was cut off. The threads themselves are
 * `infrastructure/render-pool.ts`.
 * Layer: api.
 */

import { randomUUID } from 'node:crypto';

import { renderLimitPage } from '../application';
import {
  RenderGuard,
  cacheKeyFor,
  fullCacheKey,
  matchRoute,
  substitute,
  surfaceKey,
  varyKey,
  type LocaleRoute,
  type RenderProblem,
  type RenderProblemReason,
  type StorefrontSurface,
} from '../domain';
import type { CachedPage, PageCache } from './storefront-ports';
import type { StorefrontRequestInput, StorefrontResponse } from './storefront.handler';

/** One render, as plain data: it crosses to another thread. */
export interface RenderJob {
  readonly kind: 'page' | 'recommendations' | 'variant' | 'suggest';
  readonly storeId: string;
  /** Which theme and which state of the store it must be rendered from. */
  readonly themeVersion: string;
  /** A private store: its password page, and nothing it publishes. */
  readonly closed: boolean;
  readonly passwordMessage: string | null;
  readonly passwordSet: boolean;
  /** A private store, shown to somebody who typed its password. */
  readonly visited: boolean;
  readonly surface: StorefrontSurface;
  /** Moves whenever the store changes, so a thread knows to read it again. */
  readonly epoch: number;
  readonly preview: 'theme' | 'content' | null;
  readonly input: StorefrontRequestInput;
  readonly path: string;
  readonly formState?: Record<string, unknown>;
  readonly route?: LocaleRoute;
  readonly variantId?: string;
}

/** A check of a whole theme, before it is stored or before visitors see it. */
export type ThemeCheckJob = {
  readonly storeId: string;
  /** What to name if it is stopped before any file was reached. */
  readonly path: string;
  readonly limitMs: number;
} & (
  | { readonly kind: 'install-check'; readonly archive: Uint8Array }
  | {
      readonly kind: 'publish-check';
      readonly files: readonly { readonly path: string; readonly contents: string }[];
      readonly theme: { readonly id: string; readonly versionRef: string };
      readonly whole: boolean;
    }
);

/** Anything that runs a stranger's theme, and so runs on a thread. */
export type ThreadJob = RenderJob | ThemeCheckJob;

export type RenderOutcome<T = StorefrontResponse> =
  | { readonly kind: 'done'; readonly response: T }
  | {
      /** The theme used more than it may. */
      readonly kind: 'limited';
      readonly reason: RenderProblemReason;
      readonly template: string;
      readonly where: string | null;
    }
  /** Nothing the theme did: every thread was taken, or the database was slow. */
  | { readonly kind: 'busy' };

/** The threads. Null from `render` means there are none, so render here. */
export interface RenderThreads {
  render(job: RenderJob, gone?: AbortSignal): Promise<RenderOutcome> | null;
}

/** Told what a render is doing, on the thread that does it. */
export interface RenderWatch {
  /** About to render this file. */
  entering(template: string): void;
}

/** What the answer to a cut-off render needs from the store. */
export interface JobContext {
  locale(): Promise<string>;
  /** Whether what a page showed at this moment may still be shown to anybody. */
  stillPublic(since: Date): Promise<boolean>;
}

/** How long a page may stand in for one that cannot be rendered. */
const LAST_GOOD_MS = 24 * 60 * 60 * 1000;

export class RenderIsolation {
  constructor(
    private readonly threads: RenderThreads,
    /** Pages for a bad day. Its own cache, because the other one forgets on every publish. */
    private readonly lastGood: PageCache,
    private readonly guard: RenderGuard = new RenderGuard(),
  ) {}

  problemsOf(storeId: string): readonly RenderProblem[] {
    return this.guard.problemsOf(storeId);
  }

  /**
   * The store's content changed, so an older page may show what was withdrawn.
   *
   * Every page, though a crowd that arrives now would be served faster by the
   * old ones. Whether a page itself is still public can be asked; whether its
   * lists and menus still name something hidden or deleted since cannot, unless
   * each page records all it shows. What is withdrawn must disappear at once.
   */
  forgetPages(storeId: string): Promise<void> {
    return this.lastGood.invalidateStore(storeId);
  }

  forgetAllPages(): Promise<void> {
    return this.lastGood.invalidateAll();
  }

  /** Null when there are no threads: a test or a command renders where it is. */
  async render(job: RenderJob, context: JobContext): Promise<StorefrontResponse | null> {
    const key = guardKeyOf(job);
    const resting = this.guard.resting(key);
    if (resting) return this.refuse(job, context, resting, this.guard.secondsLeft(key));

    // Taken before the page is made, so one overtaken by a change is filed
    // where nobody looks rather than under what came after it.
    const generation = this.generationOf(job);
    const since = Date.now();
    // The signal stays here: a job is plain data, and only the queue asks for it.
    const { gone, ...input } = job.input;
    const pending = this.threads.render({ ...job, input }, gone);
    if (pending === null) return null;
    const outcome = await pending;

    if (outcome.kind === 'done') {
      this.guard.passed(key);
      await this.keep(job, outcome.response, generation, since);
      return outcome.response;
    }
    if (outcome.kind === 'busy') {
      if (gone?.aborted) return { status: 503, headers: { 'cache-control': 'no-store' }, body: '', cacheKey: null };
      return this.refuse(job, context, null, 5);
    }

    const problem = {
      storeId: job.storeId,
      versionRef: job.themeVersion,
      template: outcome.template,
      where: outcome.where,
      reason: outcome.reason,
    };
    // Unsaved edits change without a new version, so they are never rested:
    // the next keystroke may be the fix.
    if (job.input.designMode !== true) this.guard.strike(key, problem);
    // eslint-disable-next-line no-console
    console.warn(
      `[storefront] ${outcome.template} of store ${job.storeId} was stopped (${outcome.reason})` +
        (outcome.where ? ` in ${outcome.where}` : ''),
    );
    return this.refuse(job, context, { ...problem, at: Date.now() }, 30);
  }

  private async refuse(
    job: RenderJob,
    context: JobContext,
    problem: RenderProblem | null,
    retryAfter: number,
  ): Promise<StorefrontResponse> {
    const kept = (await this.lastGoodFor(job, context)) ?? null;
    if (kept) return kept;

    // A fragment is spliced into a page that already works; it gets no page.
    const fragment = job.kind !== 'page';
    return {
      status: 503,
      headers: {
        'content-type': fragment ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8',
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
        'retry-after': String(retryAfter),
      },
      body: fragment
        ? ''
        : renderLimitPage({
            locale: await context.locale(),
            // Only somebody holding a preview link is shown the template.
            problem: job.preview === 'theme' ? problem : null,
          }),
      cacheKey: null,
    };
  }

  /**
   * Whether this render may be kept, or answered from what was kept.
   *
   * Never a preview, a form somebody filled in, or a private store's page.
   */
  private standsAlone(job: RenderJob): boolean {
    return (
      job.kind === 'page' &&
      job.preview === null &&
      !job.formState &&
      !job.closed &&
      !job.visited
    );
  }

  private generationOf(job: RenderJob): string {
    return `${this.lastGood.epochFor(job.storeId)}!${surfaceKey(job.surface)}`;
  }

  private async keep(
    job: RenderJob,
    response: StorefrontResponse,
    generation: string,
    since: number,
  ): Promise<void> {
    if (!this.standsAlone(job) || job.input.hasSession) return;
    if (response.status !== 200 || response.cacheKey === null) return;
    if (typeof response.body !== 'string') return;

    // Swapped for a random marker for the reason the page cache does it: two
    // visitors must never be given the same nonce.
    const marker = response.nonce ? `df-nonce-${randomUUID()}` : null;
    const swap = (value: string) =>
      marker && response.nonce ? substitute(value, response.nonce, marker) : value;
    const expiresAt = since + LAST_GOOD_MS;
    const path = job.input.path.split('?')[0] ?? '/';

    await this.lastGood.set(fullCacheKey(job.storeId, generation, response.cacheKey), {
      status: 200,
      headers: Object.fromEntries(
        Object.entries(response.headers).map(([name, value]) => [name, swap(value)]),
      ),
      body: swap(response.body),
      noncePlaceholder: marker,
      expiresAt,
    });
    await this.lastGood.set(varyKey(job.storeId, generation, path), {
      status: 200,
      headers: {},
      body: JSON.stringify(response.cacheVary ?? []),
      noncePlaceholder: null,
      expiresAt,
    });
  }

  private async lastGoodFor(
    job: RenderJob,
    context: JobContext,
  ): Promise<StorefrontResponse | null> {
    if (!this.standsAlone(job)) return null;
    const generation = this.generationOf(job);
    const path = job.input.path.split('?')[0] ?? '/';
    const vary = await this.lastGood.get(varyKey(job.storeId, generation, path));
    if (!vary) return null;
    const page = await this.lastGood.get(
      fullCacheKey(
        job.storeId,
        generation,
        cacheKeyFor(path, job.input.query, JSON.parse(vary.body) as string[]),
      ),
    );
    if (!page || !(await context.stillPublic(new Date(page.expiresAt - LAST_GOOD_MS)))) return null;
    // Something was written while that was being asked.
    if (this.generationOf(job) !== generation) return null;
    return again(page);
  }
}

/** A kept page, with a nonce nobody has seen before. */
function again(page: CachedPage): StorefrontResponse {
  const { noncePlaceholder: marker } = page;
  const nonce = marker ? randomUUID().replace(/-/g, '') : null;
  const swap = (value: string) => (marker && nonce ? substitute(value, marker, nonce) : value);
  return {
    status: page.status,
    headers: {
      ...Object.fromEntries(Object.entries(page.headers).map(([name, value]) => [name, swap(value)])),
      'cache-control': 'no-store',
      'x-page': 'last good copy',
    },
    body: swap(page.body),
    cacheKey: null,
    nonce,
  };
}

/** One template of one version of one store's theme. */
function guardKeyOf(job: RenderJob): string {
  const what = job.kind === 'page' ? (job.closed ? 'password' : matchRoute(job.path).pageType) : job.kind;
  return `${job.storeId}|${job.themeVersion}|${what}`;
}

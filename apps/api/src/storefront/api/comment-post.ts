/**
 * Storefront · api/comment-post.ts
 * A visitor posting a comment to `/blogs/{blog}/{post}/comments`.
 *
 * The order is the defence, as it is for every other storefront form: the
 * budget, then admission (origin and honeypot), then the post, then the
 * fields, then the write. The parts of the handler this needs are passed in, so
 * rendering, languages and the limiter are the storefront's own and not copies.
 * Layer: api.
 */

import { COMMENT_LIMITS } from '../../modules/content/contracts';
import { shopperMessage } from '../application/shopper-messages';
import {
  admitSubmission,
  commentFieldsOf,
  formStateFor,
  validateSubmission,
  type ArticleRow,
} from '../domain';
import type { StorefrontRequestInput, StorefrontResponse } from './storefront.handler';
import type { StorefrontComments } from './storefront-ports';

export interface CommentPostSteps {
  readonly comments: StorefrontComments | undefined;
  readonly limit?: () => Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  /** The live post this URL names, or null for a draft, a scheduled one or none. */
  readonly article: () => Promise<ArticleRow | null>;
  readonly locale: string;
  readonly host: string;
  readonly refuse: (status: number, key: string, headers?: Record<string, string>) => Promise<StorefrontResponse>;
  /** The article page itself, optionally carrying what went wrong. */
  readonly render: (formState?: Record<string, unknown>) => Promise<StorefrontResponse>;
  /** Back to the article after a post that worked. */
  readonly done: () => StorefrontResponse;
}

const FIELDS = ['author', 'email', 'body'] as const;
const LIMIT_OF = {
  author: COMMENT_LIMITS.authorName,
  email: COMMENT_LIMITS.authorEmail,
  body: COMMENT_LIMITS.body,
} as const;

export async function postComment(
  input: StorefrontRequestInput,
  steps: CommentPostSteps,
): Promise<StorefrontResponse> {
  if (steps.limit) {
    const decision = await steps.limit();
    if (!decision.allowed) {
      return steps.refuse(429, 'storefront.error.tooMany', {
        'retry-after': String(Math.max(1, decision.retryAfterSeconds)),
        'cache-control': 'no-store',
      });
    }
  }

  const fields = commentFieldsOf(input.form ?? {});
  const say = (key: string, values?: Record<string, string | number>) =>
    shopperMessage(steps.locale, `storefront.comment.${key}`, values);

  const failWith = async (errors: readonly { field: string; message: string }[]) => {
    const state = formStateFor(
      'new_comment',
      { author: fields.author ?? '', email: fields.email ?? '', body: fields.body ?? '' },
      errors,
    );
    return asFailure(
      await steps.render({
        ...state,
        errors: {
          messages: state.errors?.messages ?? {},
          translatedFields: Object.fromEntries(
            errors.map(({ field }) => [field, say(`field.${field}`)]),
          ),
        },
      }),
    );
  };

  const admitted = admitSubmission({
    // The URL says what this is, so a hand-built form need not repeat it.
    formType: 'new_comment',
    fields,
    origin: input.origin ?? null,
    host: steps.host,
    hasSession: false,
    tokenValid: false,
  });
  if (!admitted.ok) {
    // Answered exactly like a success, so a bot learns nothing.
    if (admitted.reason === 'honeypot') return steps.done();
    return failWith([{ field: 'form', message: say('refused') }]);
  }

  const article = await steps.article();
  if (!article) return uncached(await steps.render());

  const refused = new Set(validateSubmission('new_comment', fields).map((error) => error.field));
  const errors = FIELDS.flatMap((field) => {
    const value = (fields[field] ?? '').trim();
    if (value.length > LIMIT_OF[field]) {
      return [{ field, message: say('tooLong', { max: LIMIT_OF[field] }) }];
    }
    if (!refused.has(field)) return [];
    return [{ field, message: say(value === '' ? `${field}.required` : `${field}.invalid`) }];
  });
  if (errors.length > 0) return failWith(errors);

  try {
    const accepted = await steps.comments?.submit({
      postId: article.id,
      blogId: article.blogId,
      authorName: fields.author ?? '',
      authorEmail: fields.email ?? '',
      body: fields.body ?? '',
      clientIp: input.clientIp ?? null,
      userAgent: input.userAgent ?? null,
    });
    if (!accepted) return failWith([{ field: 'form', message: say('closed') }]);
  } catch (error) {
    // Logged for us, and never shown: the message may name a table.
    // eslint-disable-next-line no-console
    console.error('[storefront] a comment could not be stored', error);
    return failWith([{ field: 'form', message: say('failed') }]);
  }

  return steps.done();
}

function uncached(page: StorefrontResponse): StorefrontResponse {
  return { ...page, headers: { ...page.headers, 'cache-control': 'no-store' }, cacheKey: null };
}

/** 422 for the page that carries the errors; a 404 or a redirect stays itself. */
function asFailure(page: StorefrontResponse): StorefrontResponse {
  if (page.status === 200) return uncached({ ...page, status: 422 });
  if (page.status >= 300 && page.status < 400) return uncached({ ...page, status: 303 });
  return uncached(page);
}

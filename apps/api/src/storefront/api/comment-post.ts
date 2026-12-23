/**
 * Storefront · api/comment-post.ts
 * A visitor posting a comment to `/blogs/{blog}/{post}/comments`.
 *
 * The order is the defence, as it is for every other storefront form:
 * admission (origin and honeypot), then the post, then the fields, then the
 * visitor's budget, then the write. The parts of the handler this needs are passed in, so
 * rendering, languages and the limiter are the storefront's own and not copies.
 * Layer: api.
 */

import { COMMENT_LIMITS } from '../../modules/content/contracts';
import { shopperMessage } from '../application/shopper-messages';
import {
  admitSubmission,
  commentFieldsOf,
  elapsedSince,
  formStateFor,
  RENDERED_AT_FIELD,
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
  const fields = commentFieldsOf(input.form ?? {});
  const say = (key: string, values?: Record<string, string | number>) =>
    shopperMessage(steps.locale, `storefront.comment.${key}`, values);

  const failWith = async (errors: readonly { field: string; message: string }[], status = 422) => {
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
      status,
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
  /**
   * A filled honeypot is kept, in Spam, rather than thrown away: browsers fill
   * hidden fields too, and a moderator can rescue what they can see. Whatever
   * happens next is answered exactly like a success, so a bot learns nothing.
   */
  const trapped = !admitted.ok && admitted.reason === 'honeypot';
  if (!admitted.ok && !trapped) {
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
  if (errors.length > 0) return trapped ? steps.done() : failWith(errors);

  // After the fields, so correcting a mistake never uses up the budget.
  if (steps.limit) {
    const decision = await steps.limit();
    if (!decision.allowed) {
      // On the post, with the comment still in the box: it was not stored.
      const page = await failWith(
        [{ field: 'form', message: shopperMessage(steps.locale, 'storefront.error.tooMany') }],
        429,
      );
      return {
        ...page,
        headers: { ...page.headers, 'retry-after': String(Math.max(1, decision.retryAfterSeconds)) },
      };
    }
  }

  try {
    const accepted = await steps.comments?.submit({
      postId: article.id,
      blogId: article.blogId,
      authorName: fields.author ?? '',
      authorEmail: fields.email ?? '',
      body: fields.body ?? '',
      clientIp: input.clientIp ?? null,
      userAgent: input.userAgent ?? null,
      trapped,
      elapsedMs: elapsedSince(fields[RENDERED_AT_FIELD], Date.now()),
    });
    if (!accepted && !trapped) return failWith([{ field: 'form', message: say('closed') }]);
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

/** The failure's status for the page that carries it; a 404 or a redirect stays itself. */
function asFailure(page: StorefrontResponse, status: number): StorefrontResponse {
  if (page.status === 200) return uncached({ ...page, status });
  if (page.status >= 300 && page.status < 400) return uncached({ ...page, status: 303 });
  return uncached(page);
}

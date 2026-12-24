/**
 * Storefront · engine/tags/structure.ts
 * paginate, form, section and sections.
 *
 * These are the tags that change what the body of a template sees or where the
 * markup comes from, and each of them exists because the alternative is worse:
 *
 *   paginate — a theme slicing a collection itself gets the offset wrong on the
 *              last page and the URLs wrong on all of them.
 *   form     — a theme writing its own `<form>` writes its own action and its
 *              own CSRF handling, which is a security control per theme.
 *   section  — the unit a merchant reorders; a theme cannot know at author time
 *              which sections a page has.
 * Layer: engine.
 */

import { RENDERED_AT_FIELD } from '../../domain/comment-form';
import { HONEYPOT_FIELD } from '../../domain/form-submission';
import { LARGEST_PAGE, pageReader, withAnswer, type ListPage } from '../../domain/paged-lists';
import { attributes, escapeHtml } from '../markup';
import { asLiteral, parseTagArgs, type BlockOpening, type TagDefinition } from './types';

/**
 * `{% paginate collection.products by 12 %}`.
 *
 * The tag slices the list and builds the `paginate` object the body reads. It
 * takes the page number from the request rather than from the template, so a
 * theme cannot paginate to a page the URL disagrees with — which would make the
 * back button show different products from the link that produced it.
 */
const paginateTag: TagDefinition = {
  name: 'paginate',
  kind: 'block',
  open: async (args, context): Promise<BlockOpening> => {
    /**
     * `<expression> by <size>` — `by` is the reference product's spelling.
     *
     * The size may be a NUMBER or a VARIABLE. It used to accept `\d+` only, so
     * `{% paginate collection.products by product_limit %}` — which is what the
     * reference theme actually writes, because the page size is a section
     * setting — did not match at all. The whole argument was then evaluated as
     * one expression, `"collection.products by product_limit"`, which resolves
     * to nothing: the body iterated an empty list and the page rendered no
     * products, with no error anywhere.
     */
    const { positional, named } = parseTagArgs(args);
    let text = positional[0] ?? '';
    let window = named.window_size;
    // Written without its comma, the option belongs to the words before it.
    const option = text === '' ? args.search(/\swindow_size\s*:/) : -1;
    if (option !== -1) {
      text = args.slice(0, option).trim();
      window = args.slice(args.indexOf(':', option) + 1).split(',')[0]!.trim();
    }
    const words = text.split(/\s+/);
    const by = words.length > 2 && words.at(-2) === 'by' ? words.at(-1)! : null;
    const expression = by === null ? text : text.slice(0, text.lastIndexOf('by', text.length - by.length - 1)).trim();

    /**
     * Defaulted rather than refused when the size resolves to nothing.
     *
     * A theme whose setting is unset should show a page of products, not zero
     * of them — and zero would be indistinguishable from an empty collection.
     */
    const declaredSize = by !== null ? resolveSize(by, context) : null;
    const pageSize = declaredSize && declaredSize > 0 ? declaredSize : 20;

    const requested = Number(context.get('request.page') ?? 1);
    const asked = Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 1);

    const steps = stepsOf(expression, context);
    const { items, total, currentPage, size } = await pageShown(steps, pageSize, asked, context);
    const offset = (currentPage - 1) * size;

    const basePath = String(context.get('request.path') ?? '/');
    const paginate = buildPaginate({ currentPage, currentOffset: offset, items: total, pageSize: size, basePath, windowSize: windowOf(window, context) });
    context.render.listShown?.(currentPage <= Number(paginate.pages));

    return {
      scope: {
        // The body iterates the SAME name it was given, now holding one page.
        ...(await shadowed(steps, items, context)),
        paginate,
      },
    };
  },
};

/**
 * `metaobjects['recipe'].values` and `metaobjects[type].values` as the names
 * they lead through. Anything that is not a path is left as one name.
 */
function stepsOf(expression: string, context: { get(path: string): unknown }): readonly string[] {
  const step = /\.([\w-]+\??)|\[\s*(?:'([^']*)'|"([^"]*)"|([\w.-]+))\s*\]/y;
  const root = /^[\w-]+/.exec(expression)?.[0];
  if (root === undefined) return [expression];
  const steps = [root];
  step.lastIndex = root.length;
  while (step.lastIndex < expression.length) {
    const found = step.exec(expression);
    if (!found) return [expression];
    const [, name, single, double, held] = found;
    steps.push(name ?? single ?? double ?? (/^\d+$/.test(held!) ? held! : String(context.get(held!) ?? '')));
  }
  return steps;
}

/**
 * What those names hold, waiting at every step.
 *
 * The engine's own reader answers at once, so it finds nothing behind an object
 * that is itself being fetched: `blogs.news.articles` was an empty list.
 */
async function valueAt([root = '', ...steps]: readonly string[], context: { get(path: string): unknown }): Promise<unknown> {
  let held = await context.get(root);
  for (const step of steps) {
    if (held === null || typeof held !== 'object' || !Object.hasOwn(held, step)) return undefined;
    held = await (held as Record<string, unknown>)[step];
  }
  return held;
}

interface PageShown extends ListPage {
  readonly currentPage: number;
  readonly size: number;
}

/**
 * The page asked for. One past the end is empty, as on the reference: showing the
 * last page there would be one page at any number of addresses. The theme says
 * so with its own words for an empty list, and `paginate` leads back.
 *
 * A list that can be read a page at a time is. Any other is loaded and sliced.
 */
async function pageShown(
  steps: readonly string[],
  pageSize: number,
  asked: number,
  context: { get(path: string): unknown },
): Promise<PageShown> {
  const read = steps.length > 1 ? pageReader(await valueAt(steps.slice(0, -1), context), steps.at(-1)!) : undefined;
  if (read) {
    const size = Math.min(Math.floor(pageSize) || 1, LARGEST_PAGE);
    const at = (page: number) => read({ limit: size, offset: (page - 1) * size });
    // An offset is a number a visitor typed, and a database has a largest one.
    const first = Math.min(asked, 1_000_000);
    return { ...(await at(first)), currentPage: first, size };
  }

  // Awaited: `article.comments` is a loader's promise, and an unawaited one
  // paginates to an empty list with no error.
  const source = await valueAt(steps, context);
  const items = Array.isArray(source) ? source : [];
  const offset = (asked - 1) * pageSize;
  return { items: items.slice(offset, offset + pageSize), total: items.length, currentPage: asked, size: pageSize };
}

/**
 * A scope in which that path answers `value` and everything else is as it was.
 *
 * A dotted name cannot simply be a key: the body reads `article.comments` as a
 * property of `article`, so a variable CALLED "article.comments" is never found
 * and every page shows the whole list. The root is shadowed by an object with
 * the same properties and one of them replaced. Properties are copied as
 * descriptors, so a lazy one stays unread until the body reads it.
 */
async function shadowed(
  parts: readonly string[],
  value: unknown,
  context: { get(path: string): unknown },
): Promise<Record<string, unknown>> {
  let held: unknown = value;
  for (let depth = parts.length - 1; depth > 0; depth--) {
    const owner = await valueAt(parts.slice(0, depth), context);
    if (owner === null || typeof owner !== 'object') return {};
    const answered = withAnswer(owner, parts[depth] as string, held);
    if (answered) {
      held = answered;
      continue;
    }
    const properties = Object.getOwnPropertyDescriptors(owner) as Record<string, PropertyDescriptor>;
    properties[parts[depth] as string] = {
      value: held,
      enumerable: true,
      configurable: true,
      writable: true,
    };
    held = Object.defineProperties({}, properties);
  }
  return { [parts[0] as string]: held };
}

/**
 * The page size, whether the theme wrote a number or named a setting.
 *
 * A literal is read as one; anything else is looked up in scope, because
 * `product_limit` is a variable the section assigned a moment earlier.
 */
function resolveSize(token: string, context: { get(path: string): unknown }): number | null {
  if (/^\d+$/.test(token)) return Number(token);

  const value = context.get(token);
  const size = Number(value);
  return Number.isFinite(size) ? size : null;
}

/** The most page numbers on each side of the current one. */
const WIDEST_WINDOW = 250;

/**
 * `window_size`: how far around the current page its neighbours are named.
 * 1 is the current page alone between the first and the last.
 */
function windowOf(token: string | undefined, context: { get(path: string): unknown }): number {
  const size = token === undefined ? null : resolveSize(asLiteral(token) ?? token, context);
  return size !== null && size >= 1 ? Math.min(Math.floor(size), WIDEST_WINDOW) : 2;
}

interface PaginateInput {
  currentPage: number;
  currentOffset: number;
  items: number;
  pageSize: number;
  basePath: string;
  windowSize: number;
}

/**
 * The pagination object, built here rather than imported from the drops.
 *
 * `domain/drops/global.ts` has `paginateDrop` and this duplicates its shape —
 * deliberately, because the engine layer may not import a drop factory without
 * making every tag depend on the drop context. The two are covered by the same
 * tests to keep them honest.
 */
function buildPaginate(input: PaginateInput): Record<string, unknown> {
  const pages = Math.max(1, Math.ceil(input.items / Math.max(1, input.pageSize)));
  const url = (page: number): string => {
    const [path = '/', query = ''] = input.basePath.split('?');
    const params = new URLSearchParams(query);
    if (page <= 1) params.delete('page');
    else params.set('page', String(page));
    const rendered = params.toString();
    return rendered === '' ? path : `${path}?${rendered}`;
  };

  const shows = (page: number): boolean =>
    page === 1 || page === pages || Math.abs(page - input.currentPage) < input.windowSize;
  const parts: { title: string; url: string; is_link: boolean }[] = [];
  let previous = 0;
  for (let page = 1; page <= pages; page++) {
    if (!shows(page)) continue;
    if (page - previous > 1) parts.push({ title: '…', url: '', is_link: false });
    parts.push({
      title: String(page),
      url: page === input.currentPage ? '' : url(page),
      is_link: page !== input.currentPage,
    });
    previous = page;
  }

  return {
    current_page: input.currentPage,
    current_offset: input.currentOffset,
    items: input.items,
    page_size: input.pageSize,
    pages,
    parts,
    previous:
      input.currentPage > 1
        ? // Past the end, the page before is the last one there is.
          { title: '&laquo; Previous', url: url(Math.min(input.currentPage - 1, pages)), is_link: true }
        : null,
    next:
      input.currentPage < pages
        ? { title: 'Next &raquo;', url: url(input.currentPage + 1), is_link: true }
        : null,
  };
}

/**
 * The forms a storefront may post, and where each goes.
 *
 * An allow-list, so a theme cannot invent a form type and have it POST
 * somewhere it chose. This is the security value of the tag: the action and the
 * method are ours, not the theme's.
 */
const FORM_ACTIONS: Readonly<Record<string, { action: string; method: string }>> = {
  contact: { action: '/contact', method: 'post' },
  customer: { action: '/contact', method: 'post' },
  customer_login: { action: '/account/login', method: 'post' },
  customer_register: { action: '/account/register', method: 'post' },
  customer_address: { action: '/account/addresses', method: 'post' },
  recover_customer_password: { action: '/account/recover', method: 'post' },
  new_comment: { action: '/comments', method: 'post' },
  /**
   * Phase 1 is request-only (D10): what a shopper builds is a quote request
   * rather than an order. That is what the SERVER does with it — the PATH is
   * still `/cart`, because that is the path the handler serves, the path
   * `routes.cart_add_url` gives out and the path every test uses.
   *
   * This table said `/requests/add`, which nothing has ever handled. Adding to
   * the cart from any theme returned 422, with JavaScript and without it, and
   * the naming was the only thing that made it look intentional.
   */
  product: { action: '/cart/add', method: 'post' },
  /**
   * Left alone deliberately. A `{% form 'cart' %}` posts the whole cart with an
   * update or a checkout button, and this platform has no route for that —
   * `/cart/update` changes ONE line. Pointing it there would half-work, which
   * is harder to notice than a refusal.
   */
  cart: { action: '/requests', method: 'post' },
  localization: { action: '/localization', method: 'post' },
  storefront_password: { action: '/password', method: 'post' },
};

/** Forms answered on the page they were sent from, or that navigate from it. */
const RETURNS_TO_PAGE: ReadonlySet<string> = new Set([
  'localization',
  'contact',
  'customer',
  'new_comment',
  // The page a visitor asked for, which is where the password lets them in to.
  'storefront_password',
]);

const formTag: TagDefinition = {
  name: 'form',
  kind: 'block',
  open: async (args, context): Promise<BlockOpening> => {
    const parsed = parseTagArgs(args);
    const type = asLiteral(parsed.positional[0]) ?? 'contact';
    const known = FORM_ACTIONS[type];

    if (!known) {
      /**
       * An unknown form type renders a comment instead of a form.
       *
       * Not an error: a theme built for another platform may use a form we do
       * not have, and taking the whole page down for it helps nobody. A form
       * that silently posted to the wrong place would be worse than none.
       */
      return {
        before: `<!-- form "${escapeHtml(type)}" is not a form this platform accepts -->`,
        after: '',
        scope: { form: { errors: null, posted_successfully: false } },
      };
    }

    // Extra named arguments become attributes, filtered by the same allow-list
    // the markup helpers use — so `onsubmit:` cannot ride in here.
    const extra: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.named)) {
      if (key === 'id' || key === 'class') extra[key] = asLiteral(value) ?? String(context.get(value) ?? '');
    }

    const token = String(context.get('form_token') ?? '');
    const isComment = type === 'new_comment';

    /**
     * A comment posts to its article, which the tag is handed as its second
     * argument. The address comes from the article itself, so it keeps the
     * reader's language; the fragment brings them back to the form.
     */
    let action = known.action;
    if (isComment) {
      extra.id ??= 'comment_form';
      extra.class ??= 'comment-form';
      const subject = parsed.positional[1]?.trim() || 'article';
      const target = await context.get(`${subject}.comment_post_url`);
      if (typeof target === 'string' && target !== '') action = `${target}#${extra.id}`;
    }

    /**
     * One page often holds a comment form and a newsletter form. The outcome of
     * one is not the outcome of the other, so it crosses in neither direction.
     */
    const outcomeIsComment = (await context.get('form.type')) === 'new_comment';
    const outcome = isComment === outcomeIsComment ? context.get('form') : null;

    return {
      before:
        `<form${attributes({ action, method: known.method, 'accept-charset': 'UTF-8', ...extra })}>` +
        // The forgery token is emitted by the tag, so a theme cannot omit it.
        (token ? `<input type="hidden" name="_token" value="${escapeHtml(token)}">` : '') +
        `<input type="hidden" name="form_type" value="${escapeHtml(type)}">` +
        /**
         * Where a language switch returns to (**B52-005**).
         *
         * Emitted by the tag for the same reason `form_type` and the honeypot
         * are: a theme that forgot it would post a language change with no idea
         * which page the shopper was on, and every switch would land on the
         * home page. The message forms carry it for the same reason: their action
         * is an address with no page, and the answer belongs on this one.
         */
        (RETURNS_TO_PAGE.has(type)
          ? `<input type="hidden" name="return_to" value="${escapeHtml(
              String(context.get('form_return_to') ?? '/'),
            )}">`
          : '') +
        // Not on a form handed back with errors: correcting one word is quick.
        (isComment && !(await context.get('form.errors'))
          ? `<input type="hidden" name="${RENDERED_AT_FIELD}" value="${Date.now()}">`
          : '') +
        /**
         * The honeypot, emitted by the tag rather than left to themes.
         *
         * A field only a bot fills in — named plausibly so field-matching
         * heuristics reach for it, and hidden from people who use a screen
         * reader as well as from those who do not. Left to themes it would be
         * present in some and absent in others, which is the same as absent.
         */
        `<div style="position:absolute;left:-9999px" aria-hidden="true">` +
        `<label>Fax<input type="text" name="${escapeHtml(HONEYPOT_FIELD)}" tabindex="-1" autocomplete="off"></label>` +
        `</div>`,
      after: '</form>',
      scope: {
        form: outcome ?? { errors: null, posted_successfully: false },
      },
    };
  },
};

/**
 * `{% section 'name' %}` renders a section file with its stored settings.
 *
 * The settings come from the store's saved configuration rather than from the
 * template, which is what makes a section a thing a merchant edits rather than
 * a snippet a developer includes.
 */
const sectionTag: TagDefinition = {
  name: 'section',
  kind: 'inline',
  render: async (args, context) => {
    const name = asLiteral(args.trim()) ?? args.trim();
    if (name === '') return '';

    const state = context.get(`section_states.${name}`);
    return context.renderFile(`sections/${name}`, {
      section: state ?? { id: name, type: name, settings: {}, blocks: [] },
    });
  },
};

/**
 * `{% sections 'group' %}` renders a whole section group — a header or footer.
 *
 * Groups are how a merchant reorders sections that appear on every page, so the
 * order comes from the stored group rather than from the layout.
 */
const sectionsTag: TagDefinition = {
  name: 'sections',
  kind: 'inline',
  render: async (args, context) => {
    const name = asLiteral(args.trim()) ?? args.trim();
    if (name === '') return '';

    /**
     * The group's HTML, rendered before the layout was (**B40-005**).
     *
     * This tag used to read `section_groups.<name>` as raw group DATA and
     * render each section itself — a second implementation of what
     * `PageRenderer.renderSectionGroup` already did, reading a shape nothing
     * ever produced. It returned `''` on every page of every store, so no
     * theme has ever shown its header or footer.
     *
     * Rendering here would also be rendering in the wrong place: a section
     * needs the page's scope and the renderer's failure collection, and this
     * tag has neither. So the renderer does it and this emits the result.
     */
    const html = context.get(`section_groups.${name}`);
    return typeof html === 'string' ? html : '';
  },
};

export const structureTags: readonly TagDefinition[] = [
  paginateTag,
  formTag,
  sectionTag,
  sectionsTag,
];

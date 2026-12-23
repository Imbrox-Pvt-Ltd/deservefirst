/**
 * Storefront · domain/meta-description.ts
 * The sentence a search result shows under the title.
 *
 * **B40-001.** `page_description` was the string `''`, hardcoded, sitting
 * between two drops whose own comments describe fixing exactly this class of
 * bug — `page_title` rendered empty tabs, `canonical_url` rendered `href=""`.
 * Nobody filled the third.
 *
 * The cost was not one empty tag. The Broadcast theme derives THREE things from
 * it in `snippets/social-meta.liquid`:
 *
 *     assign og_description = page_description | default: shop.description | default: shop.name
 *
 * so every product page shipped `<meta name="description" content="">`, and an
 * `og:description` and `twitter:description` reading **"Demo Store"** — the
 * shop's name where the product's description belongs. A link to a linen shirt
 * shared anywhere showed the shop name as its summary. The theme is not at
 * fault: that Liquid is correct and the platform handed it nothing.
 *
 * The data was there the whole time. The product's JSON-LD on the same page
 * already read `"description": "Soft and breathable."`, which is how this was
 * found — one part of the head knew what the other part was missing.
 * Layer: domain (pure).
 */

/**
 * How long a description may be before it is cut.
 *
 * Search engines truncate around here and have never published a number, so
 * this is a convention rather than a rule. Cutting ourselves is still better
 * than being cut: we can stop at a word and add an ellipsis, where a crawler
 * stops mid-syllable.
 */
const MAX_LENGTH = 160;

/**
 * Plain text from a rich-text field.
 *
 * Deliberately not a parser. A description is authored in the admin's editor
 * and stored as a small fragment; running it through a DOM to extract a
 * sentence would be a dependency and a startup cost for something a regular
 * expression handles. The failure mode of getting this slightly wrong is a
 * description with a stray character in it, not a broken page.
 *
 * Entities are decoded for the five that matter, because `&amp;` in a meta
 * description is what a search result then displays, character for character.
 */
function plainText(html: string): string {
  return html
    // A block boundary is a word boundary: without this, "<p>One</p><p>Two</p>"
    // becomes "OneTwo".
    .replace(/<\/(p|div|li|h[1-6]|br)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A meta description from whatever the page has, or an empty string.
 *
 * Empty rather than invented, and that is the important half. A page with
 * nothing to say gets no description, and the theme's own fallback chain takes
 * over — which is what a theme author expects. Manufacturing "Linen Shirt — Demo
 * Store" here would put a string nobody wrote into a search result and take the
 * decision away from the merchant, who has an admin field for exactly this.
 *
 * The candidates are tried in the order a reader would want them: the summary
 * an author wrote for the purpose, then the body it summarises.
 */
export function metaDescriptionFrom(
  ...candidates: readonly (string | null | undefined)[]
): string {
  for (const candidate of candidates) {
    if (!candidate) continue;

    const text = plainText(candidate);
    if (text === '') continue;
    if (text.length <= MAX_LENGTH) return text;

    /**
     * Cut at a space, not at a character.
     *
     * `slice(0, 160)` lands mid-word about six times in seven, and "Soft and
     * breathab…" is worse than a shorter sentence. If there is no space to fall
     * back to — one long word — the hard cut is taken rather than returning
     * something longer than asked for.
     */
    const cut = text.slice(0, MAX_LENGTH);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > MAX_LENGTH / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
  }

  return '';
}

/**
 * The entities that carry a SEO satellite table (**B40-007**).
 *
 * A closed union rather than a string, because the table name is built by
 * concatenation — `${table}_seo` — and a caller passing anything else would be
 * naming a table the adapter has not been told about. The Query Adapter refuses
 * an undeclared table (B32-002), but failing at the type is cheaper than
 * failing at the request.
 *
 * Here rather than beside the query, because which entities are SEO-eligible is
 * a fact about the product — the entity toolkit provisions the table from the
 * same decision — and a port may not import from infrastructure.
 */
export type SeoOwnerTable = 'products' | 'collections' | 'pages' | 'blog_posts' | 'blogs';

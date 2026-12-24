/**
 * Storefront · domain/multipart.ts
 * The fields out of a `multipart/form-data` body.
 *
 * A storefront needs this because themes submit with `FormData`, and a browser
 * encodes that as multipart — always, with no way to ask for anything else.
 * The platform parsed urlencoded and JSON only, so every add-to-cart made by a
 * theme's JavaScript arrived with NO FIELDS and was refused for missing the
 * variant it had faithfully included. The same form worked with JavaScript
 * turned off, which is what made it look like a theme problem.
 *
 * TEXT FIELDS ONLY. A part with a `filename` is skipped: nothing on a
 * storefront accepts an upload, and pretending to read one would mean holding
 * an arbitrary file in memory to throw it away. That also makes it safe to work
 * on the decoded string — the only parts whose bytes survive the decode are the
 * ones that are genuinely text.
 * Layer: domain (pure).
 */

/**
 * Every value of each field, in the order sent. By way of a map, because on a
 * plain object a field named `constructor` is there before anybody sent it.
 */
export function listsOf(fields: Iterable<readonly [string, string]>): Record<string, string[]> {
  const lists = new Map<string, string[]>();
  for (const [name, value] of fields) {
    const values = lists.get(name);
    if (values) values.push(value);
    else lists.set(name, [value]);
  }
  return Object.fromEntries(lists);
}

/**
 * The boundary from a content-type header, or null.
 *
 * Quoted or bare, and case-insensitively named — `Content-Type` is written by
 * whatever library the client uses and the spelling of the parameter is not
 * something to be strict about.
 */
export function boundaryOf(contentType: string): string | null {
  const match = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  return boundary && boundary.length > 0 ? boundary : null;
}

/** The `name` of one part, when it is a text field rather than a file. */
function fieldNameOf(headers: string): string | null {
  const disposition = /content-disposition:\s*form-data;([^\r\n]*)/i.exec(headers)?.[1];
  if (!disposition) return null;

  // A part that names a file is an upload, and no storefront route takes one.
  if (/;\s*filename\*?=/i.test(disposition)) return null;

  const name = /(?:^|;)\s*name=(?:"([^"]*)"|([^;\s]+))/i.exec(disposition);
  return name?.[1] ?? name?.[2] ?? null;
}

/**
 * Parses a multipart body into flat fields.
 *
 * First value wins, exactly as the urlencoded reader does — a form that sends
 * the same name twice is answered the same way whichever encoding it used. Use
 * `parseMultipartAll` where the repeats are the point.
 */
export function parseMultipart(body: string, boundary: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(parseMultipartAll(body, boundary)).map(([key, values]) => [key, values[0] ?? '']),
  );
}

/**
 * Every value for every field, in the order they arrived.
 *
 * A cart form posts `updates[]` once per line and the ORDER is the meaning —
 * collapsing to the first value would set line one's quantity and silently drop
 * the rest.
 */
export function parseMultipartAll(body: string, boundary: string): Record<string, string[]> {
  const fields: [string, string][] = [];
  const delimiter = `--${boundary}`;

  for (const raw of body.split(delimiter)) {
    // The preamble before the first delimiter and the `--` epilogue after the
    // last one are not parts.
    if (raw === '' || raw === '--' || raw === '--\r\n' || raw.trimStart().startsWith('--')) continue;

    // Headers and body are separated by a blank line; either line ending.
    const split = /\r?\n\r?\n/.exec(raw);
    if (!split) continue;

    const name = fieldNameOf(raw.slice(0, split.index));
    if (name === null) continue;

    // The CRLF before the next delimiter belongs to the delimiter, not the
    // value — keeping it appends a newline to every field.
    const value = raw.slice(split.index + split[0].length).replace(/\r?\n$/, '');
    fields.push([name, value]);
  }

  return listsOf(fields);
}

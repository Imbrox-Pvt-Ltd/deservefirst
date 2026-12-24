/**
 * Storefront · tests/multipart.test.mjs
 * Reading the encoding a browser uses whether you like it or not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { boundaryOf, listsOf, parseMultipart } from '../../../dist/storefront/domain/multipart.js';

const B = '----WebKitFormBoundaryABC';
const part = (name, value, extra = '') =>
  `--${B}\r\nContent-Disposition: form-data; name="${name}"${extra}\r\n\r\n${value}\r\n`;
const body = (...parts) => `${parts.join('')}--${B}--\r\n`;

test('the boundary is read quoted or bare', () => {
  assert.equal(boundaryOf('multipart/form-data; boundary=abc123'), 'abc123');
  assert.equal(boundaryOf('multipart/form-data; boundary="a b c"'), 'a b c');
  // The header is written by whatever library the client uses.
  assert.equal(boundaryOf('MULTIPART/FORM-DATA; BOUNDARY=xyz'), 'xyz');
  assert.equal(boundaryOf('application/json'), null);
});

test('the fields a theme sends to add to the cart', () => {
  /**
   * The exact shape the reference theme posts, empty quantity and all. This
   * arrived with NO fields and was refused for missing the variant it carried.
   */
  const fields = parseMultipart(
    body(part('form_type', 'product'), part('contact[fax]', ''), part('id', 'var_1'), part('quantity', '')),
    B,
  );
  assert.equal(fields.id, 'var_1');
  assert.equal(fields.form_type, 'product');
  assert.equal(fields.quantity, '');
});

test('a value keeps its own newlines but gains none', () => {
  // The CRLF before the next delimiter belongs to the delimiter.
  const fields = parseMultipart(body(part('note', 'line one\r\nline two')), B);
  assert.equal(fields.note, 'line one\r\nline two');
  assert.equal(parseMultipart(body(part('x', 'plain')), B).x, 'plain');
});

test('a file part is skipped rather than read', () => {
  // Nothing on a storefront takes an upload, and holding one to discard it
  // would be the only cost.
  const fields = parseMultipart(
    body(part('id', 'var_1'), part('photo', 'BINARY', '; filename="a.png"')),
    B,
  );
  assert.equal(fields.id, 'var_1');
  assert.ok(!('photo' in fields));
});

test('the first value wins, as it does for urlencoded', () => {
  const fields = parseMultipart(body(part('id', 'first'), part('id', 'second')), B);
  assert.equal(fields.id, 'first');
});

test('the boundary keeps its case', () => {
  /**
   * A boundary is case-sensitive and browsers write `----WebKitFormBoundaryABC`.
   * Reading it out of a lowercased content-type matches nothing in the body and
   * every field comes back empty — the same symptom as not parsing multipart at
   * all, which is how it cost a round of debugging to tell apart.
   */
  const header = 'multipart/form-data; boundary=----WebKitFormBoundaryABC';
  assert.equal(boundaryOf(header), '----WebKitFormBoundaryABC');
  assert.notEqual(boundaryOf(header.toLowerCase()), boundaryOf(header));
  assert.deepEqual(parseMultipart(body(part('id', 'var_1')), boundaryOf(header.toLowerCase())), {});
});

test('an empty or malformed body yields no fields rather than throwing', () => {
  assert.deepEqual(parseMultipart('', B), {});
  assert.deepEqual(parseMultipart('nonsense with no boundary at all', B), {});
  assert.deepEqual(parseMultipart(`--${B}\r\nno headers no blank line`, B), {});
});

test('a field may have the name of something every object has', () => {
  for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.deepEqual(Object.entries(parseMultipart(body(part(name, 'a'), part('id', 'b')), B)), [[name, 'a'], ['id', 'b']]);
    assert.deepEqual(Object.entries(listsOf([[name, 'a'], ['id', 'b'], [name, 'c']])), [[name, ['a', 'c']], ['id', ['b']]]);
  }
  assert.equal({}.a, undefined);
});

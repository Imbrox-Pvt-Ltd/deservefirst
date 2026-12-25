/**
 * Contracts · tests/partner-leads.test.mjs
 * What a lead has to say, and what is made of what somebody typed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanPartnerLead, partnerLeadProblem, webAddress } from '../dist/index.js';

const LEAD = {
  firstName: 'Ann', lastName: 'Merchant', email: 'ann@example.test', businessName: 'Mill', website: 'mill.example',
  countryCode: 'FR', opportunity: 'unknown', onPlatform: 'no',
};
const check = (kind, part = {}) => partnerLeadProblem(kind, cleanPartnerLead(kind, { ...LEAD, ...part }));

test('a lead that says enough is accepted, of each kind', () => {
  for (const kind of ['plus', 'pos', 'b2b']) assert.equal(check(kind), null, kind);
});

test('each kind asks for its own', () => {
  assert.equal(check('plus', { onPlatform: '' })?.field, 'onPlatform');
  assert.equal(check('b2b', { website: '' }), null);
  assert.equal(check('pos', { website: ' ' })?.field, 'website');
  assert.equal(check('pos', { opportunity: 'under-1m' })?.field, 'opportunity');
  // Not asked, so not kept either.
  assert.equal(cleanPartnerLead('b2b', LEAD).onPlatform, null);
});

test('the first wrong field is named, and what was typed is not repeated', () => {
  const typed = 'nobody@@example';
  const problem = check('b2b', { email: typed });
  assert.equal(problem.field, 'email');
  assert.ok(!JSON.stringify(problem).includes(typed));
  // An operator writes to it from a link.
  for (const email of ['a@b.co?bcc=c@d.co', 'a&b@c.co', 'a%40b@c.co']) assert.equal(check('b2b', { email })?.field, 'email', email);
  for (const [part, field] of [
    [{ firstName: '' }, 'firstName'], [{ firstName: 'x'.repeat(101) }, 'firstName'], [{ lastName: 'a\nb' }, 'lastName'],
    [{ phone: '12' }, 'phone'], [{ countryCode: 'ZZ' }, 'countryCode'], [{ countryCode: 'US', region: 'Nowhere' }, 'region'],
    [{ businessName: { an: 'object' } }, 'businessName'], [{ website: 'javascript:alert(1)' }, 'website'],
  ]) assert.equal(check('b2b', part)?.field, field, JSON.stringify(part));
  assert.equal(check('b2b', { note: 'one\ntwo' }), null);
});

test('an address is written out whole, and only a web address is one', () => {
  assert.equal(webAddress('mill.example'), 'https://mill.example/');
  assert.equal(webAddress('http://mill.example:8080/a'), 'http://mill.example:8080/a');
  for (const no of ['mill', 'ftp://mill.example', 'https://a:b@mill.example', 'javascript:alert(1)', 'data:text/html,x']) {
    assert.equal(webAddress(no), null, no);
  }
});

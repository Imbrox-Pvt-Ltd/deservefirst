/**
 * Web · tests/partner-profile.test.mjs
 * Making a partner organization sends everything the form asked, and loses none
 * of it when the server says no or says nothing. Its settings do the same.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { cleanPartnerProfile, EMPTY_PARTNER_PROFILE, partnerProfileProblem, regionsOf } from '@deservefirst/contracts';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { act, all, element, mount, navigations, one, source, text, toasts } from './mount.mjs';

const actions = source('app/actions/partner-profile.ts');
const fields = source('components/partners/PartnerProfileFields.tsx');
// Its radios are plain inputs, which this document has no events for.
let choose;
fields.FocusChoice = ({ onChange }) => {
  choose = onChange;
  return null;
};
const { CreateOrganization } = source('components/partners/CreateOrganization.tsx');
const { PartnerSettings } = source('components/PartnerSettings.tsx');

const COUNTRIES = [{ value: 'CA', label: 'Canada' }, { value: 'FR', label: 'France' }];
const labelled = (kind, label) => all(kind).find((props) => props.label.startsWith(label) || props.label.includes(`"field":"${label}`));
const type = (label, value) => act(() => labelled('TextField', label).onChange(value));
const pick = (label, value) => act(() => labelled('Select', label).onChange(value));
/** The form is a real one, which this document has no events for: its handler is asked. */
const formIn = (node) => (node.nodeName === 'FORM' ? node : node.childNodes.reduce((found, child) => found ?? formIn(child), null));
const submit = () => act(() => {
  const form = formIn(document);
  form[Object.keys(form).find((key) => key.startsWith('__reactProps'))].onSubmit({ preventDefault() {} });
});

let leave = async () => {};
afterEach(() => leave());

test('a region is asked for by list where the list is known', () => {
  assert.ok(regionsOf('CA', 'fr').some(({ value, label }) => value === 'QC' && label === 'Québec'));
  assert.deepEqual(regionsOf('FR'), []);
  assert.deepEqual(regionsOf('constructor'), []);
  const wrong = (part) => partnerProfileProblem({ ...EMPTY_PARTNER_PROFILE, ...part })?.field ?? null;
  assert.equal(wrong({}), null, 'an organization from before this is valid');
  assert.equal(wrong({ countryCode: 'FR', region: 'Bretagne' }), null);
  assert.equal(wrong({ countryCode: 'CA', region: 'Bretagne' }), 'region');
  assert.equal(wrong({ region: 'QC' }), 'region');
  assert.equal(wrong({ phone: '+33 (0)1 55 01 01 99' }), null);
});

const refusal = (part) => partnerProfileProblem({ ...EMPTY_PARTNER_PROFILE, ...cleanPartnerProfile(part) })?.reason ?? null;

test('what nobody sees is taken out of a line of text, and a control character is refused', () => {
  const hidden = '\u202e\u2066\u200b\ufeff\u00ad\u{e0041}';
  for (const field of ['jobTitle', 'address1', 'address2', 'city', 'postalCode', 'region']) {
    assert.deepEqual(cleanPartnerProfile({ [field]: ` ${hidden}Mont${hidden}réal ` }), { [field]: 'Montréal' });
    assert.deepEqual(cleanPartnerProfile({ [field]: hidden }), { [field]: null });
  }
  assert.equal(refusal({ phone: '\u202a+1 514 555 0199\u202c' }), null, 'a number copied from a phone');
  assert.equal(refusal({ city: 'Mont\u0085réal' }), 'partner.error.characters');
  assert.deepEqual(cleanPartnerProfile({ city: 'المدينة 東京 Łódź' }), { city: 'المدينة 東京 Łódź' });
});

test('a profile link leads to its own site, by the name of the host', () => {
  for (const [field, good, reason] of [
    ['linkedinUrl', ['https://linkedin.com/in/x', 'https://www.linkedin.com/company/x', 'https://CA.LinkedIn.com/in/x'], 'partner.error.linkedin'],
    ['facebookUrl', ['https://facebook.com/x', 'https://m.facebook.com/x', 'https://fb.com/x', 'https://www.fb.com/x'], 'partner.error.facebook'],
  ]) {
    for (const link of good) assert.equal(refusal({ [field]: link }), null, link);
    const site = new URL(good[0]).hostname;
    for (const link of [
      'https://evil.test/', 'https://127.0.0.1/', 'https://169.254.169.254/latest', `http://${site}/x`, `https://${site}.evil.test/`,
      `https://evil${site}/`, `https://evil.test/${site}`, `https://evil.test/?${site}`, `https://${site}@evil.test/`,
      `https://evil.test#.${site}`, `https://evil.test\\.${site}`, `https://me:secret@${site}/`, 'javascript:alert(1)', site,
    ]) assert.equal(refusal({ [field]: link }), reason, link);
    assert.ok(EN[reason] && FR[reason] && EN[reason] !== FR[reason]);
  }
  assert.equal(refusal({ linkedinUrl: 'https://facebook.com/x' }), 'partner.error.linkedin');
});

const STORED = {
  id: 'p1', name: 'Atelier', websiteUrl: null, agreedAt: null, version: 3,
  profile: { ...EMPTY_PARTNER_PROFILE, countryCode: 'CA', region: 'QC', city: 'Laval' },
};
const settings = (more = {}) => mount(element(PartnerSettings, {
  partner: STORED, countries: COUNTRIES, role: 'owner', permissions: ['partner.manage', 'partner.staff.manage'], ...more,
}));

test('settings are saved whole, and stay as typed when the save is refused', async () => {
  const sent = [];
  let answer = { ok: false, reason: 'partner.error.phone', field: 'phone' };
  actions.savePartnerSettings = async (...args) => (sent.push(args), answer);
  leave = await settings();
  assert.equal(all('ContextualSaveBar').length, 0);
  await type('partner.profile.phone', '+1 514 555 0199');
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(sent[0][0], 'p1');
  assert.equal(sent[0][1].version, 3);
  assert.deepEqual(sent[0][1].profile, { ...STORED.profile, phone: '+1 514 555 0199' });
  assert.equal(labelled('TextField', 'partner.profile.phone').error, 'partner.error.phone');
  assert.equal(labelled('TextField', 'partner.profile.phone').value, '+1 514 555 0199');

  actions.savePartnerSettings = async () => { throw new TypeError('fetch failed'); };
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.match(text(), /cms\.save\.unreachable/);
  assert.equal(labelled('TextField', 'partner.profile.phone').value, '+1 514 555 0199');

  answer = { ok: true, data: { version: 4 } };
  actions.savePartnerSettings = async (...args) => (sent.push(args), answer);
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(all('ContextualSaveBar').length, 0, 'nothing is left to save');
  assert.deepEqual(toasts, ['state.saved']);
});

test('another country forgets the region of the last one', async () => {
  leave = await settings();
  await pick('createOrg.country', 'FR');
  assert.equal(labelled('TextField', 'createOrg.state').value, '');
  await act(() => one('ContextualSaveBar').discardAction.onAction());
  assert.equal(labelled('Select', 'createOrg.state').value, 'QC');
});

test('a seat that may not change them is shown no fields', async () => {
  leave = await settings({ partner: { ...STORED, profile: null }, role: 'member', permissions: [] });
  assert.equal(all('TextField').length + all('Select').length, 0);
  assert.match(text(), /partner\.settings\.contact\.ownerOnly/);
});

test('the wizard sends every answer, and gives them back when nothing answered', async () => {
  const sent = [];
  let answer = async () => { throw new TypeError('fetch failed'); };
  actions.createPartnerOrganization = async (input) => (sent.push(input), answer());
  leave = await mount(element(CreateOrganization, { countries: COUNTRIES, firstCountry: 'CA' }));
  assert.equal(one('Button').disabled, true, 'the first question has no answer yet');
  await act(() => choose('build-apps'));
  await submit();
  await pick('createOrg.state', 'QC');
  await submit();
  const last = () => all('Button').at(-1);
  assert.equal(last().disabled, true, 'not agreed yet');
  await act(() => one('Checkbox').onChange(true));
  await submit();
  assert.equal(sent.length, 0);
  assert.equal(labelled('TextField', 'createOrg.businessName').error, 'partner.error.required');

  await type('createOrg.businessName', 'Atelier');
  for (const [field, value] of [['jobTitle', 'CTO'], ['address1', '1 rue Un'], ['city', 'Laval'], ['contactEmail', 'a@b.test'], ['phone', '514 555 0199']]) {
    await type(`partner.profile.${field}`, value);
  }
  await submit();
  assert.deepEqual(sent[0], {
    name: 'Atelier', agreed: true,
    profile: { ...EMPTY_PARTNER_PROFILE, focus: 'build-apps', countryCode: 'CA', region: 'QC', jobTitle: 'CTO', address1: '1 rue Un', city: 'Laval', contactEmail: 'a@b.test', phone: '514 555 0199' },
  });
  assert.match(text(), /cms\.create\.notKnown/, 'it may have been made, so look first');
  assert.equal(labelled('TextField', 'partner.profile.city').value, 'Laval');

  // A refusal opens the step that has its field, and nothing is lost on the way.
  answer = async () => ({ ok: false, reason: 'partner.error.country', field: 'countryCode' });
  await submit();
  assert.equal(labelled('Select', 'createOrg.country').error, 'partner.error.country');
  assert.equal(labelled('Select', 'createOrg.state').value, 'QC');
  await submit();
  assert.equal(labelled('TextField', 'createOrg.businessName').value, 'Atelier');
  assert.equal(labelled('TextField', 'partner.profile.phone').value, '514 555 0199');
  assert.equal(one('Checkbox').checked, true);

  answer = async () => ({ ok: true, data: { id: 'p9' } });
  await submit();
  assert.ok(navigations.includes('push /partners/p9'));
});

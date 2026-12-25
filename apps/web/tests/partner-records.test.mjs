/**
 * Web · tests/partner-records.test.mjs
 * Leads, referrals, notices and an app's icon: what a seat is offered, and that
 * a refusal costs nobody what they wrote.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, called, element, mount, navigations, one, source, text } from './mount.mjs';

const actions = source('app/actions/partner-records.ts');
const { PartnerLeads } = source('components/PartnerLeads.tsx');
const { PartnerLeadForm } = source('components/partners/PartnerLeadForm.tsx');
const { PartnerNotices } = source('components/partners/PartnerNotices.tsx');
const { PartnerAppNavigation } = source('components/partners/PartnerAppNavigation.tsx');
const { PartnerProgram } = source('components/partners/PartnerProgram.tsx');
const { PlatformLeads } = source('components/platform/PlatformLeads.tsx');
const { iconAddress } = source('lib/partner-records.ts');

const page = (nodes) => ({
  nodes, totalCount: nodes.length,
  pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
});
const LEAD = {
  id: 'l1', kind: 'pos', status: 'submitted', onPlatform: null, firstName: 'Ada', lastName: 'Byron', email: 'ada@lead.test',
  phone: null, businessName: 'Byron Books', website: 'https://byron.test/', countryCode: 'CA', region: 'QC',
  opportunity: 'first-system', note: null, answer: null, createdAt: '2026-12-01T10:00:00.000Z', decidedAt: null,
};
const COUNTRIES = [{ value: 'CA', label: 'Canada' }, { value: 'FR', label: 'France' }];
const input = (label) => [...all('TextField'), ...all('Select')].find((props) => props.label.startsWith(label) || props.label.includes(`"field":"${label}`));
const type = (label, value) => act(() => input(label).onChange(value));

let leave = async () => {};
afterEach(() => leave());

test('only a seat that may send a lead is offered to', async () => {
  leave = await mount(element(PartnerLeads, { partnerId: 'p', leads: page([LEAD]), canSubmit: true }));
  assert.deepEqual(all('Button').map(({ url }) => url), ['plus', 'pos', 'b2b'].map((kind) => `/partners/p/partner_leads/${kind}`));
  assert.match(text(), /Byron Books/);
  await leave();
  leave = await mount(element(PartnerLeads, { partnerId: 'p', leads: page([]), canSubmit: false }));
  assert.equal(all('Button').length, 0);
  assert.equal(all('EmptyState').length, 1);
});

test('a lead is checked before it is sent, and a refusal keeps every word', async () => {
  const sent = [];
  let answer = { ok: false, reason: 'partner.lead.error.already', field: 'email' };
  actions.submitPartnerLead = async (...args) => (sent.push(args), answer);
  leave = await mount(element(PartnerLeadForm, { partnerId: 'p', kind: 'pos', countries: COUNTRIES }));
  const send = () => act(() => one('Button', called('partner.lead.send')).onClick());

  await send();
  assert.equal(sent.length, 0);
  assert.equal(input('partner.lead.firstName').error, 'partner.lead.error.required');

  await type('partner.lead.firstName', 'Ada');
  await type('partner.lead.lastName', 'Byron');
  await type('partner.lead.email', 'ada@lead.test');
  await type('createOrg.businessName', 'Byron Books');
  await type('createOrg.website', 'byron.test');
  await type('createOrg.country', 'CA');
  await type('partner.lead.opportunity.pos', 'first-system');
  await send();
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0][0], sent[0][1], sent[0][2].email], ['p', 'pos', 'ada@lead.test']);
  assert.equal(input('partner.lead.email').error, 'partner.lead.error.already');
  assert.equal(input('createOrg.businessName').value, 'Byron Books');

  answer = { ok: true, data: { id: 'l1' } };
  await send();
  assert.equal(navigations.at(-1), 'push /partners/p/partner_leads');
});

test('the first question decides whether the rest is asked', async () => {
  leave = await mount(element(PartnerLeadForm, { partnerId: 'p', kind: 'plus', countries: COUNTRIES }));
  assert.equal(all('TextField').length, 0);
});

test('an icon is a picture, and only a seat that may change it is offered to', async () => {
  const svg = '<svg viewBox="0 0 16 16"><path d="M0 0h16v16z"/></svg>';
  assert.equal(decodeURIComponent(iconAddress(svg).split(',')[1]), svg);
  assert.doesNotMatch(iconAddress('"><script>'), /[<>"]/);
  const app = { id: 'a', name: 'App', status: 'draft', distribution: 'public', suspendedReason: null, navigationIcon: svg };
  leave = await mount(element(PartnerAppNavigation, { partnerId: 'p', app, canManage: false }));
  assert.equal(all('Button').length, 0);
  assert.equal(all('ContextualSaveBar').length, 0);
  await leave();

  const saved = [];
  actions.saveAppIcon = async (...args) => (saved.push(args), { ok: true, data: { navigationIcon: null } });
  leave = await mount(element(PartnerAppNavigation, { partnerId: 'p', app, canManage: true }));
  await act(() => one('Button', called('partner.appNav.remove')).onClick());
  await act(() => all('ContextualSaveBar')[0].saveAction.onAction());
  assert.deepEqual(saved, [['p', 'a', null]]);
  assert.equal(all('ContextualSaveBar').length, 0, 'nothing is left to save');
});

test('a notice leads to where the thing is', async () => {
  const at = '2026-12-01T10:00:00.000Z';
  leave = await mount(element(PartnerNotices, {
    partnerId: 'p',
    notices: page([
      { id: '1', at, kind: 'lead-accepted', subject: 'Byron Books', detail: null },
      { id: '2', at, kind: 'app-suspended', subject: 'App', appId: 'a', detail: 'Why' },
    ]),
  }));
  assert.deepEqual(all('Link').map(({ url }) => url), ['/partners/p/partner_leads', '/partners/p/apps/a/overview']);
});

test('an organization that is no partner is shown the way to become one', async () => {
  const show = (props) => mount(element(PartnerProgram, { figures: null, hasOthers: false, backTo: '/back', ...props }));
  leave = await show({ partner: null });
  assert.deepEqual(all('Button').map(({ url }) => url), ['/partners/signup']);
  await leave();
  leave = await show({ partner: { id: 'p', name: 'P', organizationId: 'o' } });
  assert.deepEqual(all('Button', ({ url }) => url).map(({ url }) => url), ['/dashboard/p/stores?store_type=client_transfer', '/partners/p']);
});

test('an operator declines a lead with a reason, and an answered one has no buttons for it', async () => {
  const sent = [];
  actions.answerPartnerLead = async (...args) => (sent.push(args), { ok: true });
  const row = { ...LEAD, partnerName: 'North' };
  leave = await mount(element(PlatformLeads, { connection: page([row, { ...row, id: 'l2', status: 'accepted' }]), countries: COUNTRIES }));
  const open = (id) => act(() => {
    const action = all('ListScreen')[0].columns.find((column) => column.id === 'action');
    action.render({ ...row, ...(id === 'l2' ? { id, status: 'accepted' } : {}) }).props.onClick();
  });
  await open('l1');
  const dialog = () => all('Modal')[0];
  await act(() => dialog().secondaryAction.onAction());
  assert.equal(sent.length, 0);
  assert.match(text(), /platform\.leads\.error\.reason/);
  await act(() => all('TextField')[0].onChange('Not a business'));
  await act(() => dialog().secondaryAction.onAction());
  assert.deepEqual(sent, [['l1', { accept: false, answer: 'Not a business' }]]);
  await open('l2');
  assert.equal(dialog().secondaryAction, undefined);
});

test('the partner and developer pages write a moment on the clock of the reader', async () => {
  const { AppVersions } = source('components/AppVersions.tsx');
  const was = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  try {
    const at = '2026-12-25T19:10:00.000Z';
    leave = await mount(element(PartnerNotices, { partnerId: 'p', notices: page([{ id: 'n', kind: 'leadAccepted', subject: 'Byron Books', detail: null, scope: null, at }]) }));
    assert.match(text(), /26 déc.*0 h 40/);
    await leave();
    const version = { id: 'v', name: 'v1', status: 'released', current: true, createdAt: at, createdBy: 'Ada', message: null };
    leave = await mount(element(AppVersions, { orgId: 'p', canManage: false, app: { id: 'a', name: 'App', versions: [version] } }));
    assert.match(text(), /26 déc/);
    assert.doesNotMatch(text(), /25 déc/);
  } finally {
    if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
  }
});

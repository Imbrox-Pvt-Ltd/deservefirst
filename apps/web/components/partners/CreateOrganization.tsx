'use client';

/**
 * Web · components/partners/CreateOrganization.tsx
 * Setting up a partner organisation.
 *
 * THREE STEPS ON ONE URL, which is what the captured reference does and is not
 * an oversight. The steps are one transaction: nothing is written until the
 * last one submits, so a URL that could be entered at step three would be a URL
 * entered with steps one and two unanswered. Keeping the position in component
 * state rather than the address bar makes that impossible by construction.
 *
 * The cost is that a refresh restarts the wizard. Acceptable here — it is three
 * short steps and nothing has been created — and deliberately NOT the trade
 * made for the sign-in flow, where a refresh mid-flow had to survive because
 * the flow already existed on the server.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  AuthShell,
  Banner,
  BlockStack,
  Button,
  Checkbox,
  InlineGrid,
  InlineStack,
  Link,
  Select,
  Text,
  TextField,
  themeMeta,
  useAction,
  useTranslate,
} from '@deservefirst/ui';

import { createPartner } from '../../app/actions/partners';
import { COUNTRIES, DEFAULT_COUNTRY } from '../../lib/countries';

const BRAND = themeMeta.platformName;

/** What the organisation mainly does. Shapes what we suggest to them later. */
const FOCUS_OPTIONS = [
  { value: 'build-stores', labelKey: 'partner.focus.buildStores' },
  { value: 'build-apps', labelKey: 'partner.focus.buildApps' },
  { value: 'build-themes', labelKey: 'partner.focus.buildThemes' },
  { value: 'services', labelKey: 'partner.focus.services' },
  { value: 'other', labelKey: 'partner.focus.other' },
] as const;

type Step = 'focus' | 'location' | 'details';

export function CreateOrganization() {
  const t = useTranslate();
  const router = useRouter();
  const [step, setStep] = useState<Step>('focus');

  const [focus, setFocus] = useState<string>(FOCUS_OPTIONS[0].value);
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [region, setRegion] = useState('');
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await createPartner({ name, websiteUrl: websiteUrl || null });
    if (!result.ok) {
      setError(result.error ?? t('state.actionFailed'));
      return;
    }
    router.push(`/partners/${result.id}`);
    router.refresh();
  });

  const back = (to: Step) => (
    <Link onClick={() => { setStep(to); setError(null); }}>{t('createOrg.back')}</Link>
  );

  if (step === 'focus') {
    return (
      <AuthShell
        brandName={BRAND}
        title={t('partner.focus.question', { brand: BRAND })}
        subtitle="auth.organization.goal.sub"
        pageNote={
          <>
            {t('createOrg.notOwner')}{' '}
            <Link url="/partners/signup">{t('createOrg.joinTeam')}</Link>
          </>
        }
      >
        <BlockStack gap="400">
          {/**
           * A Select rather than radio buttons. Five options that are all
           * plausible and none of which changes the rest of the form is a
           * choice, not a branch — and a select stays one line on a phone.
           */}
          <Select
            label={t('createOrg.focus')}
            options={FOCUS_OPTIONS.map((entry) => ({
              value: entry.value,
              label: t(entry.labelKey, { brand: BRAND }),
            }))}
            value={focus}
            onChange={setFocus}
          />

          <Button variant="primary" size="large" fullWidth onClick={() => setStep('location')}>
            {t('createOrg.next')}
          </Button>
        </BlockStack>
      </AuthShell>
    );
  }

  if (step === 'location') {
    return (
      <AuthShell
        brandName={BRAND}
        title={t('createOrg.location')}
        subtitle="auth.organization.region.sub"
      >
        <BlockStack gap="400">
          <Select
            label={t('createOrg.country')}
            options={[...COUNTRIES]}
            value={country}
            onChange={setCountry}
          />

          <TextField
            size="large"
            label={t('createOrg.state')}
            value={region}
            onChange={setRegion}
            helpText={t('createOrg.state.help')}
          />

          <InlineStack align="space-between">
            {back('focus')}
            <Button variant="primary" onClick={() => setStep('details')}>
              {t('createOrg.next')}
            </Button>
          </InlineStack>
        </BlockStack>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={BRAND}
      title={t('createOrg.contact')}
      subtitle="auth.organization.name.sub"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() === '') {
            setError(t('state.name.required'));
            return;
          }
          if (!agreed) {
            setError(t('state.agreement.required'));
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            size="large"
            label={t('createOrg.businessName')}
            value={name}
            autoFocus
            onChange={setName}
            helpText={t('createOrg.businessName.help', { brand: BRAND })}
          />

          <InlineGrid columns={2} gap="300">
            <TextField size="large" label={t('createOrg.jobTitle')} value={jobTitle} onChange={setJobTitle} />
            <TextField
              size="large"
              label={t('createOrg.website')}
              type="url"
              value={websiteUrl}
              onChange={setWebsiteUrl}
              placeholder={t('createOrg.website.placeholder')}
            />
          </InlineGrid>

          {/**
           * The agreement blocks the button rather than being implied by
           * pressing it. "By continuing you agree" is fine for terms nobody
           * negotiates; a partner agreement is a commercial contract.
           */}
          <Checkbox
            label={<>{t('createOrg.agree')}</>}
            checked={agreed}
            onChange={setAgreed}
          />

          <InlineStack align="space-between">
            {back('location')}
            <Button submit variant="primary" loading={pending}>
              {t('createOrg.title')}
            </Button>
          </InlineStack>
        </BlockStack>
      </form>
    </AuthShell>
  );
}

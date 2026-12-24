'use client';

/**
 * Web · components/partners/CreateOrganization.tsx
 * Setting up a partner organization.
 *
 * Three steps on one address, which is what the captured reference does. The
 * steps are one transaction: nothing is written until the last one submits, so
 * an address that could be entered at step three would be one entered with
 * steps one and two unanswered.
 *
 * The cost is that a refresh starts over. A server that does not answer costs
 * nothing: the form comes back as it was, with every word in it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';

import {
  AuthShell,
  Banner,
  BlockStack,
  Button,
  Checkbox,
  InlineStack,
  Link,
  Spinner,
  TextField,
  themeMeta,
  useTranslate,
} from '@deservefirst/ui';
import {
  cleanPartnerProfile,
  EMPTY_PARTNER_PROFILE,
  partnerProfileProblem,
  type PartnerProfile,
} from '@deservefirst/contracts';

import { createPartnerOrganization } from '../../app/actions/partner-profile';
import { attempt } from '../../lib/content-attempt';
import { useFormWork } from '../platform/use-form-work';
import { useRefusalFocus } from '../use-refusal-focus';
import { ContactFields, FocusChoice, LocationFields } from './PartnerProfileFields';

const BRAND = themeMeta.platformName;

type Step = 'focus' | 'location' | 'details';

/** What a new organization is asked for. The rest says that it is optional. */
const ASKED = ['jobTitle', 'address1', 'city', 'contactEmail', 'phone'] as const;

export function CreateOrganization({
  countries,
  firstCountry,
}: {
  readonly countries: readonly { readonly value: string; readonly label: string }[];
  /** A first guess from the reader's browser, or null. */
  readonly firstCountry: string | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [step, setStep] = useState<Step>('focus');
  const [profile, setProfile] = useState<PartnerProfile>({
    ...EMPTY_PARTNER_PROFILE,
    countryCode: firstCountry,
  });
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [made, setMade] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null);
  const [pending, work] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);

  const change = (part: Partial<PartnerProfile>) => {
    setProfile((current) => ({ ...current, ...part }));
    if (problem && problem.field in part) setProblem(null);
  };
  const goTo = (to: Step) => {
    setStep(to);
    setError(null);
  };
  /** Beside its field, on the step that has the field. */
  const refuse = (field: string, text: string) => {
    if (field === 'focus') setStep('focus');
    if (field === 'countryCode' || field === 'region') setStep('location');
    setProblem({ field, text });
  };

  const create = () => {
    setError(null);
    setProblem(null);
    if (name.trim() === '') return refuse('name', t('partner.error.required'));
    const clean = { ...EMPTY_PARTNER_PROFILE, ...cleanPartnerProfile({ ...profile }) };
    const missing = ASKED.find((field) => clean[field] === null);
    if (missing) return refuse(missing, t('partner.error.required'));
    const wrong = partnerProfileProblem(clean);
    if (wrong) return refuse(wrong.field, t(wrong.reason, wrong.params));

    work(async () => {
      const result = await attempt(() => createPartnerOrganization({ name, profile: clean, agreed }), true);
      if (!result.ok || !result.data) {
        const text = t(result.reason ?? 'state.actionFailed', result.params);
        if (result.field) refuse(result.field, text);
        else setError(text);
        return;
      }
      setMade(true);
      router.push(`/partners/${result.data.id}`);
      router.refresh();
    });
  };

  const foot = (to: Step | null, next: ReactNode) => (
    <InlineStack align={to ? 'space-between' : 'end'} blockAlign="center">
      {to ? <Link onClick={() => goTo(to)}>{t('createOrg.back')}</Link> : null}
      {next}
    </InlineStack>
  );
  const onSubmit = (go: () => void) => (event: FormEvent) => {
    event.preventDefault();
    go();
  };

  if (pending || made) {
    return (
      <AuthShell brandName={BRAND} title={t('createOrg.creating')} subtitle="createOrg.creating.sub">
        <InlineStack align="center">
          <Spinner accessibilityLabel={t('createOrg.creating')} />
        </InlineStack>
      </AuthShell>
    );
  }

  if (step === 'focus') {
    const question = t('partner.focus.question', { brand: BRAND });
    return (
      <AuthShell
        brandName={BRAND}
        title={question}
        subtitle="auth.organization.goal.sub"
        pageNote={
          <>
            {t('createOrg.notOwner')} <Link url="/partners/signup">{t('createOrg.joinTeam')}</Link>
          </>
        }
      >
        <form onSubmit={onSubmit(() => goTo('location'))}>
          <BlockStack gap="400">
            {problem?.field === 'focus' ? <Banner tone="critical">{problem.text}</Banner> : null}
            <FocusChoice value={profile.focus} label={question} onChange={(focus) => change({ focus })} />
            {foot(
              null,
              <Button submit variant="primary" disabled={!profile.focus}>
                {t('createOrg.next')}
              </Button>,
            )}
          </BlockStack>
        </form>
      </AuthShell>
    );
  }

  if (step === 'location') {
    return (
      <AuthShell brandName={BRAND} title={t('createOrg.location')} subtitle="auth.organization.region.sub">
        <form
          onSubmit={onSubmit(() => {
            if (profile.countryCode) goTo('details');
            else refuse('countryCode', t('partner.error.required'));
          })}
        >
          <BlockStack gap="400">
            <LocationFields size="large" profile={profile} countries={countries} problem={problem} onChange={change} />
            {foot('focus', <Button submit variant="primary">{t('createOrg.next')}</Button>)}
          </BlockStack>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell brandName={BRAND} title={t('createOrg.contact')} subtitle="auth.organization.name.sub">
      <form noValidate onSubmit={onSubmit(create)}>
        <BlockStack gap="400">
          {error ? (
            <div ref={reason} tabIndex={-1}>
              <Banner tone="critical">{error}</Banner>
            </div>
          ) : null}

          <TextField
            size="large"
            label={t('createOrg.businessName')}
            value={name}
            autoFocus
            maxLength={255}
            autoComplete="organization"
            error={problem?.field === 'name' ? problem.text : undefined}
            onChange={(value) => {
              setName(value);
              if (problem?.field === 'name') setProblem(null);
            }}
            helpText={t('createOrg.businessName.help', { brand: BRAND })}
          />
          <ContactFields size="large" profile={profile} problem={problem} onChange={change} />

          {/* The button waits for it: this is agreed to, not implied by pressing. */}
          <Checkbox label={t('createOrg.agree', { brand: BRAND })} checked={agreed} onChange={setAgreed} />

          {foot(
            'location',
            <Button submit variant="primary" disabled={!agreed}>
              {t('createOrg.title')}
            </Button>,
          )}
        </BlockStack>
      </form>
    </AuthShell>
  );
}

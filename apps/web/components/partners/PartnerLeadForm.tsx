'use client';

/**
 * Web · components/partners/PartnerLeadForm.tsx
 * Putting a merchant forward, one form for each kind of lead.
 *
 * It asks what the API requires for that kind and checks it with the same
 * rules before sending. A refusal stands at its field and keeps every word.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';

import {
  cleanPartnerLead, partnerLeadProblem, PARTNER_LEAD_MAX, PARTNER_LEAD_OPPORTUNITIES, partnerPaths, regionsOf,
  requiredLeadFields, type PartnerLeadAnswers, type PartnerLeadField, type PartnerLeadKind,
} from '@deservefirst/contracts';
import {
  Banner, BlockStack, Button, Card, enumLabel, InlineGrid, InlineStack, Page, Select, Text, TextField, themeMeta, toast,
  useLocale, useTranslate,
} from '@deservefirst/ui';

import { submitPartnerLead } from '../../app/actions/partner-records';
import { attempt } from '../../lib/content-attempt';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';
import { useRefusalFocus } from '../use-refusal-focus';

const EMPTY: PartnerLeadAnswers = {
  onPlatform: null, firstName: null, lastName: null, email: null, phone: null, businessName: null,
  website: null, countryCode: null, region: null, opportunity: null, note: null,
};
const FORM = 'partner-lead';

export function PartnerLeadForm({ partnerId, kind, countries }: {
  readonly partnerId: string;
  readonly kind: PartnerLeadKind;
  readonly countries: readonly { readonly value: string; readonly label: string }[];
}) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const [lead, setLead] = useState(EMPTY);
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, work] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);
  const group = useId();
  useUnsavedChanges(!sent && Object.values(lead).some((value) => value !== null));

  const required = requiredLeadFields(kind);
  const label = (field: PartnerLeadField, key: string) =>
    required.includes(field) ? t(key) : t('partner.profile.optional', { field: t(key) });
  const change = (part: Partial<PartnerLeadAnswers>) => {
    setLead((current) => ({ ...current, ...part }));
    if (problem && problem.field in part) setProblem(null);
  };
  const errorAt = (field: PartnerLeadField) => (problem?.field === field ? problem.text : undefined);
  const field = (name: PartnerLeadField, key: string) => ({
    label: label(name, key),
    value: lead[name] ?? '',
    disabled: pending,
    maxLength: PARTNER_LEAD_MAX[name],
    required: required.includes(name),
    error: errorAt(name),
    onChange: (value: string) => change({ [name]: value || null }),
  });
  const [title, question] = [t(`partner.lead.new.${kind}`), t(`partner.lead.opportunity.${kind}`)];
  const country = label('countryCode', 'createOrg.country');
  const choose = { value: '', label: t('partner.profile.choose') };
  const regions = regionsOf(lead.countryCode, locale);
  const list = partnerPaths.leads(partnerId);
  /** The first answer decides whether the rest is asked at all. */
  const open = kind !== 'plus' || lead.onPlatform !== null;

  const submit = () => {
    setError(null);
    setProblem(null);
    const clean = cleanPartnerLead(kind, { ...lead });
    const wrong = partnerLeadProblem(kind, clean);
    if (wrong) return setProblem({ field: wrong.field, text: t(wrong.reason, wrong.params) });
    work(async () => {
      const result = await attempt(() => submitPartnerLead(partnerId, kind, clean), true);
      if (!result.ok) {
        const text = t(result.reason ?? 'state.actionFailed', result.params);
        if (result.field) setProblem({ field: result.field, text });
        else setError(text);
        return;
      }
      setSent(true);
      toast(t('partner.lead.sent'));
      router.push(list);
    });
  };

  return (
    <Page
      narrowWidth
      title={title}
      backAction={{ content: t('nav.partner.leads'), url: list }}
    >
      <BlockStack form={FORM} gap="400">
        {error ? (
          <div ref={reason} tabIndex={-1}>
            <Banner tone="critical" title={t('state.actionFailed')}><Text as="p">{error}</Text></Banner>
          </div>
        ) : null}

        {kind === 'plus' ? (
          <Card title={t('partner.lead.merchantStatus')}>
            <fieldset className="df-opchoice" disabled={pending}>
              <legend><Text as="span">{t('partner.lead.onPlatform', { brand: themeMeta.platformName })}</Text></legend>
              {['yes', 'no'].map((answer) => (
                <label key={answer} htmlFor={`${group}-${answer}`}>
                  <input
                    type="radio"
                    id={`${group}-${answer}`}
                    name={group}
                    checked={lead.onPlatform === answer}
                    onChange={() => change({ onPlatform: answer })}
                  />
                  <Text>{t(`partner.lead.${answer}`)}</Text>
                </label>
              ))}
            </fieldset>
          </Card>
        ) : null}

        {open ? (
          <>
            <Card title={t('partner.lead.contact')} description={t('partner.lead.contact.help')}>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
                <TextField {...field('firstName', 'partner.lead.firstName')} autoComplete="off" />
                <TextField {...field('lastName', 'partner.lead.lastName')} autoComplete="off" />
                <TextField {...field('email', 'partner.lead.email')} type="email" autoComplete="off" />
                <TextField {...field('phone', 'partner.profile.phone')} type="tel" autoComplete="off" />
              </InlineGrid>
            </Card>

            <Card title={t('partner.lead.business')}>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
                <TextField {...field('businessName', 'createOrg.businessName')} autoComplete="off" />
                <TextField
                  {...field('website', 'createOrg.website')}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  helpText={kind === 'pos' ? t('partner.lead.website.help') : undefined}
                />
                <Select
                  label={country}
                  options={[choose, ...countries]}
                  value={lead.countryCode ?? ''}
                  disabled={pending}
                  error={errorAt('countryCode')}
                  // A region of the last country is not one of this.
                  onChange={(value) => change({ countryCode: value || null, region: null })}
                />
                {regions.length > 0 ? (
                  <Select
                    label={label('region', 'createOrg.state')}
                    options={[choose, ...regions]}
                    value={lead.region ?? ''}
                    disabled={pending}
                    error={errorAt('region')}
                    onChange={(value) => change({ region: value || null })}
                  />
                ) : (
                  <TextField {...field('region', 'createOrg.state')} disabled={pending || !lead.countryCode} autoComplete="off" />
                )}
              </InlineGrid>
            </Card>

            <Card title={t('partner.lead.opportunity')}>
              <BlockStack gap="400">
                <Select
                  label={question}
                  options={[choose, ...PARTNER_LEAD_OPPORTUNITIES[kind].map((value) => ({
                    value, label: enumLabel(t, 'partner.lead.answer', value),
                  }))]}
                  value={lead.opportunity ?? ''}
                  disabled={pending}
                  error={errorAt('opportunity')}
                  onChange={(value) => change({ opportunity: value || null })}
                />
                <TextField {...field('note', 'partner.lead.note')} multiline={4} autoComplete="off" />
              </BlockStack>
            </Card>

            <InlineStack gap="200" align="end">
              <Button url={list} disabled={pending}>{t('platform.cancel')}</Button>
              <Button variant="primary" submit loading={pending} disabled={pending} onClick={submit}>{t('partner.lead.send')}</Button>
            </InlineStack>
          </>
        ) : null}
      </BlockStack>
    </Page>
  );
}

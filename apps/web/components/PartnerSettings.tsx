'use client';

/**
 * Web · components/PartnerSettings.tsx
 * The partner organization's own settings.
 *
 * Whoever may change them sees and corrects what the organization says about
 * itself. Any other seat is told that, and is sent none of it by the server.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  Banner,
  BlockStack,
  Card,
  ContextualSaveBar,
  InlineGrid,
  Link,
  Page,
  Text,
  TextField,
  useLocale,
  useTranslate,
} from '@deservefirst/ui';
import {
  cleanPartnerProfile,
  EMPTY_PARTNER_PROFILE,
  PARTNER_PROFILE_FIELDS,
  partnerPaths,
  partnerProfileProblem,
  type PartnerProfile,
} from '@deservefirst/contracts';

import { savePartnerSettings } from '../app/actions/partner-profile';
import { attempt } from '../lib/content-attempt';
import type { PartnerDto } from '../lib/partner-profile';
import { ContactFields, FocusSelect, LocationFields } from './partners/PartnerProfileFields';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { useRefusalFocus } from './use-refusal-focus';

export interface PartnerSettingsProps {
  readonly partner: PartnerDto;
  readonly countries: readonly { readonly value: string; readonly label: string }[];
  readonly role: 'owner' | 'admin' | 'member';
  /** The server's answer about this seat; the same set the rail is filtered by. */
  readonly permissions: readonly string[];
}

/** Enter in any field saves, as the bar does. */
const FORM = 'partner-settings';

export function PartnerSettings({ partner, countries, role, permissions }: PartnerSettingsProps) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const editable = partner.profile !== null;

  /** What is stored, as far as this screen knows. */
  const [base, setBase] = useState(partner);
  const [name, setName] = useState(partner.name);
  const [websiteUrl, setWebsiteUrl] = useState(partner.websiteUrl ?? '');
  const [profile, setProfile] = useState(partner.profile ?? EMPTY_PARTNER_PROFILE);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null);
  const [pending, work] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);

  const show = (record: PartnerDto) => {
    setBase(record);
    setName(record.name);
    setWebsiteUrl(record.websiteUrl ?? '');
    setProfile(record.profile ?? EMPTY_PARTNER_PROFILE);
    setError(null);
    setProblem(null);
  };

  const stored = base.profile ?? EMPTY_PARTNER_PROFILE;
  const dirty =
    editable &&
    (name !== base.name ||
      websiteUrl !== (base.websiteUrl ?? '') ||
      PARTNER_PROFILE_FIELDS.some((field) => profile[field] !== stored[field]));
  useUnsavedChanges(dirty);
  // Read again after a save or by "Reload": taken over while nothing is being typed.
  if (partner.version > base.version && !dirty && !pending) show(partner);

  const change = (part: Partial<PartnerProfile>) => {
    setProfile((current) => ({ ...current, ...part }));
    if (problem && problem.field in part) setProblem(null);
  };

  const save = () => {
    setError(null);
    setProblem(null);
    if (name.trim() === '') return setProblem({ field: 'name', text: t('partner.error.required') });
    const clean = { ...EMPTY_PARTNER_PROFILE, ...cleanPartnerProfile({ ...profile }) };
    const wrong = partnerProfileProblem(clean);
    if (wrong) return setProblem({ field: wrong.field, text: t(wrong.reason, wrong.params) });

    const next = { name: name.trim(), websiteUrl: websiteUrl.trim() || null, profile: clean };
    work(async () => {
      const result = await attempt(() => savePartnerSettings(partner.id, { ...next, version: base.version }));
      if (!result.ok || !result.data) {
        const text = result.conflict
          ? t('partner.error.changed')
          : t(result.reason ?? 'state.actionFailed', result.params);
        if (result.field) setProblem({ field: result.field, text });
        else setError(text);
        return;
      }
      show({ ...base, ...next, version: result.data.version });
      router.refresh();
    });
  };

  const fields = { profile, problem, disabled: pending, onChange: change };

  return (
    <Page title={t('nav.partner.settings')} subtitle={t('page.partnerSettings.sub', { name: base.name })}>
      {dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, loading: pending, disabled: pending, formId: FORM }}
          discardAction={{ onAction: () => show(base) }}
        />
      ) : null}
      <BlockStack form={FORM} gap="400">
        {error ? (
          <div ref={reason} tabIndex={-1}>
            <Banner tone="critical" title={t('state.actionFailed')}>
              <Text as="p">{error}</Text>
            </Banner>
          </div>
        ) : null}

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              {t('partner.settings.organization')}
            </Text>
            {editable ? (
              <>
                <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
                  <TextField
                    label={t('createOrg.businessName')}
                    value={name}
                    disabled={pending}
                    maxLength={255}
                    autoComplete="organization"
                    error={problem?.field === 'name' ? problem.text : undefined}
                    onChange={setName}
                  />
                  <TextField
                    label={t('partner.profile.optional', { field: t('createOrg.website') })}
                    type="url"
                    value={websiteUrl}
                    disabled={pending}
                    maxLength={255}
                    autoComplete="url"
                    placeholder={t('createOrg.website.placeholder')}
                    error={problem?.field === 'websiteUrl' ? problem.text : undefined}
                    onChange={setWebsiteUrl}
                  />
                </InlineGrid>
                <FocusSelect {...fields} />
              </>
            ) : (
              <Text as="p">{base.name}</Text>
            )}
            <Text as="p" tone="subdued">
              {t('partner.settings.seat', { role: t(`team.role.${role}`) })}
            </Text>
            {editable ? null : (
              <Text as="p" tone="subdued">
                {t('partner.settings.contact.ownerOnly')}
              </Text>
            )}
          </BlockStack>
        </Card>

        {editable ? (
          <Card>
            <BlockStack gap="400">
              <BlockStack gap="100">
                <Text as="h2" variant="headingMd">
                  {t('partner.settings.contact')}
                </Text>
                <Text as="p" tone="subdued">
                  {t('partner.settings.contact.help')}
                </Text>
              </BlockStack>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
                <LocationFields {...fields} countries={countries} />
              </InlineGrid>
              <ContactFields {...fields} />
              {base.agreedAt ? (
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('partner.settings.agreedAt', {
                    date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
                      new Date(base.agreedAt),
                    ),
                  })}
                </Text>
              ) : null}
            </BlockStack>
          </Card>
        ) : null}

        <Card>
          <BlockStack gap="200" inlineAlign="start">
            <Text as="h2" variant="headingMd">
              {t('partner.settings.people')}
            </Text>
            {permissions.includes('partner.staff.manage') ? (
              <Link url={partnerPaths.team(partner.id)}>{t('partner.settings.team')}</Link>
            ) : (
              <Text as="p" tone="subdued">
                {t('partner.settings.ownerOnly')}
              </Text>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              {t('partner.settings.api')}
            </Text>
            <Text as="p" tone="subdued">
              {t('partner.settings.api.body')}
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}

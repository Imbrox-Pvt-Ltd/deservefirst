'use client';

/**
 * Web · components/partners/PartnerProfileFields.tsx
 * What a partner organization says about itself, as fields.
 *
 * The same ones in the form that makes it and in its settings, so that nobody
 * is asked for something there that they cannot find and correct here.
 * Layer: web.
 */

import { useId } from 'react';

import { BlockStack, InlineGrid, Select, Text, TextField, themeMeta, useLocale, useTranslate } from '@deservefirst/ui';
import {
  PARTNER_FOCUSES,
  PARTNER_PROFILE_MAX,
  regionsOf,
  type PartnerFocus,
  type PartnerProfile,
} from '@deservefirst/contracts';

const FOCUS_WORDS: Readonly<Record<PartnerFocus, string>> = {
  'build-stores': 'partner.focus.buildStores',
  'build-apps': 'partner.focus.buildApps',
  'build-themes': 'partner.focus.buildThemes',
  services: 'partner.focus.services',
  other: 'partner.focus.other',
};

export interface ProfileFieldsProps {
  readonly profile: PartnerProfile;
  readonly onChange: (part: Partial<PartnerProfile>) => void;
  readonly disabled?: boolean;
  /** `large` where a whole page is one question, as on the way in. */
  readonly size?: 'large';
  /** What is wrong, and where. */
  readonly problem?: { readonly field: string; readonly text: string } | null;
}

const errorAt = ({ problem }: ProfileFieldsProps, field: string) =>
  problem?.field === field ? problem.text : undefined;

/** The question is the title of the step, so the group is named by it. */
export function FocusChoice({ value, label, onChange }: {
  readonly value: PartnerFocus | null;
  readonly label: string;
  readonly onChange: (focus: PartnerFocus) => void;
}) {
  const t = useTranslate();
  const id = useId();
  return (
    <fieldset className="df-opchoice" aria-label={label}>
      {PARTNER_FOCUSES.map((focus) => (
        <label key={focus} htmlFor={`${id}-${focus}`}>
          <input
            type="radio"
            id={`${id}-${focus}`}
            name={id}
            checked={value === focus}
            onChange={() => onChange(focus)}
          />
          <Text>{t(FOCUS_WORDS[focus], { brand: themeMeta.platformName })}</Text>
        </label>
      ))}
    </fieldset>
  );
}

export function FocusSelect(props: ProfileFieldsProps) {
  const t = useTranslate();
  return (
    <Select
      label={t('createOrg.focus')}
      options={[
        { value: '', label: t('partner.profile.choose') },
        ...PARTNER_FOCUSES.map((focus) => ({
          value: focus,
          label: t(FOCUS_WORDS[focus], { brand: themeMeta.platformName }),
        })),
      ]}
      value={props.profile.focus ?? ''}
      disabled={props.disabled}
      error={errorAt(props, 'focus')}
      onChange={(value) => props.onChange({ focus: (value || null) as PartnerFocus | null })}
    />
  );
}

export function LocationFields(props: ProfileFieldsProps & {
  /** By name in the reader's language, worked out on the server. */
  readonly countries: readonly { readonly value: string; readonly label: string }[];
}) {
  const t = useTranslate();
  const locale = useLocale();
  const { profile, onChange, countries, disabled, size } = props;
  const regions = regionsOf(profile.countryCode, locale);
  const choose = { value: '', label: t('partner.profile.choose') };
  return (
    <>
      <Select
        size={size}
        label={t('createOrg.country')}
        options={[choose, ...countries]}
        value={profile.countryCode ?? ''}
        disabled={disabled}
        error={errorAt(props, 'countryCode')}
        // A region of the last country is not one of this.
        onChange={(value) => onChange({ countryCode: value || null, region: null })}
      />
      {regions.length > 0 ? (
        <Select
          size={size}
          label={t('createOrg.state')}
          options={[choose, ...regions]}
          value={profile.region ?? ''}
          disabled={disabled}
          error={errorAt(props, 'region')}
          onChange={(value) => onChange({ region: value || null })}
        />
      ) : (
        <TextField
          size={size}
          label={t('partner.profile.optional', { field: t('createOrg.state') })}
          value={profile.region ?? ''}
          disabled={disabled || !profile.countryCode}
          maxLength={PARTNER_PROFILE_MAX.region}
          autoComplete="address-level1"
          error={errorAt(props, 'region')}
          onChange={(value) => onChange({ region: value || null })}
        />
      )}
    </>
  );
}

type Written = Exclude<keyof PartnerProfile, 'focus' | 'countryCode' | 'region'>;

const WHERE: readonly Written[] = ['jobTitle', 'address1', 'address2', 'city', 'postalCode'];
const HOW: readonly Written[] = ['contactEmail', 'phone', 'linkedinUrl', 'facebookUrl'];
/** Many countries have no postal code, so nobody is held up for one. */
const OPTIONAL: readonly Written[] = ['address2', 'postalCode', 'linkedinUrl', 'facebookUrl'];

const FILLED_BY: Readonly<Record<Written, string>> = {
  jobTitle: 'organization-title',
  address1: 'address-line1',
  address2: 'address-line2',
  city: 'address-level2',
  postalCode: 'postal-code',
  contactEmail: 'email',
  phone: 'tel',
  linkedinUrl: 'off',
  facebookUrl: 'off',
};

const TYPES: Partial<Record<Written, 'email' | 'tel' | 'url'>> = {
  contactEmail: 'email', phone: 'tel', linkedinUrl: 'url', facebookUrl: 'url',
};

/** Two columns that are read one after the other, and one column on a phone. */
export function ContactFields(props: ProfileFieldsProps) {
  const t = useTranslate();
  const field = (name: Written) => {
    const label = t(`partner.profile.${name}`);
    return (
      <TextField
        key={name}
        size={props.size}
        label={OPTIONAL.includes(name) ? t('partner.profile.optional', { field: label }) : label}
        type={TYPES[name] ?? 'text'}
        value={props.profile[name] ?? ''}
        disabled={props.disabled}
        maxLength={PARTNER_PROFILE_MAX[name]}
        autoComplete={FILLED_BY[name]}
        error={errorAt(props, name)}
        placeholder={TYPES[name] === 'url' ? t('createOrg.website.placeholder') : undefined}
        onChange={(value) => props.onChange({ [name]: value || null })}
      />
    );
  };
  return (
    <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
      <BlockStack gap="400">{WHERE.map(field)}</BlockStack>
      <BlockStack gap="400">{HOW.map(field)}</BlockStack>
    </InlineGrid>
  );
}

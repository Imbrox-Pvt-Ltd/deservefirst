'use client';

/**
 * Web · components/settings-pages/BrandSettings.tsx
 * The store's brand: its pictures, colours, words and profiles elsewhere.
 *
 * A theme reads all of it as `shop.brand`. The list at the top says what there
 * is to add and what is done, and leads to each part. Layer: web.
 */

import {
  BRAND_COLORS, BRAND_IMAGES, BRAND_LIMITS, SOCIAL_NETWORKS, SOCIAL_NETWORK_KEYS, brandColorFrom,
  type BrandColor, type BrandImage, type BrandPicture, type SocialNetwork, type StoreBrandDto,
} from '@deservefirst/contracts';
import {
  Banner, Button, Icon, InlineGrid, InlineStack, Link, RADIUS, SettingsCard, Text, TextField, color, useTranslate, type IconName,
} from '@deservefirst/ui';
import { useState } from 'react';

import { saveStoreBrand } from '../../app/actions/settings-pages';
import type { SettingsPage } from '../../lib/settings-pages';
import { FilePicker } from '../FilePicker';
import { SaveFrame } from '../content/SaveFrame';
import { changed, useSettingsForm } from './use-settings-form';

type Texts<K extends string> = Readonly<Record<K, string>>;
interface Form {
  readonly images: Readonly<Record<BrandImage, string | null>>;
  readonly colors: Texts<BrandColor>;
  readonly slogan: string;
  readonly shortDescription: string;
  readonly socialLinks: Texts<SocialNetwork>;
}

const formOf = (brand: StoreBrandDto): Form => ({
  images: brand.images,
  colors: Object.fromEntries(BRAND_COLORS.map((key) => [key, brand.colors[key] ?? ''])) as Form['colors'],
  slogan: brand.slogan ?? '',
  shortDescription: brand.shortDescription ?? '',
  socialLinks: Object.fromEntries(SOCIAL_NETWORK_KEYS.map((key) => [key, brand.socialLinks[key] ?? ''])) as Form['socialLinks'],
});

/** Each part by itself, so what somebody else changed in another one stays. */
function changesOf(form: Form, saved: Form) {
  const parts = {
    images: changed(form.images, saved.images),
    colors: changed(form.colors, saved.colors),
    socialLinks: changed(form.socialLinks, saved.socialLinks),
  };
  return {
    ...Object.fromEntries(Object.entries(parts).filter(([, part]) => Object.keys(part).length > 0)),
    ...(form.slogan === saved.slogan ? {} : { slogan: form.slogan }),
    ...(form.shortDescription === saved.shortDescription ? {} : { shortDescription: form.shortDescription }),
  };
}

type Part = 'logo' | 'squareLogo' | 'colors' | 'coverImage' | 'slogan' | 'shortDescription' | 'socialLinks';
const PARTS: readonly { readonly group: 'essential' | 'additional'; readonly of: readonly (readonly [Part, IconName])[] }[] = [
  { group: 'essential', of: [['logo', 'image'], ['squareLogo', 'image'], ['colors', 'themes']] },
  { group: 'additional', of: [['coverImage', 'image'], ['slogan', 'text'], ['shortDescription', 'text'], ['socialLinks', 'link']] },
];
const anchor = (part: Part) => `brand-${part}`;

const isFilled = (form: Form, part: Part): boolean => {
  if (part === 'colors' || part === 'socialLinks') return Object.values(form[part]).some((value) => value !== '');
  if (part === 'slogan' || part === 'shortDescription') return form[part] !== '';
  return form.images[part] !== null;
};

export function BrandSettings({ page, canManage }: {
  readonly page: Extract<SettingsPage, { kind: 'branding' }>;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const [pictures, setPictures] = useState<Readonly<Record<string, BrandPicture>>>(() =>
    Object.fromEntries(Object.values(page.brand.pictures).flatMap((picture) => (picture ? [[picture.id, picture]] : []))),
  );
  const { form, set, errorFor, frame, save } = useSettingsForm<Form, StoreBrandDto>({
    given: formOf(page.brand),
    send: (typed, saved) => saveStoreBrand(changesOf(typed, saved)),
    formOf,
  });
  const locked = !canManage || frame.saving;

  const picture = (key: BrandImage) => (
    <BrandPictureField
      key={key}
      name={key}
      picture={form.images[key] === null ? null : (pictures[form.images[key]] ?? 'gone')}
      disabled={locked}
      mayChoose={page.mayChooseFiles}
      error={errorFor(`images.${key}`)}
      onChange={(chosen) => {
        if (chosen) setPictures((known) => ({ ...known, [chosen.id]: chosen }));
        set({ images: { ...form.images, [key]: chosen?.id ?? null } });
      }}
    />
  );
  const colorField = (key: BrandColor) => (
    <TextField
      key={key}
      label={t(`settings.brand.color.${key}`)}
      value={form.colors[key]}
      monospaced
      maxLength={7}
      placeholder="#1a2b3c"
      autoComplete="off"
      disabled={locked}
      onChange={(value) => set({ colors: { ...form.colors, [key]: value } })}
      error={errorFor(`colors.${key}`)}
      connectedRight={
        <input
          type="color"
          aria-label={t('customField.color.pick', { name: t(`settings.brand.color.${key}`) })}
          // It always shows a colour; white looks the least like one was chosen.
          value={brandColorFrom(form.colors[key]) ?? '#ffffff'}
          disabled={locked}
          onChange={(event) => set({ colors: { ...form.colors, [key]: event.target.value } })}
          style={{ width: 44, minHeight: 32, padding: 2 }}
        />
      }
    />
  );

  return (
    <SaveFrame {...frame}>
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <form
        noValidate
        style={{ display: 'grid', gap: 'inherit' }}
        onSubmit={(event) => { event.preventDefault(); save(); }}
      >
        <SettingsCard>
          <Text as="h2" variant="headingMd">{t('settings.brand.what')}</Text>
          {PARTS.map(({ group, of }) => (
            <section key={group} aria-labelledby={`brand-${group}`}>
              <h3 id={`brand-${group}`} style={{ margin: 0 }}>
                <Text as="span" variant="headingSm">{t(`settings.brand.${group}`)}</Text>
              </h3>
              <Text as="p" tone="subdued">{t(`settings.brand.${group}.help`)}</Text>
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
                {of.map(([part, icon]) => (
                  <li key={part} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 32 }}>
                    <Icon name={icon} size={16} outline />
                    <Link url={`#${anchor(part)}`} removeUnderline>{t(`settings.brand.${part}`)}</Link>
                    {isFilled(form, part) ? <Text as="span" tone="subdued" variant="bodySm">{t('settings.brand.added')}</Text> : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </SettingsCard>

        <SettingsCard title={t('settings.brand.logos')} description={t('settings.brand.logos.help')}>
          {picture('logo')}
          {picture('squareLogo')}
        </SettingsCard>

        <SettingsCard title={t('settings.brand.colors')} description={t('settings.brand.colors.help')}>
          <div id={anchor('colors')}>
            <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">{BRAND_COLORS.map(colorField)}</InlineGrid>
          </div>
        </SettingsCard>

        <SettingsCard title={t('settings.brand.coverImage')} description={t('settings.brand.coverImage.help')}>
          {picture('coverImage')}
        </SettingsCard>

        <SettingsCard title={t('settings.brand.words')}>
          <div id={anchor('slogan')}>
            <TextField
              label={t('settings.brand.slogan')}
              helpText={t('settings.brand.slogan.help')}
              value={form.slogan}
              maxLength={BRAND_LIMITS.slogan}
              showCount
              autoComplete="off"
              disabled={locked}
              onChange={(slogan) => set({ slogan })}
              error={errorFor('slogan')}
            />
          </div>
          <div id={anchor('shortDescription')}>
            <TextField
              label={t('settings.brand.shortDescription')}
              helpText={t('settings.brand.shortDescription.help')}
              value={form.shortDescription}
              maxLength={BRAND_LIMITS.shortDescription}
              showCount
              autoComplete="off"
              disabled={locked}
              onChange={(shortDescription) => set({ shortDescription })}
              error={errorFor('shortDescription')}
            />
          </div>
        </SettingsCard>

        <SettingsCard title={t('settings.brand.socialLinks')} description={t('settings.brand.socialLinks.help')}>
          <div id={anchor('socialLinks')} style={{ display: 'grid', gap: 16 }}>
            {SOCIAL_NETWORK_KEYS.map((network) => (
              <TextField
                key={network}
                label={SOCIAL_NETWORKS[network].label}
                inputMode="url"
                placeholder={`https://${SOCIAL_NETWORKS[network].hosts[0]}/…`}
                value={form.socialLinks[network]}
                maxLength={BRAND_LIMITS.link}
                autoComplete="off"
                disabled={locked}
                onChange={(link) => set({ socialLinks: { ...form.socialLinks, [network]: link } })}
                error={errorFor(`socialLinks.${network}`)}
              />
            ))}
          </div>
        </SettingsCard>
        <button type="submit" hidden />
      </form>
    </SaveFrame>
  );
}

function BrandPictureField({ name, picture, disabled, mayChoose, error, onChange }: {
  readonly name: BrandImage;
  /** `gone`: one was chosen, and has left the library since. */
  readonly picture: BrandPicture | 'gone' | null;
  readonly disabled: boolean;
  /** Choosing takes the right to look in the library. */
  readonly mayChoose: boolean;
  readonly error?: string;
  onChange(picture: BrandPicture | null): void;
}) {
  const t = useTranslate();
  const [choosing, setChoosing] = useState(false);
  const label = t(`settings.brand.${name}`);
  return (
    <div id={anchor(name)} role="group" aria-label={label} style={{ display: 'grid', gap: 8 }}>
      <Text as="h3" variant="headingSm">{label}</Text>
      <Text as="p" tone="subdued" variant="bodySm">{t(`settings.brand.${name}.hint`)}</Text>
      <div
        style={{
          display: 'grid', placeItems: 'center', minHeight: 120, padding: 12, borderRadius: RADIUS['200'],
          border: `1px dashed ${color('border')}`, background: color('surfaceSecondary'),
        }}
      >
        {picture === 'gone' ? (
          <Text as="p" tone="critical">{t('settings.brand.image.gone')}</Text>
        ) : picture ? (
          <img src={picture.url} alt={picture.alt || label} style={{ maxWidth: '100%', maxHeight: 160, objectFit: 'contain' }} />
        ) : (
          <Text as="p" tone="subdued">{t('settings.brand.image.none')}</Text>
        )}
      </div>
      {error ? <Text as="p" tone="critical" variant="bodySm">{error}</Text> : null}
      <InlineStack gap="200">
        {mayChoose ? (
          <Button
            disabled={disabled}
            accessibilityLabel={t('staff.actionFor', { action: t(picture ? 'settings.brand.image.replace' : 'settings.brand.image.add'), name: label })}
            onClick={() => setChoosing(true)}
          >
            {t(picture ? 'settings.brand.image.replace' : 'settings.brand.image.add')}
          </Button>
        ) : null}
        {picture ? (
          <Button
            variant="tertiary"
            disabled={disabled}
            accessibilityLabel={t('staff.actionFor', { action: t('settings.brand.image.remove'), name: label })}
            onClick={() => onChange(null)}
          >
            {t('settings.brand.image.remove')}
          </Button>
        ) : null}
      </InlineStack>
      <FilePicker
        open={choosing}
        accept="image/*"
        onClose={() => setChoosing(false)}
        onSelect={({ id, url, alt }) => onChange({ id, url, alt })}
      />
    </div>
  );
}

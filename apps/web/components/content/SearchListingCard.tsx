'use client';

/**
 * Web · components/content/SearchListingCard.tsx
 * How this record reads in a search result, as it is being written.
 *
 * Part of the form rather than a panel with its own button: the title, the
 * address and the snippet are one decision, and Discard has to undo all three.
 * The advice about length never refuses anything — a search engine cuts a long
 * title, and whether that matters is the writer's call.
 * Layer: web.
 */

import { useState } from 'react';

import {
  BlockStack, Box, Button, Card, Checkbox, InlineStack, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { mixesScripts, REDIRECT_PATH_LENGTH } from '@deservefirst/contracts';
import { handleFrom, REDIRECT_CHOICE_READY, type ListingForm } from '../../lib/content-admin';

const TITLE_ADVICE = 70;

/** One "leave a redirect" choice. A blog has two; a post and a page have one. */
export interface RedirectChoice {
  readonly labelKey: string;
  readonly checked: boolean;
  onChange(next: boolean): void;
}

export function SearchListingCard({
  value,
  onChange,
  address,
  onAddress,
  savedAddress,
  wasLive,
  path,
  fallbackTitle,
  fallbackDescription,
  descriptionAdvice,
  redirects,
  redirectNote,
  disabled,
  readOnly = false,
  errorFor,
}: {
  value: ListingForm;
  onChange(next: ListingForm): void;
  address: string;
  onAddress(next: string): void;
  /** Empty for a record that has never been saved. */
  savedAddress: string;
  /** Whether readers may already hold the old address. */
  wasLive: boolean;
  /** Everything before the handle, e.g. `/pages/`. */
  path: string;
  fallbackTitle: string;
  fallbackDescription: string;
  descriptionAdvice: number;
  redirects: readonly RedirectChoice[];
  /** One sentence above the choices, where their labels do not say enough. */
  redirectNote?: string;
  disabled?: boolean;
  /** The listing as it stands, with nothing offered to change it. */
  readOnly?: boolean;
  errorFor(field: string): string | undefined;
}) {
  const t = useTranslate();
  const [editing, setEditing] = useState(false);
  const fields = ['seo', 'seo.title', 'seo.description', 'seo.canonicalUrl', 'handle'];
  const refused = fields.some((field) => errorFor(field));
  const open = editing || refused;

  const set = (patch: Partial<ListingForm>) => onChange({ ...value, ...patch });
  const title = value.title.trim() || fallbackTitle.trim();
  const description = value.description.trim() || fallbackDescription;
  const shown = address.trim() || handleFrom(fallbackTitle);
  const moved = savedAddress !== '' && address.trim() !== savedAddress;
  const tooLong = Math.max(savedAddress.length, shown.length) + path.length > REDIRECT_PATH_LENGTH;
  const count = (length: number, max: number) => t('cms.listing.count', { length, max });

  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h2" variant="headingSm">
            {t('page.seo.title')}
          </Text>
          {readOnly ? null : (
            <Button size="slim" pressed={open} onClick={() => setEditing(!open)}>
              {t(open ? 'cms.listing.done' : 'cms.listing.edit')}
            </Button>
          )}
        </InlineStack>

        {title === '' && description === '' ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('cms.listing.empty')}
          </Text>
        ) : (
          <div data-listing-preview style={{ overflowWrap: 'anywhere' }}>
            <Box padding="300" background="surfaceSecondary" borderRadius="200">
              <BlockStack gap="100">
                <Text as="p" variant="bodySm" tone="subdued">{`${path}${shown}`}</Text>
                <Text as="p" variant="headingSm">
                  {title}
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {description || t('cms.listing.noDescription')}
                </Text>
              </BlockStack>
            </Box>
          </div>
        )}

        <div aria-live="polite">
          {title.length > TITLE_ADVICE ? (
            <Text as="p" tone="caution" variant="bodySm">
              {t('cms.listing.longTitle', { max: TITLE_ADVICE })}
            </Text>
          ) : null}
          {value.description.trim().length > descriptionAdvice ? (
            <Text as="p" tone="caution" variant="bodySm">
              {t('cms.listing.longDescription', { max: descriptionAdvice })}
            </Text>
          ) : null}
        </div>

        {open ? (
          <BlockStack gap="300">
            <TextField
              label={t('page.seo.pageTitle')}
              autoComplete="off"
              value={value.title}
              placeholder={fallbackTitle}
              disabled={disabled}
              onChange={(next) => set({ title: next })}
              helpText={count(title.length, TITLE_ADVICE)}
              error={errorFor('seo.title') ?? errorFor('seo')}
            />
            <TextField
              label={t('page.seo.metaDescription')}
              autoComplete="off"
              multiline={3}
              value={value.description}
              disabled={disabled}
              onChange={(next) => set({ description: next })}
              helpText={count(value.description.trim().length, descriptionAdvice)}
              error={errorFor('seo.description')}
            />
            <TextField
              label={t('page.field.handle')}
              prefix={path}
              autoComplete="off"
              value={address}
              placeholder={handleFrom(fallbackTitle)}
              disabled={disabled}
              onChange={(next) => onAddress(next.replace(/\s+/g, '-'))}
              helpText={mixesScripts(shown) ? t('cms.address.mixed') : undefined}
              error={errorFor('handle')}
            />
            {moved && wasLive ? (
              tooLong ? (
                <Text as="p" tone="caution" variant="bodySm">
                  {t('cms.redirect.tooLong', { max: REDIRECT_PATH_LENGTH })}
                </Text>
              ) : REDIRECT_CHOICE_READY ? (
                <>
                  {redirectNote ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {redirectNote}
                    </Text>
                  ) : null}
                  {redirects.map((choice) => (
                    <Checkbox
                      key={choice.labelKey}
                      label={t(choice.labelKey, { from: `${path}${savedAddress}` })}
                      checked={choice.checked}
                      disabled={disabled}
                      onChange={choice.onChange}
                    />
                  ))}
                </>
              ) : (
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('cms.redirect.always', { from: `${path}${savedAddress}` })}
                </Text>
              )
            ) : null}
            <TextField
              label={t('page.seo.canonical')}
              autoComplete="off"
              value={value.canonicalUrl}
              disabled={disabled}
              onChange={(next) => set({ canonicalUrl: next })}
              helpText={t('page.seo.canonical.help')}
              error={errorFor('seo.canonicalUrl')}
            />
            <Checkbox
              label={t('page.seo.noIndex')}
              checked={value.noIndex}
              disabled={disabled}
              onChange={(next) => set({ noIndex: next })}
              helpText={t('page.seo.noIndex.help')}
            />
            <Checkbox
              label={t('page.seo.noFollow')}
              checked={value.noFollow}
              disabled={disabled}
              onChange={(next) => set({ noFollow: next })}
            />
          </BlockStack>
        ) : null}
      </BlockStack>
    </Card>
  );
}

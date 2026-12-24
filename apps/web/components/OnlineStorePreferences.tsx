'use client';

/**
 * Web · components/OnlineStorePreferences.tsx
 * How the home page reads in a search result, and what a shared link shows.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Modal,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { saveOnlineStorePreferences } from '../app/actions/online-store-preferences';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const TITLE_MAX = 70;
const DESCRIPTION_MAX = 320;

export interface PreferenceImage {
  readonly fileId: string;
  readonly url: string;
}

export interface OnlineStorePreferencesProps {
  readonly handle: string;
  readonly preferences: {
    readonly homeTitle: string | null;
    readonly homeDescription: string | null;
    readonly socialImage: PreferenceImage | null;
    readonly version: number;
  };
  /** Pictures from the store's own library that sharing services can draw. */
  readonly images: readonly { readonly id: string; readonly name: string; readonly url: string }[];
  /** Who can see the store, drawn first. It saves by itself. */
  readonly access?: ReactNode;
}

export function OnlineStorePreferences({
  handle,
  preferences,
  images,
  access,
}: OnlineStorePreferencesProps) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const [title, setTitle] = useState(preferences.homeTitle ?? '');
  const [description, setDescription] = useState(preferences.homeDescription ?? '');
  const [image, setImage] = useState<PreferenceImage | null>(preferences.socialImage);
  const [choosing, setChoosing] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'critical'; text: string } | null>(null);
  const [pending, startTransition] = useFormWork((text) => setNotice({ tone: 'critical', text }));

  const dirty =
    title !== (preferences.homeTitle ?? '') ||
    description !== (preferences.homeDescription ?? '') ||
    (image?.fileId ?? null) !== (preferences.socialImage?.fileId ?? null);
  useUnsavedChanges(dirty);

  const save = () =>
    startTransition(async () => {
      const result = await saveOnlineStorePreferences(handle, {
        homeTitle: title,
        homeDescription: description,
        socialImageFileId: image?.fileId ?? null,
        expectedVersion: preferences.version,
      });
      setNotice(
        result.ok
          ? { tone: 'success', text: t('state.saved') }
          : {
              tone: 'critical',
              text: result.reason
                ? t(result.reason, result.params ?? {})
                : (result.error ?? t('state.saveFailed')),
            },
      );
      if (result.ok) router.refresh();
    });

  return (
    <Page
      title={t('preferences.page.title')}
      narrowWidth
      primaryAction={{
        content: t('preferences.save'),
        onAction: save,
        formId: 'home-listing',
        loading: pending,
        disabled: !dirty || pending,
      }}
    >
      <BlockStack gap="400">
        {notice ? (
          <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
            <Text as="p">{notice.text}</Text>
          </Banner>
        ) : null}

        {access}

        <Card>
          <BlockStack form="home-listing" gap="300">
            <Text as="h2" variant="headingMd">
              {t('preferences.home.heading')}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('preferences.home.help')}
            </Text>
            <TextField
              label={t('preferences.home.title')}
              autoComplete="off"
              value={title}
              maxLength={TITLE_MAX}
              onChange={setTitle}
              helpText={t('preferences.count', { used: title.length, max: TITLE_MAX })}
            />
            <TextField
              label={t('preferences.home.description')}
              autoComplete="off"
              multiline={4}
              value={description}
              maxLength={DESCRIPTION_MAX}
              onChange={setDescription}
              helpText={t('preferences.count', { used: description.length, max: DESCRIPTION_MAX })}
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              {t('preferences.image.heading')}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('preferences.image.help')}
            </Text>
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={image.url}
                alt={t('preferences.image.heading')}
                style={{ maxWidth: '100%', maxHeight: 220, objectFit: 'contain' }}
              />
            ) : null}
            <InlineStack gap="200">
              <Button onClick={() => setChoosing(true)}>
                {t(image ? 'preferences.image.change' : 'preferences.image.choose')}
              </Button>
              {image ? (
                <Button variant="tertiary" onClick={() => setImage(null)}>
                  {t('preferences.image.remove')}
                </Button>
              ) : null}
            </InlineStack>
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={choosing}
        title={t('preferences.image.choose')}
        onClose={() => setChoosing(false)}
        secondaryAction={{
          content: t('preferences.cancel'),
          onAction: () => setChoosing(false),
        }}
      >
        {images.length === 0 ? (
          <BlockStack gap="200">
            <Text as="p">{t('preferences.image.none')}</Text>
            <InlineStack>
              <Button onClick={() => go(`/store/${handle}/content/files`)}>
                {t('nav.store.files')}
              </Button>
            </InlineStack>
          </BlockStack>
        ) : (
          <InlineStack gap="200">
            {images.map((file) => (
              <button
                key={file.id}
                type="button"
                title={file.name}
                aria-label={file.name}
                aria-pressed={image?.fileId === file.id}
                onClick={() => {
                  setImage({ fileId: file.id, url: file.url });
                  setChoosing(false);
                }}
                style={{ padding: 4, borderWidth: 1, background: 'none', cursor: 'pointer' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={file.url} alt="" width={96} height={96} style={{ objectFit: 'cover' }} />
              </button>
            ))}
          </InlineStack>
        )}
      </Modal>
    </Page>
  );
}

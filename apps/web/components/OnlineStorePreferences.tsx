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
  ContextualSaveBar,
  InlineStack,
  Modal,
  Page,
  Text,
  TextField,
  toast,
  useTranslate,
} from '@deservefirst/ui';
import { storePaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { saveOnlineStorePreferences } from '../app/actions/online-store-preferences';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { SharedSave, usePartToSave } from './shared-save';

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
  /** Who can see the store, drawn first. Its fields are saved with the page's. */
  readonly access?: ReactNode;
}

export function OnlineStorePreferences({
  handle,
  preferences,
  images,
  access: accessCard,
}: OnlineStorePreferencesProps) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const [title, setTitle] = useState(preferences.homeTitle ?? '');
  const [description, setDescription] = useState(preferences.homeDescription ?? '');
  const [image, setImage] = useState<PreferenceImage | null>(preferences.socialImage);
  const [choosing, setChoosing] = useState(false);
  /** Why it was not saved. */
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setNotice);

  const dirty =
    title !== (preferences.homeTitle ?? '') ||
    description !== (preferences.homeDescription ?? '') ||
    (image?.fileId ?? null) !== (preferences.socialImage?.fileId ?? null);
  useUnsavedChanges(dirty);

  const save = () =>
    startTransition(async () => {
      setNotice(null);
      const taken = access.dirty ? await access.part.current?.save() : true;
      if (!dirty) {
        if (taken) toast(t('state.saved'));
        return;
      }
      const result = await saveOnlineStorePreferences(handle, {
        homeTitle: title,
        homeDescription: description,
        socialImageFileId: image?.fileId ?? null,
        expectedVersion: preferences.version,
      });
      if (!result.ok) {
        setNotice(
          result.reason ? t(result.reason, result.params ?? {}) : (result.error ?? t('state.saveFailed')),
        );
        return;
      }
      // Said only of the whole: what was refused above stands there with its reason.
      if (taken) toast(t('state.saved'));
      router.refresh();
    });
  const access = usePartToSave(save);

  const discard = () => {
    setTitle(preferences.homeTitle ?? '');
    setDescription(preferences.homeDescription ?? '');
    setImage(preferences.socialImage);
    setNotice(null);
    access.part.current?.discard();
  };

  return (
    <Page title={t('preferences.page.title')} narrowWidth>
      {dirty || access.dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, formId: 'home-listing', loading: pending, disabled: pending }}
          discardAction={{ onAction: discard }}
        />
      ) : null}
      <BlockStack gap="400">
        {notice ? (
          <Banner tone="critical" onDismiss={() => setNotice(null)}>
            <Text as="p">{notice}</Text>
          </Banner>
        ) : null}

        <SharedSave value={access.bar}>{accessCard}</SharedSave>

        <Card title={t('preferences.sharing.heading')} description={t('preferences.home.help')}>
          <BlockStack form="home-listing" gap="300">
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
            <Text as="h3" variant="headingSm">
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
              <Button onClick={() => go(storePaths.files(handle))}>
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

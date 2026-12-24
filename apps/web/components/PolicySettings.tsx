'use client';

/**
 * Web · components/PolicySettings.tsx
 * The store's legal pages.
 *
 * All six kinds are always listed, written or not. That is not padding: the set
 * is closed because themes ask for each by name, and a store that has written
 * none still needs to be told which six it is missing. An empty list would read
 * as "this platform has no policies feature" — which is what this screen said
 * before, in a card explaining that modules declare settings schemas.
 *
 * The badge is the whole point of the list view. The storefront leaves an
 * unwritten policy out of the footer entirely rather than linking to a blank
 * page, so "Not written" is the difference between a merchant thinking their
 * refund policy is live and knowing it is not.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  InlineStack,
  RichTextEditor,
  SettingsCard,
  Text,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { readPolicyTranslations } from '../app/actions/policies';
import { ImageChooser } from './content/ImageChooser';
import { chooseVideo } from './content/VideoChooser';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { UnreadPart } from './UnreadPart';
import { attempt } from '../lib/content-attempt';
import { saveLongText } from '../lib/save-long-text';
import type { ProductTranslationsDto } from '../lib/types';
import { useDeviceDraft, useKeptRecords } from './platform/DeviceDraft';
import { useFormWork } from './platform/use-form-work';
import { policyWords } from '../lib/declared-words';
import { wordsOf } from '../lib/kept-words';

export interface PolicyDto {
  readonly id: string;
  readonly policyType: string;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly published: boolean;
  readonly purpose: string;
  readonly version: number;
}

export interface PolicySettingsProps {
  readonly handle: string;
  readonly policies: readonly PolicyDto[];
  readonly canManage: boolean;
}

const ALL = ['all'] as const;

export function PolicySettings({ handle, policies, canManage }: PolicySettingsProps) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  /** Opened once, kept since: closing a policy hides what was typed, not more. */
  const [opened, setOpened] = useState<readonly string[]>([]);
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();
  const [pending, startTransition] = useFormWork(setError);

  const bodyOf = (policy: PolicyDto) => bodies[policy.policyType] ?? policy.body;
  const base = useMemo(
    () => Object.fromEntries(policies.map((policy) => [policy.policyType, policy.body])),
    [policies],
  );
  const form = useMemo(() => ({ ...base, ...bodies }), [base, bodies]);
  const { offer } = useDeviceDraft<Record<string, string>>({
    kind: 'policies',
    record: 'all',
    base,
    form,
    locked: !canManage,
    tell: (name, value) => {
      const policy = policies.find(({ policyType }) => policyType === name);
      return { label: policy ? policyWords(t, policy).title : name, text: wordsOf(value, t) };
    },
    onRestore: (fields) => {
      setBodies((current) => ({ ...current, ...(fields as Record<string, string>) }));
      const first = policies.find((policy) => policy.policyType in fields);
      if (first) open_(first);
    },
  });

  /**
   * The store's languages and this policy's text in the first of them
   * (**B56-004**).
   *
   * Read when a policy is OPENED rather than for all six on page load: the
   * screen lists every kind whether written or not, and six extra round trips
   * to render a list nobody has expanded is work for nothing. Keyed by kind
   * because that is how a policy is addressed everywhere else.
   */
  const [translations, setTranslations] = useState<Record<string, ProductTranslationsDto>>({});
  const [unread, setUnread] = useState<Readonly<Record<string, boolean>>>({});

  const open_ = (policy: PolicyDto) =>
    startTransition(async () => {
      setOpen(policy.policyType);
      setOpened((current) =>
        current.includes(policy.policyType) ? current : [...current, policy.policyType],
      );
      if (translations[policy.policyType] || !policy.published) return;

      const result = await attempt(() => readPolicyTranslations(policy.policyType));
      if (result.ok && result.data) {
        setTranslations((current) => ({ ...current, [policy.policyType]: result.data! }));
      }
      setUnread((current) => ({ ...current, [policy.policyType]: !result.ok }));
      // A failure costs the panel, not the editor: a merchant fixing their
      // refund policy should not be stopped by a satellite table.
    });

  const save = (policy: PolicyDto) =>
    startTransition(async () => {
      setError(null);
      const result = await saveLongText(handle, 'policy', policy.policyType, { body: bodyOf(policy) });
      if (!result.ok) {
        setError(result.reason ? t(result.reason, result.params) : (result.error ?? t('settings.policies.saveFailed')));
        return;
      }
      // The badge is the server's to say, and only an action's answer brings it along.
      router.refresh();
      setOpen(null);
      setBodies((current) => {
        const next = { ...current };
        delete next[policy.policyType];
        return next;
      });
    });

  return (
    <>
      {offer}
      {error ? (
        <Banner tone="critical" title={t('settings.policies.saveFailed')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}
      {canManage ? null : (
        <Banner tone="info" title={t('cms.readOnly.title')}>
          {t('content.live.always')}
        </Banner>
      )}

      <SettingsCard title={t('settings.policies.title')}>
        <BlockStack gap="400">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('settings.policies.help')}
          </Text>

          {policies.map((policy) => {
            const editing = open === policy.policyType;
            const words = policyWords(t, policy);
            const changed = bodyOf(policy) !== policy.body;

            return (
              <BlockStack key={policy.policyType} gap="200">
                <InlineStack align="space-between" blockAlign="center" gap="300">
                  <BlockStack gap="50">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="h3" variant="headingSm">
                        {words.title}
                      </Text>
                      {policy.published ? (
                        <Badge tone="success">{t('settings.policies.published')}</Badge>
                      ) : (
                        <Badge>{t('settings.policies.unwritten')}</Badge>
                      )}
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {words.purpose}
                    </Text>
                    {/* The address a theme and a checkout point at. */}
                    <Text as="p" tone="subdued" variant="bodyXs">
                      /policies/{policy.handle}
                    </Text>
                  </BlockStack>

                  <Button
                    size="slim"
                    disabled={pending}
                    onClick={() => (editing ? setOpen(null) : open_(policy))}
                  >
                    {editing
                      ? t('settings.policies.close')
                      : canManage
                        ? t(policy.published ? 'settings.policies.edit' : 'settings.policies.write')
                        : t('settings.policies.read')}
                  </Button>
                </InlineStack>

                {opened.includes(policy.policyType) ? (
                  <div hidden={!editing}>
                  <BlockStack gap="200">
                    <RichTextEditor
                      label={t('settings.policies.bodyLabel', { policy: words.title })}
                      value={bodyOf(policy)}
                      disabled={!canManage || pending}
                      onChange={(value) =>
                        setBodies((current) => ({ ...current, [policy.policyType]: value }))
                      }
                      helpText={t('settings.policies.body.help')}
                      renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
                      renderVideoPicker={chooseVideo}
                    />
                    {canManage ? (
                      <InlineStack gap="200">
                        <Button
                          variant="primary"
                          loading={pending}
                          disabled={!changed}
                          onClick={() => save(policy)}
                        >
                          {t('settings.policies.save')}
                        </Button>
                      </InlineStack>
                    ) : null}

                    {/**
                      * This policy in the store's other languages (**B56-004**).
                      *
                      * Under the body, because that is the order the work
                      * happens in: write the policy, then say it again in the
                      * other language you sell in. Only for a policy that has
                      * been written — there is no row to hang a translation on
                      * before that, and the API says so rather than accepting
                      * one.
                      */}
                    {policy.published && translations[policy.policyType] ? (
                      <TranslationsEditorPanel
                        translations={translations[policy.policyType]!}
                        kindOf={(field) => (field === 'body' ? 'rich' : 'line')}
                        keep={`policy:${policy.policyType}`}
                        revision={policy.version}
                        emptyKey="policy.translations.none"
                        readOnly={!canManage}
                        labelFor={(field) => t(`settings.policies.field.${field}`)}
                        read={(locale) => readPolicyTranslations(policy.policyType, locale)}
                        save={(locale, values, revisions) =>
                          saveLongText(handle, 'policyTranslations', policy.policyType, locale, values, revisions)
                        }
                      />
                    ) : policy.published && unread[policy.policyType] ? (
                      <UnreadPart
                        bare
                        title={t('product.translations.title')}
                        keep={`policy:${policy.policyType}`}
                        read={() => readPolicyTranslations(policy.policyType)}
                        onRead={(data) => setTranslations((current) => ({ ...current, [policy.policyType]: data }))}
                      />
                    ) : null}
                  </BlockStack>
                  </div>
                ) : null}
              </BlockStack>
            );
          })}
        </BlockStack>
      </SettingsCard>
    </>
  );
}

/** In place of the list when it could not be read. Nothing can be written over what is not known. */
export function UnreadPolicies() {
  const t = useTranslate();
  const kept = useKeptRecords('policies', ALL, '').length > 0;
  return <UnreadPart title={t('settings.policies.title')} kept={kept} />;
}

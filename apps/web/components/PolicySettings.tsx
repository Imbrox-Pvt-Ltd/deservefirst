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
  RichTextEditor,
  SettingsCard,
  SettingsRow,
  SettingsRows,
  Text,
  toast,
  useTranslate,
} from '@deservefirst/ui';
import { settingsPaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { readPolicyVersions, restorePolicyVersion } from '../app/actions/policy-versions';
import { readPolicyTranslations, type PolicySaveResult } from '../app/actions/policies';
import { ImageChooser } from './content/ImageChooser';
import { SaveFrame, type Refusal } from './content/SaveFrame';
import { VersionsCard } from './content/VersionsCard';
import { chooseVideo } from './content/VideoChooser';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { UnreadPart } from './UnreadPart';
import type { SavedRevision } from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { saveLongText } from '../lib/save-long-text';
import type { ProductTranslationsDto } from '../lib/types';
import { useStoreClock } from './StoreTime';
import { useDeviceDraft, useKeptRecords } from './platform/DeviceDraft';
import { useFormWork } from './platform/use-form-work';
import { policyWords } from '../lib/declared-words';
import { wordsOf } from '../lib/kept-words';
import { policySlug } from '../lib/policy-slug';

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

const RICH = ['body'];

/** The list. Each policy is written on a page of its own. */
export function PolicySettings({ handle, policies, canManage, onGo }: {
  readonly handle: string;
  readonly policies: readonly PolicyDto[];
  readonly canManage: boolean;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  // Text left behind in this browser is offered where it was typed, so the list says where.
  const kept = useKeptRecords('policies', policies.map(({ policyType }) => policyType), '');
  return (
    <>
      {canManage ? null : <ReadOnly />}
      <SettingsCard title={t('settings.policies.title')} description={t('settings.policies.help')}>
        <SettingsRows>
          {policies.map((policy) => (
            <SettingsRow
              key={policy.policyType}
              href={settingsPaths.policy(handle, policySlug(policy))}
              onGo={onGo}
              name={policyWords(t, policy).title}
              line={policyWords(t, policy).purpose}
              end={
                <>
                  {kept.includes(policy.policyType) ? <Badge tone="attention">{t('settings.policies.kept')}</Badge> : null}
                  <PolicyBadge policy={policy} />
                </>
              }
            />
          ))}
        </SettingsRows>
      </SettingsCard>
    </>
  );
}

function ReadOnly() {
  const t = useTranslate();
  return <Banner tone="info" title={t('cms.readOnly.title')}>{t('content.live.always')}</Banner>;
}

export function PolicyBadge({ policy }: { readonly policy: Pick<PolicyDto, 'published'> }) {
  const t = useTranslate();
  return policy.published
    ? <Badge tone="success">{t('settings.policies.published')}</Badge>
    : <Badge>{t('settings.policies.unwritten')}</Badge>;
}

/** What is typed, and the saved policy it was typed over. */
interface Typed {
  readonly text: string;
  readonly over: { readonly body: string; readonly version: number };
}

/** One policy: its text, the same in the store's other languages, and what it said before. */
export function PolicyEditor({ handle, policy: given, canManage }: {
  readonly handle: string;
  readonly policy: PolicyDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const clock = useStoreClock();
  const kind = given.policyType;
  /**
   * The version travels with the text and not with the screen: read again
   * meanwhile, the text must not end up beside a newer version its writer has
   * never seen.
   */
  const [typed, setTyped] = useState<Typed | null>(null);
  /** What a save answered, until the screen has been read again. */
  const [answered, setAnswered] = useState<NonNullable<PolicySaveResult['data']> | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [versions, setVersions] = useState<readonly SavedRevision[]>([]);
  const [translations, setTranslations] = useState<ProductTranslationsDto | null>(null);
  const [unread, setUnread] = useState(false);
  const [pending, startTransition] = useFormWork((error) => setRefused({ error }));

  const policy = useMemo(
    () => (answered && answered.version > given.version
      ? { ...given, title: answered.title, body: answered.body, version: answered.version, published: answered.body.trim() !== '' }
      : given),
    [given, answered],
  );
  const words = policyWords(t, policy);
  const over = typed?.over ?? policy;
  const base = useMemo(() => ({ body: over.body }), [over.body]);
  const body = typed?.text ?? policy.body;
  const form = useMemo(() => ({ body }), [body]);
  const write = (text: string) =>
    setTyped((was) => {
      const from = was?.over ?? { body: policy.body, version: policy.version };
      return text === from.body ? null : { text, over: from };
    });

  const { offer, reload } = useDeviceDraft<{ body: string }>({
    kind: 'policies',
    record: kind,
    base,
    form,
    locked: !canManage,
    tell: (_name, value) => ({ label: words.title, text: wordsOf(value, t) }),
    rich: RICH,
    onRestore: (fields) => {
      if (fields.body !== undefined) write(fields.body);
    },
  });

  const turn = useRef(0);
  const readVersions = useCallback(async () => {
    // Only the newest read: a late one would leave out what was saved since.
    const mine = ++turn.current;
    const read = await readPolicyVersions(kind).catch(() => null);
    if (read && mine === turn.current) setVersions(read);
  }, [kind]);

  const { published } = policy;
  const stored = policy.version > 0;
  useEffect(() => {
    let gone = false;
    if (stored) void readVersions();
    // A failure costs the panel, not the editor: somebody fixing their refund
    // policy should not be stopped by a satellite table.
    if (published) {
      void attempt(() => readPolicyTranslations(kind)).then((result) => {
        if (gone) return;
        if (result.ok && result.data) setTranslations(result.data);
        setUnread(!result.ok);
      });
    }
    return () => { gone = true; };
  }, [kind, published, stored, readVersions]);

  /** The policy is now what the server says, and nothing typed is left in it. */
  const settle = (saved: PolicySaveResult['data']) => {
    if (saved) setAnswered(saved);
    // One short now, so never offered as it was.
    setVersions([]);
    setTyped(null);
    // The badge is the server's to say.
    router.refresh();
    void readVersions();
  };

  const save = () =>
    startTransition(async () => {
      setRefused(null);
      const result = await saveLongText(handle, 'policy', kind, { version: over.version, body });
      if (!result.ok) return setRefused(result);
      toast(t('state.saved'));
      settle(result.data);
    });

  const restore = (version: string) =>
    startTransition(async () => {
      setRefused(null);
      const result = await restorePolicyVersion(handle, kind, version);
      if (!result.ok) return setRefused({ ...result, again: () => restore(version) });
      settle(result.data);
    });

  return (
    <SaveFrame
      dirty={typed !== null}
      saving={pending}
      refusal={refused}
      onSave={save}
      onDiscard={() => { setTyped(null); setRefused(null); }}
      onReload={reload}
    >
      <BlockStack gap="600">
        {offer}
        {canManage ? null : <ReadOnly />}
        <SettingsCard>
          <RichTextEditor
            label={t('settings.policies.bodyLabel', { policy: words.title })}
            value={body}
            disabled={!canManage || pending}
            onChange={write}
            helpText={t('settings.policies.body.help')}
            renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
            renderVideoPicker={chooseVideo}
          />
          {/* The address a theme and a checkout point at. */}
          <Text as="p" tone="subdued" variant="bodySm">/policies/{policy.handle}</Text>
        </SettingsCard>

        {/*
          * Only for a policy that has been written: there is no row to hang a
          * translation on before that, and the API says so.
          */}
        {published && translations ? (
          <TranslationsEditorPanel
            translations={translations}
            kindOf={(field) => (field === 'body' ? 'rich' : 'line')}
            keep={`policy:${kind}`}
            revision={policy.version}
            emptyKey="policy.translations.none"
            readOnly={!canManage}
            labelFor={(field) => t(`settings.policies.field.${field}`)}
            read={(locale) => readPolicyTranslations(kind, locale)}
            save={(locale, values, revisions) =>
              saveLongText(handle, 'policyTranslations', kind, locale, values, revisions)
            }
          />
        ) : published && unread ? (
          <UnreadPart
            title={t('product.translations.title')}
            keep={`policy:${kind}`}
            read={() => readPolicyTranslations(kind)}
            onRead={setTranslations}
          />
        ) : null}
        {versions.length > 0 ? (
          <VersionsCard
            current={policy}
            versions={versions}
            note={t('policy.versions.note')}
            clock={clock}
            pending={pending}
            // Not over something typed: that is saved or taken back first.
            onRestore={canManage && typed === null ? restore : undefined}
          />
        ) : null}
      </BlockStack>
    </SaveFrame>
  );
}

const EVERY = ['refund', 'privacy', 'terms_of_service', 'shipping', 'subscription', 'contact'] as const;

/** In place of the list when it could not be read. Nothing can be written over what is not known. */
export function UnreadPolicies() {
  const t = useTranslate();
  const kept = useKeptRecords('policies', EVERY, '').length > 0;
  return <UnreadPart title={t('settings.policies.title')} kept={kept} />;
}

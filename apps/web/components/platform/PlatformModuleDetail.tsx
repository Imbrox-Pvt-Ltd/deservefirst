'use client';

/**
 * Web · components/platform/PlatformModuleDetail.tsx
 * One module, and who it is released to.
 *
 * The most consequential form on the platform, so it is built to be read before
 * it is saved: the impact is on the page while the choice is being made, and a
 * change that alters who has the module is confirmed against the same words.
 * Adding a store to a list is the one edit that saves without asking — it takes
 * nothing from anybody.
 *
 * A change the server is certain to refuse, because of what another module needs,
 * is said at once, with the way to that module, and Save leads to it.
 *
 * Turning a module off never waits on the store list. If that list cannot be
 * loaded the page still opens and the switch still works, because the moment
 * something is broken is the moment this control is for.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Card,
  ContextualSaveBar,
  InlineStack,
  Layout,
  Link,
  Modal,
  Page,
  Text,
  TextField,
  useAction,
  useTranslate,
} from '@deservefirst/ui';

import {
  saveModuleRelease,
  type ReleaseFailure,
  type StorePage,
} from '../../app/actions/platform-modules';
import { unansweredKey } from '../../lib/content-attempt';
import type { ModuleHistoryResult } from '../../app/actions/platform-module-history';
import { nameModules, releaseBlocker, releaseImpact } from '../../lib/module-release';
import type { ModuleReleaseState, PlatformModuleStateDto, PlatformStoreRef } from '../../lib/types';
import { reachText } from '../PlatformModules';
import { ImpactText } from './ImpactText';
import { ModuleHistory } from './ModuleHistory';
import { ModuleStorePicker, useModuleStores } from './ModuleStorePicker';
import { ReleaseStateBadge } from './ReleaseStateBadge';
import { ReleaseStateChooser } from './ReleaseStateChooser';
import { useUnsavedChanges } from './UnsavedGuard';

type Notice =
  | { readonly tone: 'success' }
  | { readonly tone: 'critical'; readonly error: ReleaseFailure; readonly storesSaved: boolean }
  | { readonly tone: 'conflict'; readonly storesSaved: boolean };

const CONFIRM_KEYS: Record<ModuleReleaseState, { readonly title: string; readonly action: string }> = {
  off: { title: 'platform.confirm.off', action: 'platform.confirm.off.action' },
  selected: { title: 'platform.confirm.selected', action: 'platform.confirm.selected.action' },
  public: { title: 'platform.confirm.public', action: 'platform.confirm.public.action' },
};

const without = (stores: readonly PlatformStoreRef[], id: string) =>
  stores.filter((store) => store.storeId !== id);

interface StoredRelease {
  readonly state: ModuleReleaseState;
  readonly decided: boolean;
  readonly storeCount: number;
  /** Unknown after a write whose answer did not carry one; the refresh fills it. */
  readonly version: number | undefined;
  readonly reason: string;
}

function storedRelease(module: PlatformModuleStateDto): StoredRelease {
  const { releaseState: state, decided, storeCount, version } = module;
  // Only a reason somebody gave for turning it OFF belongs in the field asking for one.
  return {
    state,
    decided,
    storeCount,
    version,
    reason: state === 'off' && decided ? (module.reason ?? '') : '',
  };
}

export function PlatformModuleDetail({
  module,
  modules,
  stores,
  storesError,
  history,
  locale,
}: {
  readonly module: PlatformModuleStateDto;
  readonly modules: readonly PlatformModuleStateDto[];
  /** Null when the list could not be loaded; `storesError` then says why. */
  readonly stores: StorePage | null;
  readonly storesError: ReleaseFailure | null;
  readonly history: ModuleHistoryResult;
  /** The reader's BCP-47 locale, for the history's dates. */
  readonly locale: string;
}) {
  const t = useTranslate();
  const router = useRouter();
  const saved = useModuleStores(module.moduleId, stores, storesError);

  /** What the server holds, moved forward by our own save before the refresh lands. */
  const server = storedRelease(module);
  const [base, setBase] = useState(server);
  /** The last server state this form has considered. Null makes it look again. */
  const [seen, setSeen] = useState<StoredRelease | null>(server);
  const [state, setState] = useState(base.state);
  const [reason, setReason] = useState(base.reason);
  const [added, setAdded] = useState<readonly PlatformStoreRef[]>([]);
  const [removed, setRemoved] = useState<readonly PlatformStoreRef[]>([]);
  const [reasonMissing, setReasonMissing] = useState(false);
  const [storesMissing, setStoresMissing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const listEdited = state === 'selected' && (added.length > 0 || removed.length > 0);
  /** Off because nobody has released it, which nobody owes a reason for. */
  const neverReleased = state === 'off' && base.state === 'off' && !base.decided;
  const stateEdited =
    state !== base.state ||
    (state === 'off' && !neverReleased && reason.trim() !== base.reason.trim());
  const dirty = listEdited || stateEdited;
  useUnsavedChanges(dirty);

  // A refresh brings what is really stored, and an untouched form follows it. An
  // edited one follows only its own version: quietly adopting somebody else's
  // would let the next save overwrite a change this operator never saw.
  if (
    seen === null ||
    server.state !== seen.state ||
    server.reason !== seen.reason ||
    server.decided !== seen.decided ||
    server.storeCount !== seen.storeCount ||
    server.version !== seen.version
  ) {
    setSeen(server);
    if (!dirty || server.version === base.version) {
      setBase(server);
      if (!stateEdited) {
        setState(server.state);
        setReason(server.reason);
      }
    }
  }

  /** `storeCount` is the whole list's length, however little of it is loaded. */
  const reachesNobody =
    state === 'selected' &&
    base.storeCount + (listEdited ? added.length - removed.length : 0) <= 0;

  // A filtered list is not the whole list, however completely it has loaded.
  const savedComplete = !saved.error && !saved.hasMore && saved.answered === '';
  const impact = releaseImpact({
    from: base.state,
    to: state,
    saved: saved.stores,
    savedComplete,
    added: listEdited ? added : [],
    removed: listEdited ? removed : [],
  });
  const byId = new Map(modules.map((entry) => [entry.moduleId, entry]));
  const blocker = state === base.state ? null : releaseBlocker({ ...module, releaseState: base.state }, state, byId);
  const names = (ids: readonly string[]) => ids.map((id) => byId.get(id)?.label ?? id).join(', ');
  const dependents = module.requiredBy.map((id) => byId.get(id)?.label ?? id);

  const discard = () => {
    setState(base.state);
    setReason(base.reason);
    setAdded([]);
    setRemoved([]);
    setReasonMissing(false);
    setStoresMissing(false);
    setNotice(null);
    // What this form was built on is out of date, so going back means going to
    // what is stored now.
    // It may already have arrived, and been held back while the form was edited.
    if (notice?.tone === 'conflict') {
      setSeen(null);
      saved.reload();
      router.refresh();
    }
  };

  const { pending, run: commit } = useAction(async () => {
    setNotice(null);
    const nextReason = state === 'off' ? reason.trim() : '';
    let result: Awaited<ReturnType<typeof saveModuleRelease>>;
    try {
      result = await saveModuleRelease(module.moduleId, {
        ...(stateEdited
          ? { state: { releaseState: state, ...(nextReason ? { reason: nextReason } : {}) } }
          : {}),
        expectedVersion: base.version,
        add: listEdited ? added.map((store) => store.storeId) : [],
        remove: listEdited ? removed.map((store) => store.storeId) : [],
      });
    } catch (failure) {
      // The request never came back, so whether it was applied is unknown. If it
      // was, saving again is refused as somebody else's change and says so.
      result = {
        ok: false,
        error: { message: unansweredKey(failure) },
        storesSaved: false,
        conflict: false,
        version: base.version,
      };
    }
    setConfirming(false);

    if (result.ok || result.storesSaved) {
      setAdded([]);
      setRemoved([]);
      if (listEdited) {
        const change = added.length - removed.length;
        setBase((held) => ({ ...held, storeCount: held.storeCount + change }));
      }
      saved.reload();
    }
    setBase((held) => ({ ...held, version: result.version }));
    if (result.ok) {
      setBase((held) => ({
        ...held,
        state,
        reason: nextReason,
        decided: held.decided || stateEdited,
      }));
      setReason(nextReason);
      setNotice({ tone: 'success' });
    } else if (result.conflict) {
      // Not refreshed: the edits stay as they are until the operator chooses.
      setNotice({ tone: 'conflict', storesSaved: result.storesSaved });
      return;
    } else {
      setNotice({
        tone: 'critical',
        error: nameModules(result.error, new Map(modules.map((entry) => [entry.moduleId, entry.label]))),
        storesSaved: result.storesSaved,
      });
      // Not refreshed either: with no network the router gives up and loads the
      // address again, and everything typed here goes with the page.
      return;
    }
    router.refresh();
  });

  const blocked = useRef<HTMLDivElement>(null);
  const save = () => {
    // Asking "turn it off?" and then refusing would be a promise broken.
    if (blocker) {
      blocked.current?.focus();
      return;
    }
    if (state === 'off' && reason.trim() === '') {
      setReasonMissing(true);
      return;
    }
    if (reachesNobody) {
      setStoresMissing(true);
      return;
    }
    if (state !== base.state || impact.losing.kind !== 'none') setConfirming(true);
    else void commit();
  };

  // Taken to the field the save was refused over, wherever the page is scrolled.
  useEffect(() => {
    if (reasonMissing) document.querySelector<HTMLElement>('#module-reason textarea')?.focus();
  }, [reasonMissing]);
  useEffect(() => {
    if (storesMissing) document.querySelector<HTMLElement>('#module-add-stores input')?.focus();
  }, [storesMissing]);

  // The Save button goes when the save lands, and focus would fall to the page's
  // top with it; the outcome is where a keyboard or screen reader should be.
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) outcome.current?.focus();
  }, [notice]);

  // One element, not a fragment: the pane gives its LAST child full height, and
  // in a fragment that child was the dialog, drawn as tall as the window.
  return (
    <div>
      {dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, loading: pending }}
          discardAction={{ onAction: discard }}
        />
      ) : null}
      <Page
        title={module.label}
        subtitle={module.description}
        titleMetadata={
          module.switchable ? (
            <ReleaseStateBadge state={base.state} decided={base.decided} />
          ) : (
            <Badge>{t('platform.modules.alwaysOn')}</Badge>
          )
        }
        backAction={{ content: t('page.modules'), url: '/platform/modules' }}
      >
        <BlockStack gap="400">
          {notice ? (
            <div ref={outcome} tabIndex={-1} style={{ outline: 'none' }}>
              {notice.tone === 'success' ? (
                <Banner tone="success">
                  <Text as="p">{t('state.saved')}</Text>
                </Banner>
              ) : notice.tone === 'conflict' ? (
                <Banner
                  tone="critical"
                  title={t('platform.module.conflict.title')}
                  action={{ content: t('platform.module.conflict.load'), onAction: discard }}
                >
                  <Text as="p">{t('platform.module.conflict.body')}</Text>
                  {notice.storesSaved ? <Text as="p">{t('platform.module.listSavedOnly')}</Text> : null}
                </Banner>
              ) : (
                <Banner tone="critical" title={t('state.saveFailed')}>
                  <Text as="p">{t(notice.error.message, notice.error.messageValues)}</Text>
                  {notice.storesSaved ? <Text as="p">{t('platform.module.listSavedOnly')}</Text> : null}
                </Banner>
              )}
            </div>
          ) : null}

          <Layout>
            <Layout.Section>
              <BlockStack gap="400">
                {module.switchable ? (
                  <Card>
                    <BlockStack gap="400">
                      <ReleaseStateChooser
                        value={state}
                        disabled={pending}
                        onChange={(next) => {
                          setState(next);
                          setReasonMissing(false);
                          setStoresMissing(false);
                          setNotice(null);
                        }}
                      />
                      {neverReleased ? (
                        <Text as="p" tone="subdued">
                          {t('platform.module.neverReleased')}
                        </Text>
                      ) : state === 'off' ? (
                        <div id="module-reason">
                          <TextField
                            label={t('platform.module.reason')}
                            required
                            multiline={2}
                            autoComplete="off"
                            disabled={pending}
                            value={reason}
                            error={reasonMissing ? t('platform.module.reason.missing') : undefined}
                            helpText={t('platform.modules.reason.help')}
                            onChange={(value) => {
                              setReason(value);
                              setReasonMissing(false);
                            }}
                          />
                        </div>
                      ) : null}
                      {blocker ? (
                        <div ref={blocked} tabIndex={-1} style={{ outline: 'none' }}>
                          <Banner
                            tone="critical"
                            title={t('platform.module.blocked')}
                            action={{ content: t('platform.module.blocked.check'), onAction: () => router.refresh() }}
                          >
                            <Text as="p">
                              {t(blocker.message, {
                                module: module.label,
                                dependencies: names(blocker.moduleIds),
                                dependents: names(blocker.moduleIds),
                              })}
                            </Text>
                            <InlineStack gap="300">
                              {blocker.moduleIds.map((id) => (
                                <Link key={id} url={`/platform/modules/${encodeURIComponent(id)}`}>
                                  {names([id])}
                                </Link>
                              ))}
                            </InlineStack>
                          </Banner>
                        </div>
                      ) : state !== base.state || listEdited ? (
                        <Banner
                          tone={impact.losing.kind === 'none' ? 'info' : 'warning'}
                          title={t('platform.impact.title')}
                        >
                          <ImpactText impact={impact} dependents={dependents} />
                        </Banner>
                      ) : null}
                    </BlockStack>
                  </Card>
                ) : (
                  <Card>
                    <BlockStack gap="200">
                      <Text as="h2" variant="headingMd">
                        {t('platform.module.release')}
                      </Text>
                      <Text as="p">{t('platform.modules.fixed')}</Text>
                      <Text as="p" tone="subdued">
                        {module.reason ?? module.disabledReason ?? t('platform.modules.fixed.noReason')}
                      </Text>
                    </BlockStack>
                  </Card>
                )}

                {module.switchable && state === 'selected' ? (
                  <ModuleStorePicker
                    missing={storesMissing && reachesNobody}
                    saved={saved}
                    added={added}
                    removed={removed}
                    disabled={pending}
                    onAdd={(store) => setAdded((list) => [...without(list, store.storeId), store])}
                    onRemove={(store) => setRemoved((list) => [...without(list, store.storeId), store])}
                    onUndo={(store) => {
                      setAdded((list) => without(list, store.storeId));
                      setRemoved((list) => without(list, store.storeId));
                    }}
                  />
                ) : null}

                {/* Started again when the newest entry changes, which is how a save
                    made on this page appears in it. */}
                <ModuleHistory
                  key={history.ok ? (history.entries[0]?.id ?? 'empty') : 'failed'}
                  moduleId={module.moduleId}
                  first={history}
                  locale={locale}
                />
              </BlockStack>
            </Layout.Section>
            <Layout.Section variant="oneThird">
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    {t('platform.module.about')}
                  </Text>
                  <Text as="p">{reachText(t, module)}</Text>
                  <Related
                    titleKey="platform.module.dependsOn"
                    emptyKey="platform.module.dependsOn.none"
                    ids={module.dependsOn}
                    byId={byId}
                  />
                  <Related
                    titleKey="platform.module.requiredBy"
                    emptyKey="platform.module.requiredBy.none"
                    ids={module.requiredBy}
                    byId={byId}
                  />
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>
        </BlockStack>
      </Page>

      <Modal
        open={confirming}
        title={t(CONFIRM_KEYS[state].title, { name: module.label })}
        destructive={impact.losing.kind !== 'none'}
        onClose={() => {
          if (!pending) setConfirming(false);
        }}
        secondaryAction={{
          content: t('platform.confirm.cancel'),
          disabled: pending,
          onAction: () => setConfirming(false),
        }}
        primaryAction={{
          content: t(CONFIRM_KEYS[state].action),
          loading: pending,
          onAction: () => void commit(),
        }}
      >
        <ImpactText impact={impact} dependents={dependents} />
      </Modal>
    </div>
  );
}

function Related({
  titleKey,
  emptyKey,
  ids,
  byId,
}: {
  readonly titleKey: string;
  readonly emptyKey: string;
  readonly ids: readonly string[];
  readonly byId: ReadonlyMap<string, PlatformModuleStateDto>;
}) {
  const t = useTranslate();
  return (
    <BlockStack gap="100">
      <Text as="h3" variant="headingSm">
        {t(titleKey)}
      </Text>
      {ids.length === 0 ? (
        <Text as="p" tone="subdued">
          {t(emptyKey)}
        </Text>
      ) : (
        <ul className="df-oprows">
          {ids.map((id) => {
            const entry = byId.get(id);
            return (
              <li key={id}>
                {entry ? (
                  <InlineStack gap="200">
                    <Link url={`/platform/modules/${encodeURIComponent(id)}`}>{entry.label}</Link>
                    <ReleaseStateBadge state={entry.releaseState} decided={entry.decided} />
                  </InlineStack>
                ) : (
                  <Text>{id}</Text>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </BlockStack>
  );
}

'use client';

/**
 * Web · components/platform/StoreModules.tsx
 * What one store can use, who decided it, and the switch an operator has here.
 *
 * Only a module released to selected stores has one. Taking a public module
 * from a single store would mean making a list of every other store without
 * saying so, so for Off and Public the row says why and links to the page where
 * the release itself is decided.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge, Banner, BlockStack, Button, InlineStack, Link, Modal, Text, enumLabel, useAction, useTranslate,
} from '@deservefirst/ui';

import {
  saveModuleRelease,
  type ReleaseFailure,
  type SaveReleaseResult,
} from '../../app/actions/platform-modules';
import { unansweredKey } from '../../lib/content-attempt';
import type { PlatformStoreDetailDto } from '../../lib/platform-tenancy';
import { ReleaseStateBadge } from './ReleaseStateBadge';

type Notice =
  | { readonly kind: 'given' | 'taken'; readonly module: string }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'failed'; readonly error: ReleaseFailure };

/** One module as it stands for one store, and the release behind that. */
type StoreModule = PlatformStoreDetailDto['modules'][number];

export function StoreModules({
  storeId,
  storeName,
  modules,
  canRelease,
}: {
  readonly storeId: string;
  readonly storeName: string;
  readonly modules: readonly StoreModule[];
  /** Whether this operator may change releases, and so open a module's page. */
  readonly canRelease: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [taking, setTaking] = useState<StoreModule | null>(null);

  const { pending, run: change } = useAction(async (module: StoreModule) => {
    setNotice(null);
    setChanging(module.moduleId);
    const result = await saveModuleRelease(module.moduleId, {
      expectedVersion: module.version,
      add: module.listed ? [] : [storeId],
      remove: module.listed ? [storeId] : [],
    }).catch((failure: unknown): SaveReleaseResult => ({
      ok: false,
      error: { message: unansweredKey(failure) },
      storesSaved: false,
      conflict: false,
      version: module.version,
    }));
    setTaking(null);
    setChanging(null);
    if (result.ok) {
      setNotice({ kind: module.listed ? 'taken' : 'given', module: module.label });
      router.refresh();
    } else {
      setNotice(result.conflict ? { kind: 'conflict' } : { kind: 'failed', error: result.error });
    }
  });

  // The pressed button is disabled while it works and focus falls off it; the
  // outcome is where a keyboard or a screen reader should be.
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) outcome.current?.focus();
  }, [notice]);

  return (
    <BlockStack gap="300">
      {notice ? (
        <div ref={outcome} tabIndex={-1} style={{ outline: 'none' }}>
          {notice.kind === 'conflict' ? (
            <Banner
              tone="critical"
              title={t('platform.module.conflict.title')}
              action={{
                content: t('platform.module.conflict.load'),
                onAction: () => {
                  setNotice(null);
                  router.refresh();
                },
              }}
            >
              <Text as="p">{t('platform.stores.module.conflict')}</Text>
            </Banner>
          ) : notice.kind === 'failed' ? (
            <Banner tone="critical" title={t('state.saveFailed')}>
              <Text as="p">{t(notice.error.message, notice.error.messageValues)}</Text>
            </Banner>
          ) : (
            <Banner tone="success">
              <Text as="p">
                {t(`platform.stores.module.${notice.kind}`, { module: notice.module, store: storeName })}
              </Text>
            </Banner>
          )}
        </div>
      ) : null}

      <ul className="df-oprows" aria-label={t('platform.stores.modules')}>
        {modules.map((module) => (
          <li key={module.moduleId}>
            <div className="df-oprow">
              <BlockStack gap="100">
                <InlineStack gap="200">
                  <Text as="h3" variant="headingSm">
                    {canRelease ? (
                      <Link url={`/platform/modules/${encodeURIComponent(module.moduleId)}`}>
                        {module.label}
                      </Link>
                    ) : (
                      module.label
                    )}
                  </Text>
                  <ReleaseStateBadge state={module.releaseState} decided={module.decided} />
                </InlineStack>
                <Explanation module={module} canRelease={canRelease} />
              </BlockStack>
              <InlineStack gap="200">
                <Badge tone={module.available ? 'success' : undefined}>
                  {t(module.available ? 'platform.stores.module.on' : 'platform.stores.module.off')}
                </Badge>
                {canRelease && module.switchable && module.releaseState === 'selected' ? (
                  <Button
                    size="slim"
                    tone={module.listed ? 'critical' : undefined}
                    loading={changing === module.moduleId}
                    disabled={pending}
                    accessibilityLabel={t(
                      module.listed
                        ? 'platform.stores.module.remove.name'
                        : 'platform.stores.module.give.name',
                      { module: module.label, store: storeName },
                    )}
                    onClick={() => (module.listed ? setTaking(module) : void change(module))}
                  >
                    {t(module.listed ? 'platform.stores.module.remove' : 'platform.stores.module.give')}
                  </Button>
                ) : null}
              </InlineStack>
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={taking !== null}
        destructive
        title={t('platform.stores.module.remove.title', {
          module: taking?.label ?? '',
          store: storeName,
        })}
        onClose={() => {
          if (!pending) setTaking(null);
        }}
        secondaryAction={{
          content: t('platform.confirm.cancel'),
          disabled: pending,
          onAction: () => setTaking(null),
        }}
        primaryAction={{
          content: t('platform.stores.module.remove'),
          loading: pending,
          onAction: () => {
            if (taking) void change(taking);
          },
        }}
      >
        <Text as="p">
          {t('platform.stores.module.remove.body', { module: taking?.label ?? '', store: storeName })}
        </Text>
      </Modal>
    </BlockStack>
  );
}

/** Why the store has the module or not, and why there is or is no switch here. */
function Explanation({
  module,
  canRelease,
}: {
  readonly module: StoreModule;
  readonly canRelease: boolean;
}) {
  const t = useTranslate();
  const { releaseState, decided, listed, reason } = module;

  const release = !module.switchable
    ? [t('platform.modules.fixed'), t('platform.modules.fixed.noReason')]
    : releaseState === 'public'
      ? [t('platform.stores.module.public')]
      : releaseState === 'selected'
        ? [t(listed ? 'platform.stores.module.listed' : 'platform.stores.module.notListed')]
        : [
            t(decided ? 'platform.stores.module.offEverywhere' : 'platform.stores.module.undecided'),
            ...(listed ? [t('platform.stores.module.waiting')] : []),
          ];
  const elsewhere = canRelease && module.switchable && releaseState !== 'selected';

  return (
    <>
      <Text as="p" variant="bodySm">
        {release.join(' ')}
        {elsewhere ? (
          <>
            {' '}
            <Link url={`/platform/modules/${encodeURIComponent(module.moduleId)}`}>
              {t('platform.stores.module.changeRelease', { module: module.label })}
            </Link>
          </>
        ) : null}
      </Text>
      {/* On its own line: it is an operator's sentence, and may not end in a stop. */}
      {releaseState === 'off' && decided && reason ? (
        <Text as="p" tone="critical" variant="bodySm" breakWord>
          {t('platform.modules.offBecause', { reason })}
        </Text>
      ) : null}
      {module.decidedBy === 'undecided' ? null : (
        <Text as="p" tone="subdued" variant="bodySm">
          {t('platform.stores.module.decidedBy', {
            who: enumLabel(t, 'platform.decidedBy', module.decidedBy),
          })}
        </Text>
      )}
    </>
  );
}

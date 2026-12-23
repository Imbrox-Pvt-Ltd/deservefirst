'use client';

/**
 * Web · components/platform/ModuleHistory.tsx
 * What was changed about a module's release, by whom, and why.
 *
 * Newest first, because the question it answers is "who turned this off". Times
 * are UTC and say so: operators in different places read this together during an
 * incident, and a time that silently means somewhere else is worse than none.
 *
 * A page that fails to load keeps the rows already read and offers the retry
 * beneath them. A failed FIRST page is an error, never "no changes yet".
 * Layer: web.
 */

import { useState } from 'react';

import {
  BlockStack,
  Button,
  Card,
  InlineStack,
  Text,
  useAction,
  useTranslate,
  type Translator,
} from '@deservefirst/ui';

import {
  listModuleHistory,
  type ModuleHistoryEntry,
  type ModuleHistoryResult,
} from '../../app/actions/platform-module-history';
import { LoadErrorBanner } from './PlatformLoadError';

function stateName(t: Translator, state: ModuleHistoryEntry['from']): string {
  return t(state ? `platform.modules.state.${state}` : 'platform.history.state.none');
}

function sentences(t: Translator, entry: ModuleHistoryEntry): readonly string[] {
  if (entry.action === 'state') {
    // The same state twice is an operator rewriting the reason, not a move.
    return entry.from === entry.to
      ? [t('platform.history.reasonChanged', { state: stateName(t, entry.to) })]
      : [
          t('platform.history.stateChanged', {
            from: stateName(t, entry.from),
            to: stateName(t, entry.to),
          }),
        ];
  }
  const counted = (key: string, count: number) =>
    count === 0 ? [] : [count === 1 ? t(`${key}.one`) : t(`${key}.many`, { count })];
  return [
    ...counted('platform.history.added', entry.storesAdded),
    ...counted('platform.history.removed', entry.storesRemoved),
  ];
}

export function ModuleHistory({
  moduleId,
  first,
  locale,
}: {
  readonly moduleId: string;
  readonly first: ModuleHistoryResult;
  readonly locale: string;
}) {
  const t = useTranslate();
  const [entries, setEntries] = useState(first.ok ? first.entries : []);
  const [after, setAfter] = useState(first.ok ? first.after : null);
  const [error, setError] = useState(first.ok ? null : first.error);

  const { pending, run: load } = useAction(async () => {
    let result: ModuleHistoryResult;
    try {
      result = await listModuleHistory(moduleId, after);
    } catch {
      // The action itself could not be reached, which rejects rather than returns.
      result = { ok: false, error: { message: 'error.unreachable' } };
    }
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const page = result;
    setError(null);
    setAfter(page.after);
    setEntries((shown) => [...shown, ...page.entries]);
  });

  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });

  return (
    <Card>
      <BlockStack gap="300">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {t('platform.history.title')}
          </Text>
          <Text as="p" tone="subdued" variant="bodySm">
            {t('platform.history.utc')}
          </Text>
        </BlockStack>

        {entries.length > 0 ? (
          <ul className="df-oprows" aria-label={t('platform.history.title')}>
            {entries.map((entry) => (
              <li key={entry.id}>
                <BlockStack gap="100">
                  {sentences(t, entry).map((sentence) => (
                    <Text key={sentence} as="p" fontWeight="medium">
                      {sentence}
                    </Text>
                  ))}
                  {entry.reason ? (
                    <Text as="p" breakWord>
                      {t('platform.history.reason', { reason: entry.reason })}
                    </Text>
                  ) : null}
                  <Text as="p" tone="subdued" variant="bodySm">
                    {entry.actorName ?? t('platform.history.actor.unknown')}
                    {' · '}
                    <time dateTime={entry.at}>{when.format(new Date(entry.at))}</time>
                  </Text>
                </BlockStack>
              </li>
            ))}
          </ul>
        ) : error ? null : (
          <Text as="p" tone="subdued">
            {t('platform.history.empty')}
          </Text>
        )}

        {error ? (
          <LoadErrorBanner
            resourceKey="platform.resource.history"
            error={error}
            onRetry={() => void load()}
          />
        ) : after ? (
          <InlineStack>
            <Button loading={pending} onClick={() => void load()}>
              {t('platform.history.more')}
            </Button>
          </InlineStack>
        ) : null}
      </BlockStack>
    </Card>
  );
}

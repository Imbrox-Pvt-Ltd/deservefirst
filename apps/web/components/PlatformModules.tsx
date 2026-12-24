'use client';

/**
 * Web · components/PlatformModules.tsx
 * Every module on the platform, and who each one is released to.
 *
 * One row each, under the shared index-list pattern: the tabs count every state,
 * so what is off, limited or public is read before a row is.
 *
 * A list that decides nothing. Changing a release happens on the module's own
 * page, where the stores and the other modules it affects can be read first; a
 * switch in a row is one stray press away from every store.
 *
 * The search and the state filter live in the URL, so coming back from a module
 * returns to the list the operator was working through.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge,
  BlockStack,
  Card,
  EmptySearchResult,
  IndexFilters,
  IndexTable,
  Link,
  Page,
  Text,
  useLocale,
  useTranslate,
} from '@deservefirst/ui';

import { filterModules, isReleaseState } from '../lib/module-release';
import type { ModuleReleaseState, PlatformModuleStateDto } from '../lib/types';
import { ReleaseStateBadge } from './platform/ReleaseStateBadge';

/** Every state, then each of the three: the views of this list. */
const VIEWS: readonly (ModuleReleaseState | null)[] = [null, 'public', 'selected', 'off'];

export function PlatformModules({
  modules,
  initialQuery,
  initialState,
}: {
  readonly modules: readonly PlatformModuleStateDto[];
  readonly initialQuery: string;
  readonly initialState: ModuleReleaseState | null;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState(initialState);

  const show = (nextQuery: string, nextState: ModuleReleaseState | null) => {
    setQuery(nextQuery);
    setState(nextState);
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set('query', nextQuery.trim());
    if (nextState) params.set('state', nextState);
    const search = params.toString();
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
  };

  const labels = new Map(modules.map((module) => [module.moduleId, module.label]));
  // They arrive in the order they load, which means nothing to a reader.
  const shown = [...filterModules(modules, query, state)].sort((a, b) =>
    a.label.localeCompare(b.label, locale),
  );
  const pageOf = (module: PlatformModuleStateDto) =>
    `/platform/modules/${encodeURIComponent(module.moduleId)}`;

  return (
    <Page title={t('page.modules')} subtitle={t('platform.modules.subtitle')}>
      <BlockStack gap="300">
        <Card padding="0">
          <IndexFilters
            tabs={VIEWS.map((view) => ({
              id: view ?? 'all',
              content: t('platform.modules.tab', {
                state: t(view === null ? 'platform.modules.tab.all' : `platform.modules.state.${view}`),
                count: filterModules(modules, '', view).length,
              }),
            }))}
            selected={VIEWS.indexOf(state)}
            onSelect={(index) => show(query, VIEWS[index] ?? null)}
            queryValue={query}
            queryPlaceholder={t('platform.modules.search')}
            onQueryChange={(value) => show(value, state)}
          />
          <IndexTable
            resourceName={{ singular: t('platform.modules.singular'), plural: t('platform.modules.plural') }}
            itemCount={shown.length}
            selectable={false}
            headings={[
              { title: t('platform.modules.column.module') },
              { title: t('platform.module.release') },
              { title: t('platform.modules.column.reach') },
              { title: t('platform.module.dependsOn') },
            ]}
            emptyState={
              <EmptySearchResult
                title={t('platform.modules.none')}
                description={modules.length > 0 ? t('platform.modules.none.help') : undefined}
              />
            }
          >
            {shown.map((module, index) => (
              <IndexTable.Row
                key={module.moduleId}
                id={module.moduleId}
                position={index}
                onClick={() => router.push(pageOf(module))}
              >
                <IndexTable.Cell>
                  <Text as="p" fontWeight="medium">
                    <Link url={pageOf(module)}>{module.label}</Link>
                  </Text>
                  {module.description ? (
                    <Text as="p" tone="subdued" variant="bodySm">
                      {module.description}
                    </Text>
                  ) : null}
                </IndexTable.Cell>
                <IndexTable.Cell>
                  {module.switchable ? (
                    <ReleaseStateBadge state={module.releaseState} decided={module.decided} />
                  ) : (
                    <Badge>{t('platform.modules.alwaysOn')}</Badge>
                  )}
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Text as="p">{reachText(t, module)}</Text>
                  <OffReason module={module} />
                </IndexTable.Cell>
                <IndexTable.Cell>
                  <Text as="span" tone="subdued">
                    {module.dependsOn.map((id) => labels.get(id) ?? id).join(', ') || '—'}
                  </Text>
                </IndexTable.Cell>
              </IndexTable.Row>
            ))}
          </IndexTable>
        </Card>
        <div role="status">
          <Text as="p" tone="subdued" variant="bodySm">
            {t('platform.modules.count', { shown: shown.length, total: modules.length })}
          </Text>
        </div>
      </BlockStack>
    </Page>
  );
}

/** Why somebody turned it off, under the words that say nobody has it. */
function OffReason({ module }: { readonly module: PlatformModuleStateDto }) {
  const reason = module.reason ?? module.disabledReason;
  if (module.releaseState !== 'off' || !module.decided || !reason) return null;
  return (
    <Text as="p" tone="subdued" variant="bodySm" breakWord>
      {reason}
    </Text>
  );
}

/**
 * How many stores have the module.
 *
 * `storeCount` is the length of its LIST, which is kept in every state and only
 * decides anything in `selected`. Printed as it arrives, a public module would
 * say "0 stores" while every store was using it.
 */
export function reachText(t: ReturnType<typeof useTranslate>, module: PlatformModuleStateDto): string {
  if (module.releaseState === 'selected' && module.storeCount === 0) {
    return t('platform.modules.reach.off');
  }
  if (module.releaseState !== 'selected') return t(`platform.modules.reach.${module.releaseState}`);
  return module.storeCount === 1
    ? t('platform.modules.stores.one')
    : t('platform.modules.stores.many', { count: module.storeCount });
}

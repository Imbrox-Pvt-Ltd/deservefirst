'use client';

/**
 * Web · components/platform/ModuleStorePicker.tsx
 * The stores a module is released to: who is on the list, and who to add.
 *
 * Nothing here writes. Adding and removing are pending until the page's own
 * save, because the list and the release state are one decision and an operator
 * should be able to read its impact whole. A pending removal therefore stays in
 * its row with an Undo rather than vanishing.
 *
 * Plain lists with a button per row, not a combobox: the operator is often
 * adding several stores from one search, and a popup that closes on each choice
 * makes that a retype every time.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import {
  Badge,
  BlockStack,
  Button,
  Card,
  Divider,
  InlineStack,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import {
  findPlatformStores,
  listModuleStores,
  type ReleaseFailure,
  type StorePage,
  type StorePageResult,
} from '../../app/actions/platform-modules';
import type { PlatformStoreRef } from '../../lib/types';
import { LoadErrorBanner } from './PlatformLoadError';

const TYPING_PAUSE_MS = 250;

/**
 * One searchable, paged list of stores.
 *
 * Every request takes a number and only the newest may answer: two searches in
 * flight can return in either order, and the slower one must not overwrite what
 * the operator typed last.
 */
export function useStoreSearch(
  load: (query: string, after: string | null) => Promise<StorePageResult>,
  initial: StorePage | null,
  initialError: ReleaseFailure | null = null,
) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<StorePage>(initial ?? { stores: [], after: null });
  /** The query the rows on screen answer — not the one still being typed. */
  const [answered, setAnswered] = useState('');
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);
  const newest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      newest.current += 1;
    },
    [],
  );

  const request = async (wanted: string, more: boolean) => {
    const turn = ++newest.current;
    setLoading(true);
    let result: StorePageResult;
    try {
      result = await load(wanted, more ? page.after : null);
    } catch {
      // The action itself could not be reached, which rejects rather than returns.
      result = { ok: false, error: { message: 'error.unreachable' } };
    }
    if (turn !== newest.current) return;
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setAnswered(wanted);
    setPage({
      stores: more ? [...page.stores, ...result.stores] : result.stores,
      after: result.after,
    });
  };

  return {
    query,
    answered,
    stores: page.stores,
    hasMore: page.after !== null,
    error,
    loading,
    search: (value: string) => {
      setQuery(value);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void request(value, false), TYPING_PAUSE_MS);
    },
    more: () => void request(answered, true),
    reload: () => void request(query, false),
  };
}

export type StoreSearch = ReturnType<typeof useStoreSearch>;

export function useModuleStores(
  moduleId: string,
  initial: StorePage | null,
  error: ReleaseFailure | null,
) {
  return useStoreSearch((query, after) => listModuleStores(moduleId, query, after), initial, error);
}

export function ModuleStorePicker({
  missing,
  saved,
  added,
  removed,
  disabled,
  onAdd,
  onRemove,
  onUndo,
}: {
  /** A save was refused because the list would be empty. */
  readonly missing: boolean;
  readonly saved: StoreSearch;
  readonly added: readonly PlatformStoreRef[];
  readonly removed: readonly PlatformStoreRef[];
  readonly disabled: boolean;
  readonly onAdd: (store: PlatformStoreRef) => void;
  readonly onRemove: (store: PlatformStoreRef) => void;
  /** Takes back a pending addition or removal. */
  readonly onUndo: (store: PlatformStoreRef) => void;
}) {
  const t = useTranslate();
  const [said, setSaid] = useState<{ key: string; name: string } | null>(null);
  const removedIds = new Set(removed.map((store) => store.storeId));
  const addedIds = new Set(added.map((store) => store.storeId));
  const savedIds = new Set(saved.stores.map((store) => store.storeId));
  const heading = useRef<HTMLDivElement>(null);

  const act = (key: string, store: PlatformStoreRef, run: (store: PlatformStoreRef) => void) => {
    run(store);
    setSaid({ key, name: store.name });
  };

  return (
    <Card>
      <BlockStack gap="400">
        <div ref={heading} tabIndex={-1} style={{ outline: 'none' }}>
          <Text as="h2" variant="headingMd">
            {t('platform.picker.title')}
          </Text>
        </div>
        <div role="status" className="df-opsaid">
          {/* What will be saved is said while there is something to save. */}
          {said && (said.key === 'platform.picker.said.undone' || added.length + removed.length > 0)
            ? t(said.key, { name: said.name })
            : null}
        </div>

        {added.length > 0 ? (
          <ul className="df-oprows" aria-label={t('platform.picker.pending')}>
            {added.map((store) => (
              <StoreRow key={store.storeId} store={store} badge={t('platform.picker.toAdd')}>
                <Button
                  size="slim"
                  disabled={disabled}
                  accessibilityLabel={t('platform.picker.undo.name', { name: store.name })}
                  onClick={() => {
                    act('platform.picker.said.undone', store, onUndo);
                    // This row is about to go, and focus would go with it.
                    heading.current?.focus();
                  }}
                >
                  {t('platform.picker.undo')}
                </Button>
              </StoreRow>
            ))}
          </ul>
        ) : null}

        {saved.query !== '' || saved.stores.length > 0 || saved.error ? (
          <TextField
            label={t('platform.picker.searchList')}
            type="search"
            autoComplete="off"
            value={saved.query}
            onChange={saved.search}
          />
        ) : null}
        <StoreResults
          search={saved}
          label={t('platform.picker.title')}
          emptyKey={saved.answered ? 'platform.picker.noMatch' : 'platform.picker.empty'}
        >
          {(store) => {
            const going = removedIds.has(store.storeId);
            return (
              <StoreRow
                key={store.storeId}
                store={store}
                badge={going ? t('platform.picker.toRemove') : undefined}
              >
                <Button
                  size="slim"
                  disabled={disabled}
                  accessibilityLabel={t(
                    going ? 'platform.picker.undo.name' : 'platform.picker.remove.name',
                    { name: store.name },
                  )}
                  onClick={() =>
                    going
                      ? act('platform.picker.said.undone', store, onUndo)
                      : act('platform.picker.said.removed', store, onRemove)
                  }
                >
                  {t(going ? 'platform.picker.undo' : 'platform.picker.remove')}
                </Button>
              </StoreRow>
            );
          }}
        </StoreResults>

        <Divider />
        <AddStores
          error={missing ? t('platform.picker.missing') : undefined}
          disabled={disabled}
          isListed={(id) => addedIds.has(id) || (savedIds.has(id) && !removedIds.has(id))}
          onAdd={(store) =>
            // Adding back a store that is only pending removal is an undo.
            removedIds.has(store.storeId)
              ? act('platform.picker.said.undone', store, onUndo)
              : act('platform.picker.said.added', store, onAdd)
          }
        />
      </BlockStack>
    </Card>
  );
}

function AddStores({
  error,
  disabled,
  isListed,
  onAdd,
}: {
  readonly error: string | undefined;
  readonly disabled: boolean;
  readonly isListed: (storeId: string) => boolean;
  readonly onAdd: (store: PlatformStoreRef) => void;
}) {
  const t = useTranslate();
  const found = useStoreSearch(findPlatformStores, null);
  const asked = found.query.trim() !== '';

  return (
    <BlockStack gap="300">
      <div id="module-add-stores">
        <TextField
          label={t('platform.picker.add')}
          helpText={t('platform.picker.add.help')}
          error={error}
          type="search"
          autoComplete="off"
          disabled={disabled}
          value={found.query}
          onChange={found.search}
        />
      </div>
      {asked ? (
        <StoreResults
          search={found}
          label={t('platform.picker.results')}
          emptyKey="platform.picker.noMatch"
        >
          {(store) => {
            const listed = isListed(store.storeId);
            return (
              <StoreRow key={store.storeId} store={store}>
                <Button
                  size="slim"
                  disabled={disabled || listed}
                  accessibilityLabel={t(
                    listed ? 'platform.picker.listed.name' : 'platform.picker.add.name',
                    { name: store.name },
                  )}
                  onClick={() => onAdd(store)}
                >
                  {t(listed ? 'platform.picker.listed' : 'platform.picker.add.action')}
                </Button>
              </StoreRow>
            );
          }}
        </StoreResults>
      ) : null}
    </BlockStack>
  );
}

function StoreResults({
  search,
  label,
  emptyKey,
  children,
}: {
  readonly search: StoreSearch;
  readonly label: string;
  readonly emptyKey: string;
  readonly children: (store: PlatformStoreRef) => React.ReactNode;
}) {
  const t = useTranslate();
  // Between a keystroke and its answer the rows belong to the previous search.
  const settling = search.loading || search.query !== search.answered;

  if (search.error && !search.loading) {
    return (
      <LoadErrorBanner
        resourceKey="platform.resource.stores"
        error={search.error}
        onRetry={search.reload}
      />
    );
  }

  return (
    <BlockStack gap="300">
      <div role="status">
        {settling ? (
          <Text tone="subdued" variant="bodySm">
            {t('kit.loading')}
          </Text>
        ) : search.stores.length === 0 ? (
          <Text tone="subdued">{t(emptyKey, { query: search.answered })}</Text>
        ) : null}
      </div>
      {search.stores.length > 0 ? (
        <ul className="df-oprows" aria-label={label} aria-busy={settling}>
          {search.stores.map(children)}
        </ul>
      ) : null}
      {search.hasMore && !settling ? (
        <InlineStack>
          <Button onClick={search.more}>{t('platform.picker.more')}</Button>
        </InlineStack>
      ) : null}
    </BlockStack>
  );
}

function StoreRow({
  store,
  badge,
  children,
}: {
  readonly store: PlatformStoreRef;
  readonly badge?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <li>
      <InlineStack align="space-between" gap="200">
        <BlockStack>
          <InlineStack gap="200">
            <Text fontWeight="medium" breakWord>
              {store.name}
            </Text>
            {badge ? <Badge tone="warning">{badge}</Badge> : null}
          </InlineStack>
          <Text tone="subdued" variant="bodySm" breakWord>
            {[store.handle, store.organizationName].filter(Boolean).join(' · ')}
          </Text>
        </BlockStack>
        {children}
      </InlineStack>
    </li>
  );
}

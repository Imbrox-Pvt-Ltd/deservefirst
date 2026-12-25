'use client';

/**
 * UI · templates/own-views.tsx
 * A person's own views of a list: made, saved over, renamed, duplicated, deleted.
 *
 * The built-in ones belong to the screen and are never changed; an own view is
 * one that is not `shared`. Everything here is drawn only when the screen can
 * carry it out. A refusal leaves the dialog open with what was typed.
 * Layer: ui.
 */

import { useState, type ReactNode } from 'react';

import { serializeListQuery, serializeSort, type SavedView } from '@deservefirst/contracts';

import { useTranslate } from '../i18n/provider';
import type { MenuAction } from '../kit/Menu';
import { BlockStack, Banner, Modal, Text, TextField, toast } from '../primitives';
import type { ListState } from './use-list-state';

export type ViewResult<T extends object> = ({ readonly ok: true } & T) | { readonly ok: false; readonly message: string };

export interface ViewActions {
  /** The order of the rows is part of a view here, so a changed one can be saved. */
  readonly keepsSort?: boolean;
  /** `order` only where it is kept: as in the address, or null for the list's own. */
  create(name: string, query: string, order?: string | null): Promise<ViewResult<{ view: SavedView }>>;
  save(id: string, query: string, order?: string | null): Promise<ViewResult<object>>;
  rename(id: string, name: string): Promise<ViewResult<object>>;
  duplicate(id: string, name: string): Promise<ViewResult<{ view: SavedView }>>;
  remove(id: string): Promise<ViewResult<object>>;
}

/** The API holds the same limit. */
const NAME_MAX = 40;

type Asking = { readonly what: 'create' | 'rename' | 'duplicate' | 'delete'; readonly view?: SavedView };

export interface OwnViews {
  readonly onCreateView?: () => void;
  readonly onSaveView?: () => void;
  actionsFor(view: SavedView): readonly MenuAction[];
  readonly dialog: ReactNode;
  /** The rows are in another order than the open view keeps. */
  readonly sortChanged: boolean;
}

const NOTHING: OwnViews = { actionsFor: () => [], dialog: null, sortChanged: false };

export function useOwnViews(views: readonly SavedView[], state: Pick<ListState, 'query' | 'selectView'>, actions?: ViewActions): OwnViews {
  const t = useTranslate();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  if (!actions) return NOTHING;

  const present = views.find((view) => view.id === state.query.savedViewId);
  const own = present && !present.shared ? present : undefined;
  const text = () => serializeListQuery(state.query).get('query') ?? '';
  const order = actions.keepsSort ? serializeSort(state.query.sort) : undefined;

  const ask = (next: Asking, startsAs = '') => {
    setAsking(next);
    setName(startsAs);
    setRefusal(null);
  };

  /** One request at a time; an answer that never comes is a refusal too. */
  const run = async <T extends object>(work: () => Promise<ViewResult<T>>): Promise<(T & { ok: true }) | null> => {
    if (busy) return null;
    setBusy(true);
    setRefusal(null);
    try {
      const result = await work();
      if (result.ok) return result as T & { ok: true };
      setRefusal(result.message);
    } catch {
      setRefusal(t('kit.views.failed'));
    } finally {
      setBusy(false);
    }
    return null;
  };

  const confirm = async () => {
    if (!asking) return;
    const { what, view } = asking;
    const called = name.trim();
    if (what !== 'delete' && called === '') return;
    // The API keeps a person's own names apart; only this screen knows what the built-in ones are called here.
    if (what !== 'delete' && views.some((one) => one.shared && t(one.name).toLowerCase() === called.toLowerCase())) {
      return setRefusal(t('view.error.name.taken'));
    }
    if (what === 'create' || what === 'duplicate') {
      const made = await run(() => (view ? actions.duplicate(view.id, called) : actions.create(called, text(), order)));
      if (!made) return;
      state.selectView(made.view.id);
    } else if (what === 'rename' && view) {
      if (!(await run(() => actions.rename(view.id, called)))) return;
    } else if (view) {
      if (!(await run(() => actions.remove(view.id)))) return;
      state.selectView(null);
    }
    setAsking(null);
    toast(t(what === 'delete' ? 'kit.views.deleted' : 'kit.views.saved'));
  };

  const removing = asking?.what === 'delete';
  const titles = { create: 'kit.views.new', rename: 'kit.views.rename', duplicate: 'kit.views.duplicate' } as const;

  const title = !asking
    ? ''
    : asking.what === 'delete'
      ? t('kit.views.delete.title')
      : t(titles[asking.what]);

  return {
    sortChanged: order !== undefined && own !== undefined && order !== serializeSort(own.sort),
    onCreateView: () => ask({ what: 'create' }),
    onSaveView: own
      ? () => void run(() => actions.save(own.id, text(), order)).then((saved) => saved && toast(t('kit.views.saved')))
      : undefined,
    actionsFor: (view) =>
      view.shared
        ? []
        : [
            { content: t('kit.views.rename'), icon: 'edit', onAction: () => ask({ what: 'rename', view }, view.name) },
            {
              content: t('kit.views.duplicate'),
              icon: 'duplicate',
              onAction: () => ask({ what: 'duplicate', view }, t('kit.views.copyOf', { name: view.name }).slice(0, NAME_MAX)),
            },
            { content: t('kit.views.delete'), icon: 'delete', destructive: true, onAction: () => ask({ what: 'delete', view }) },
          ],
    dialog: (
      <>
        {refusal && !asking ? <Banner tone="critical" onDismiss={() => setRefusal(null)}>{refusal}</Banner> : null}
        {asking ? (
          <Modal
            open
            destructive={removing}
            title={title}
            onClose={() => (busy ? undefined : setAsking(null))}
            primaryAction={{
              content: t(removing ? 'kit.views.delete' : asking.what === 'rename' ? 'kit.views.save' : 'kit.views.create'),
              loading: busy,
              disabled: !removing && name.trim() === '',
              onAction: () => void confirm(),
            }}
            secondaryAction={{ content: t('kit.cancel'), disabled: busy, onAction: () => setAsking(null) }}
          >
            {removing ? (
              <BlockStack gap="300">
                <Text as="p">{t('kit.views.delete.body', { name: asking.view?.name ?? '' })}</Text>
                {refusal ? <Banner tone="critical">{refusal}</Banner> : null}
              </BlockStack>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void confirm();
                }}
              >
                <TextField
                  label={t('kit.views.name')}
                  value={name}
                  onChange={setName}
                  maxLength={NAME_MAX}
                  autoComplete="off"
                  helpText={t('kit.views.name.help', { max: NAME_MAX })}
                  error={refusal ?? undefined}
                />
              </form>
            )}
          </Modal>
        ) : null}
      </>
    ),
  };
}

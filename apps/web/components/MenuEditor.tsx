'use client';

/**
 * Web · components/MenuEditor.tsx
 * One storefront menu: its title, its handle, and a tree of links.
 *
 * The whole menu is saved at once with the version it was loaded at, because a
 * merchant thinks of it as one thing. Items move by dragging or from the
 * keyboard; both go through `lib/menu-tree`, so neither can build a menu the
 * platform would refuse. An item that leads nowhere is marked here, where the
 * merchant is, rather than found by a visitor.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState } from 'react';

import { storePaths } from '@deservefirst/contracts';
import {
  Banner,
  BlockStack,
  Button,
  Box,
  Card,
  ContextualSaveBar,
  Icon,
  Modal,
  Page,
  Text,
  TextField,
  toast,
  useTranslate,
} from '@deservefirst/ui';

import { readTranslations } from '../app/actions/content-admin';
import { deleteMenu, storeMenu } from '../app/actions/menus';
import type { LockedReach } from '../lib/content-admin';
import {
  blockEnd,
  landing,
  moveRow,
  replaceItem,
  stepRow,
  toRows,
  toTree,
  within,
  type MenuStep,
} from '../lib/menu-tree';
import type { Part } from '../lib/part-read';
import type { MenuDetailDto, MenuItemDto, MenuLinkDto, ProductTranslationsDto } from '../lib/types';
import { tellForm, type KeptLabels } from '../lib/kept-words';
import { MenuItemDialog } from './MenuItemDialog';
import { MENU_LEVEL_WIDTH, MenuItemRow, type MenuDropMark } from './MenuItemRow';
import { MenuTranslations } from './MenuTranslations';
import { UnreadPart } from './UnreadPart';
import { DraftOffersPlace, useDeviceDraft } from './platform/DeviceDraft';
import { useLeave } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface MenuEditorProps {
  readonly handle: string;
  /** Null for a menu that does not exist yet. */
  readonly menu: MenuDetailDto | null;
  readonly canManage: boolean;
  /** Why not, when the person may write content and only publishing is missing. */
  readonly locked?: LockedReach;
  /** Null when they could not be read, which is not the same as having none. */
  readonly translations?: ProductTranslationsDto | null;
  /** Where languages are added, for somebody who may open it. */
  readonly languagesUrl?: string;
  /** What could not be read, and is said to be missing. */
  readonly unread?: readonly Part[];
}

interface Draft {
  readonly title: string;
  readonly handle: string;
  readonly items: readonly MenuItemDto[];
}

type Editing =
  | { readonly kind: 'edit'; readonly item: MenuItemDto }
  | { readonly kind: 'add'; readonly parentId: string | null };

const draftOf = (menu: MenuDetailDto | null): Draft => ({
  title: menu?.title ?? '',
  handle: menu?.handle ?? '',
  items: menu?.items ?? [],
});

const LABELS: KeptLabels<Draft> = { title: 'menu.field.menuTitle', handle: 'menus.column.handle', items: 'menu.items' };

/** The items as lines, indented by level, for somebody who may only copy them. */
const itemsAsText = (items: readonly MenuItemDto[], indent = ''): string =>
  items
    .flatMap((item) => [
      `${indent}${item.title}${item.url ? ` (${item.url})` : ''}`,
      ...(item.children.length > 0 ? [itemsAsText(item.children, `${indent}  `)] : []),
    ])
    .join('\n');

const linksOf = (menu: MenuDetailDto | null): ReadonlyMap<string, MenuLinkDto> =>
  new Map((menu?.links ?? []).map((link) => [link.itemId, link]));

const handleFrom = (title: string): string =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** A menu longer than the screen: holding an item near the edge moves the page. */
function scrollNearEdge(inside: HTMLElement | null, y: number): void {
  const pane = inside?.closest('main');
  if (!pane) return;
  const { top, bottom } = pane.getBoundingClientRect();
  if (y < top + 48) pane.scrollBy(0, -16);
  else if (y > bottom - 48) pane.scrollBy(0, 16);
}

export function MenuEditor({
  handle,
  menu,
  canManage,
  locked,
  translations: givenTranslations = null,
  unread = [],
  languagesUrl,
}: MenuEditorProps) {
  const router = useRouter();
  const leave = useLeave();
  const t = useTranslate();
  const [stored, setStored] = useState(menu);
  const [translations, setTranslations] = useState(givenTranslations);
  const [draft, setDraft] = useState<Draft>(() => draftOf(menu));
  const [links, setLinks] = useState(() => linksOf(menu));
  const [handleTyped, setHandleTyped] = useState(menu !== null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<MenuItemDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** A new menu nobody answered for: the save may be tried again from the message. */
  const [again, setAgain] = useState(false);
  const [pending, startTransition] = useFormWork((sentence) => {
    setDeleting(false);
    setFailure(sentence);
  });
  /** The handle is a line to read until somebody wants to change it. */
  const [naming, setNaming] = useState(false);
  const helpId = useId();
  const [announcement, setAnnouncement] = useState('');
  const [drag, setDrag] = useState<{ id: string; to: number; depth: number } | null>(null);
  const dragStart = useRef<{ x: number; depth: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const rows = useMemo(() => toRows(draft.items), [draft.items]);
  const base = useMemo(() => draftOf(stored), [stored]);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(base), [draft, base]);
  // The items are one piece: half of somebody's tree in somebody else's is no menu.
  const { offer } = useDeviceDraft<Draft>({
    kind: 'menu',
    record: menu?.id ?? null,
    base,
    form: draft,
    locked: !canManage,
    tell: tellForm<Draft>(t, LABELS, { items: (items: readonly MenuItemDto[]) => itemsAsText(items) }),
    onRestore: (restored) => {
      if (restored.handle !== undefined) {
        setHandleTyped(true);
        setNaming(true);
      }
      change(restored);
    },
  });

  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  const setItems = (items: readonly MenuItemDto[]) => change({ items });
  const nameOf = (item: MenuItemDto) => item.title || t('menu.item.untitled');
  const indexOf = (id: string) => rows.findIndex((row) => row.item.id === id);

  const save = () =>
    startTransition(async () => {
      setFailure(null);
      setAgain(false);
      const result = await storeMenu(
        handle,
        stored ? { id: stored.id, version: stored.version } : null,
        draft,
      ).catch((): Awaited<ReturnType<typeof storeMenu>> => ({ ok: false, error: 'error.notKnown' }));
      if (!result.ok) {
        // A new menu may be there already, and a reload would only empty this form.
        const again = !stored && result.error === 'error.notKnown';
        setAgain(again);
        setFailure(again ? t('cms.create.notKnown') : t(result.error, result.params));
        return;
      }
      setNaming(false);
      setStored(result.data);
      setDraft(draftOf(result.data));
      setLinks(linksOf(result.data));
      setHandleTyped(true);
      toast(t('menu.saved.body'));
      if (!stored) router.replace(storePaths.menu(handle, result.data.id));
    });

  const remove = () =>
    startTransition(async () => {
      if (!stored) return;
      const result = await deleteMenu(handle, stored.id);
      setDeleting(false);
      if (!result.ok) {
        setFailure(t(result.error, result.params));
        return;
      }
      // The menu is gone, so there is nothing left to lose by leaving.
      setDraft(draftOf(stored));
      toast(t('menu.deleted'));
      router.push(storePaths.menus(handle));
    });

  const step = (id: string, direction: MenuStep) => {
    const from = indexOf(id);
    const title = nameOf(rows[from]!.item);
    const next = stepRow(rows, from, direction);
    if (!next) {
      setAnnouncement(t('menu.move.blocked', { title }));
      return;
    }
    setItems(toTree(next));
    const at = next.findIndex((row) => row.item.id === id);
    setAnnouncement(
      t('menu.move.done', {
        title,
        position: at + 1,
        total: next.length,
        level: next[at]!.depth,
      }),
    );
  };

  /** The gap under the pointer, counted without the rows being dragged. */
  const gapAt = (from: number, y: number): number => {
    const end = blockEnd(rows, from);
    const elements = [...(list.current?.querySelectorAll('[data-menu-row]') ?? [])];
    return elements.filter((element, index) => {
      if (within(index, from, end)) return false;
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2 < y;
    }).length;
  };

  const dragTo = (id: string, x: number, y: number) => {
    const start = dragStart.current;
    if (!start) return;
    scrollNearEdge(list.current, y);
    const from = indexOf(id);
    const wanted = start.depth + Math.round((x - start.x) / MENU_LEVEL_WIDTH);
    const place = landing(rows, from, gapAt(from, y), wanted);
    if (place) setDrag({ id, ...place });
  };

  const endDrag = () => {
    dragStart.current = null;
    setDrag(null);
  };

  const drop = (id: string) => {
    const next = drag ? moveRow(rows, indexOf(id), drag.to, drag.depth) : null;
    if (next) setItems(toTree(next));
    endDrag();
  };

  const apply = (item: MenuItemDto, link: MenuLinkDto) => {
    setLinks((current) => new Map(current).set(item.id, link));
    if (editing?.kind === 'edit') {
      setItems(replaceItem(draft.items, item.id, (old) => ({ ...item, children: old.children })));
    } else if (editing?.parentId) {
      setItems(
        replaceItem(draft.items, editing.parentId, (old) => ({
          ...old,
          children: [...old.children, item],
        })),
      );
    } else {
      setItems([...draft.items, item]);
    }
    setEditing(null);
  };

  const broken = rows.filter((row) => (links.get(row.item.id)?.state ?? 'ok') !== 'ok').length;
  const lifted = drag ? indexOf(drag.id) : -1;
  const liftedEnd = drag ? blockEnd(rows, lifted) : -1;
  /**
   * Where the drop would land, drawn inside a row that is already there. A row
   * of its own would make React re-insert the dragged one, which ends the drag:
   * the browser lets go of the pointer when its element leaves the page.
   */
  const dropAt = (id: string, depth: number): MenuDropMark | null => {
    if (!drag) return null;
    const still = rows.filter((_, index) => !within(index, lifted, liftedEnd));
    const indent = (drag.depth - depth) * MENU_LEVEL_WIDTH;
    if (still[drag.to]?.item.id === id) return { side: 'above', indent };
    const last = drag.to === still.length && still[still.length - 1]?.item.id === id;
    return last ? { side: 'below', indent } : null;
  };

  return (
    <>
      {(dirty || !stored) && canManage ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, loading: pending, disabled: pending }}
          discardAction={{
            atOnce: !stored && !dirty,
            onAction: () => {
              // Nothing was written yet, so there is only the way back.
              if (!stored && !dirty) return router.push(storePaths.menus(handle));
              setNaming(false);
              setDraft(draftOf(stored));
              setLinks(linksOf(stored));
              setHandleTyped(stored !== null);
              setFailure(null);
            },
          }}
        />
      ) : null}

      <Page
        title={stored ? stored.title : t('menus.new')}
        narrowWidth
        backAction={{
          content: t('nav.store.menus'),
          onAction: () => leave(() => router.push(storePaths.menus(handle))),
        }}
        moreActions={
          stored && !stored.isDefault && canManage
            ? [{ content: t('menu.delete'), destructive: true, onAction: () => setDeleting(true) }]
            : []
        }
      >
        <BlockStack gap="400">
          {canManage ? null : (
            <Banner tone="info" title={t('cms.readOnly.title')}>
              <Text as="p">{t(locked ? `content.live.${locked}` : 'cms.readOnly.body')}</Text>
            </Banner>
          )}
          {offer}
          <DraftOffersPlace />
          {failure ? (
            <Banner tone="critical" title={t('state.saveFailed')}>
              <BlockStack gap="200" inlineAlign="start">
                <Text as="p">{failure}</Text>
                {again ? (
                  <Button size="slim" loading={pending} onClick={save}>
                    {t('cms.tryAgain')}
                  </Button>
                ) : null}
              </BlockStack>
            </Banner>
          ) : null}
          {broken > 0 ? (
            <Banner tone="warning" title={t('menu.links.broken.title', { count: broken })}>
              <Text as="p">{t('menu.links.broken.body')}</Text>
            </Banner>
          ) : null}

          <Card>
            <BlockStack gap="300">
              <TextField
                label={t('menu.field.menuTitle')}
                placeholder={t('menu.name.example')}
                value={draft.title}
                disabled={!canManage}
                autoComplete="off"
                onChange={(title) =>
                  change({ title, ...(handleTyped ? {} : { handle: handleFrom(title) }) })
                }
              />
              {naming ? (
                <TextField
                  label={t('menus.column.handle')}
                  value={draft.handle}
                  disabled={!canManage}
                  autoComplete="off"
                  helpText={t('menu.handle.edit')}
                  onChange={(next) => {
                    setHandleTyped(true);
                    change({ handle: next.trim().toLowerCase() });
                  }}
                />
              ) : (
                <div className="df-menuhandle">
                  <Text as="span" breakWord>{t('menu.handle.line', { handle: draft.handle })}</Text>
                  {canManage && !stored?.isDefault ? (
                    <Button
                      variant="tertiary"
                      icon="edit"
                      accessibilityLabel={t('menu.handle.change')}
                      onClick={() => setNaming(true)}
                    />
                  ) : null}
                </div>
              )}
            </BlockStack>
          </Card>

          <Card
            title={t('menu.items')}
          >
            <div>
              {canManage && rows.length > 0 ? (
                <p id={helpId} className="df-visually-hidden">{t('menu.move.help')}</p>
              ) : null}
              {rows.length === 0 ? (
                stored ? (
                  <Box paddingBlockEnd="300">
                    <Text as="p" tone="subdued">{t('menu.empty')}</Text>
                  </Box>
                ) : null
              ) : (
                <ul className="df-menutree" ref={list} aria-label={t('menu.items')}>
                  {rows.map(({ item, depth }, index) => (
                    <MenuItemRow
                      key={item.id}
                      item={item}
                      name={nameOf(item)}
                      depth={depth}
                      lifted={within(index, lifted, liftedEnd)}
                      drop={dropAt(item.id, depth)}
                      link={links.get(item.id)}
                      canManage={canManage}
                      help={helpId}
                      onStep={(direction) => step(item.id, direction)}
                      onLift={(x) => {
                        dragStart.current = { x, depth };
                      }}
                      onDrag={(x, y) => dragTo(item.id, x, y)}
                      onDrop={() => drop(item.id)}
                      onCancel={endDrag}
                      onEdit={() => setEditing({ kind: 'edit', item })}
                      onAdd={() => setEditing({ kind: 'add', parentId: item.id })}
                      onRemove={() => setRemoving(item)}
                    />
                  ))}
                </ul>
              )}
              {canManage ? (
                <button
                  type="button"
                  className="df-menutree__add"
                  onClick={() => setEditing({ kind: 'add', parentId: null })}
                >
                  <Icon name="plus-circle" size={18} />
                  {t('menu.item.add')}
                </button>
              ) : null}
              <div role="status" className="df-visually-hidden">
                {announcement}
              </div>
            </div>
          </Card>

          {stored && translations ? (
            <MenuTranslations
              menu={stored}
              items={draft.items}
              translations={translations}
              canManage={canManage}
              languagesUrl={languagesUrl}
            />
          ) : stored && unread.includes('translations') ? (
            <UnreadPart
              title={t('product.translations.title')}
              keep={`menu:${stored.id}`}
              read={() => readTranslations('menus', stored.id)}
              onRead={setTranslations}
            />
          ) : null}
        </BlockStack>
      </Page>

      {editing ? (
        <MenuItemDialog
          item={editing.kind === 'edit' ? editing.item : null}
          link={editing.kind === 'edit' ? links.get(editing.item.id) : undefined}
          onApply={apply}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <Modal
        open={removing !== null}
        destructive
        title={t('menu.item.remove.title', { title: removing ? nameOf(removing) : '' })}
        onClose={() => setRemoving(null)}
        primaryAction={{
          content: t('variants.remove'),
          onAction: () => {
            if (removing) setItems(replaceItem(draft.items, removing.id, () => null));
            setRemoving(null);
          },
        }}
        secondaryAction={{ content: t('menu.cancel'), onAction: () => setRemoving(null) }}
      >
        {t(removing?.children.length ? 'menu.item.remove.nested' : 'menu.item.remove.body')}
      </Modal>

      <Modal
        open={deleting}
        destructive
        title={t('menu.delete.title', { title: stored?.title ?? '' })}
        onClose={() => setDeleting(false)}
        primaryAction={{ content: t('menu.delete'), loading: pending, onAction: remove }}
        secondaryAction={{ content: t('menu.cancel'), onAction: () => setDeleting(false) }}
      >
        {t('menu.delete.body')}
      </Modal>
    </>
  );
}

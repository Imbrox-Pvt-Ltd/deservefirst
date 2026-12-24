'use client';

/**
 * Web · components/MenuItemDialog.tsx
 * What a menu item says and where it goes.
 *
 * Link is one field: choose a kind of page and then one of that kind, or type to
 * search every kind at once. A record is chosen, never typed: the item keeps the
 * record's id, and that is what survives a rename. A web address, an email or
 * `#` can be typed.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import {
  Badge,
  BlockStack,
  Button,
  Icon,
  Modal,
  Spinner,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { findMenuTargets, menuLinkKinds } from '../app/actions/menus';
import { typedAddress } from '../lib/menu-tree';
import type { MenuItemDto, MenuLinkDto, MenuLinkTargetDto } from '../lib/types';

/** Somewhere to go. The id is empty when it is not one of the store's records. */
type Destination = MenuLinkTargetDto;
type Kind = MenuLinkTargetDto['type'];

/** As many as the server sends of one kind. */
const PAGE = 20;

export interface MenuItemDialogProps {
  /** Null when adding. */
  readonly item: MenuItemDto | null;
  readonly link: MenuLinkDto | undefined;
  readonly onApply: (item: MenuItemDto, link: MenuLinkDto) => void;
  readonly onClose: () => void;
}

export function MenuItemDialog({ item, link, onApply, onClose }: MenuItemDialogProps) {
  const t = useTranslate();
  const fixed: readonly Destination[] = [
    { type: 'home', id: '', title: t('menu.target.home'), url: '/', visible: true },
    { type: 'search', id: '', title: t('menu.target.search'), url: '/search', visible: true },
  ];

  const [label, setLabel] = useState(item?.title ?? '');
  const [chosen, setChosen] = useState<Destination | null>(() => {
    if (!item || item.target === 'http') return null;
    if (item.subjectId === null) return fixed.find((entry) => entry.type === item.target) ?? null;
    // A deleted record has no title left, so there is nothing to keep chosen.
    return link?.subjectTitle
      ? {
          type: item.target,
          id: item.subjectId,
          title: link.subjectTitle,
          url: link.url,
          visible: link.state !== 'unpublished',
        }
      : null;
  });
  const [text, setText] = useState(
    () => chosen?.title ?? (item?.target === 'http' ? item.url : ''),
  );
  /** Null while every kind is on offer. */
  const [kind, setKind] = useState<Kind | null>(null);
  const [kinds, setKinds] = useState<readonly Kind[]>([]);
  const [found, setFound] = useState<readonly Destination[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const typed = typedAddress(text);
  // With something chosen the field shows its name, which is not a search.
  const settled = chosen !== null || typed !== null;
  const term = settled ? '' : text.trim();
  /** The first step: nothing searched for and no kind chosen, so nothing to read. */
  const choosingKind = kind === null && term === '';

  // What had the focus leaves the window with each step, so the field takes it.
  const field = useRef<HTMLDivElement>(null);
  const toField = () => requestAnimationFrame(() => field.current?.querySelector('input')?.focus());
  const open = (next: Kind | null) => {
    setKind(next);
    setChosen(null);
    setText('');
    setFound(null);
    toField();
  };
  const pick = (entry: Destination) => {
    setChosen(entry);
    setText(entry.title);
    // The record's name is the label most people want.
    if (label.trim() === '') setLabel(entry.title);
    toField();
  };

  useEffect(() => {
    let current = true;
    void menuLinkKinds().then((result) => {
      if (!current) return;
      if (result.ok) setKinds(result.data);
      else setFailure(t(result.error, result.params));
    });
    return () => {
      current = false;
    };
  }, [t]);

  useEffect(() => {
    if (settled || choosingKind) return;
    let current = true;
    // Waits for a pause in typing, so a word is one search.
    const timer = setTimeout(() => {
      void findMenuTargets(term, kind ?? undefined).then((result) => {
        // A slower answer to an earlier word must not replace this one.
        if (!current) return;
        setFound(result.ok ? result.data : []);
        setFailure(result.ok ? null : t(result.error, result.params));
      });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, kind, settled, choosingKind, t]);

  const destination: Destination | null =
    chosen ?? (typed ? { type: 'http', id: '', title: typed, url: typed, visible: true } : null);
  const matches = (title: string) => title.toLowerCase().includes(term.toLowerCase());
  const openKinds = kind === null ? kinds.filter((entry) => matches(t(`menu.kind.${entry}`))) : [];
  const options = [
    ...(kind === null ? fixed.filter((entry) => matches(entry.title)) : []),
    ...(choosingKind ? [] : (found ?? [])),
  ];
  const waiting = !choosingKind && found === null;

  const apply = () => {
    if (!destination) return;
    const id = item?.id ?? `mi-${crypto.randomUUID()}`;
    const { type, url, title, visible } = destination;
    onApply(
      {
        id,
        title: label.trim(),
        target: type,
        url,
        subjectId: destination.id || null,
        children: item?.children ?? [],
      },
      {
        itemId: id,
        state: visible ? 'ok' : 'unpublished',
        subjectTitle: destination.id ? title : null,
        url,
      },
    );
  };

  return (
    <Modal
      open
      title={t(item ? 'menu.item.edit.title' : 'menu.item.add')}
      onClose={onClose}
      primaryAction={{
        content: t(item ? 'menu.item.apply' : 'menu.item.addAction'),
        disabled: label.trim() === '' || destination === null,
        onAction: apply,
      }}
      secondaryAction={{ content: t('menu.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        <TextField
          label={t('menu.field.label')}
          value={label}
          onChange={setLabel}
          autoComplete="off"
          maxLength={255}
        />
        <div ref={field}>
          <TextField
            label={t('menu.field.link')}
            value={text}
            onChange={(next) => {
              setText(next);
              setChosen(null);
            }}
            autoComplete="off"
            placeholder={t('menu.field.link.placeholder')}
            helpText={settled ? undefined : t('menu.field.link.help')}
            connectedRight={settled ? <Button onClick={() => open(null)}>{t('menu.pick.clear')}</Button> : undefined}
          />
        </div>
        {failure ? (
          <Text as="p" tone="critical">
            {failure}
          </Text>
        ) : null}
        {chosen ? (
          <div className="df-menupick__kind">
            {chosen.visible ? null : <Badge tone="warning">{t('menu.link.unpublished')}</Badge>}
            {t(`menu.target.${chosen.type}`)}
          </div>
        ) : null}
        {kind !== null && !settled ? (
          <div className="df-menupick__head">
            <Button variant="tertiary" size="slim" onClick={() => open(null)}>
              {t('menu.pick.back')}
            </Button>
            <Text as="h3" variant="headingSm">
              {t(`menu.kind.${kind}`)}
            </Text>
          </div>
        ) : null}
        {settled ? null : waiting ? (
          <Spinner size="small" accessibilityLabel={t('menu.pick.results')} />
        ) : options.length + openKinds.length === 0 ? (
          <Text as="p" tone="subdued">
            {t(term === '' ? 'menu.pick.empty' : 'menu.pick.none')}
          </Text>
        ) : (
          <ul className="df-menupick" aria-label={t(choosingKind ? 'menu.pick.kinds' : 'menu.pick.results')}>
            {options.map((entry) => (
              <li key={`${entry.type}:${entry.id}`}>
                <button type="button" className="df-menupick__option" onClick={() => pick(entry)}>
                  <span>{entry.title}</span>
                  <span className="df-menupick__kind">
                    {entry.visible ? null : (
                      <Badge tone="warning">{t('menu.link.unpublished')}</Badge>
                    )}
                    {entry.id && kind === null ? t(`menu.target.${entry.type}`) : null}
                  </span>
                </button>
              </li>
            ))}
            {openKinds.map((entry) => (
              <li key={entry}>
                <button type="button" className="df-menupick__option" onClick={() => open(entry)}>
                  <span>{t(`menu.kind.${entry}`)}</span>
                  <span className="df-menupick__kind" aria-hidden="true">
                    <Icon name="chevron-right" size={16} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!settled && kind !== null && found !== null && found.length >= PAGE ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('menu.pick.more', { count: PAGE })}
          </Text>
        ) : null}
      </BlockStack>
    </Modal>
  );
}

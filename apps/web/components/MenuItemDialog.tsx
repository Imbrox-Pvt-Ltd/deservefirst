'use client';

/**
 * Web · components/MenuItemDialog.tsx
 * What a menu item says and where it goes.
 *
 * Link is one searchable field over everything the store can link to. A record
 * is chosen, never typed: the item keeps the record's id, and that is what
 * survives a rename. A web address, an email or `#` can be typed.
 * Layer: web.
 */

import { useEffect, useState } from 'react';

import {
  Badge,
  BlockStack,
  Modal,
  Spinner,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { findMenuTargets } from '../app/actions/menus';
import { typedAddress } from '../lib/menu-tree';
import type { MenuItemDto, MenuLinkDto, MenuLinkTargetDto } from '../lib/types';

/** Somewhere to go. The id is empty when it is not one of the store's records. */
type Destination = MenuLinkTargetDto;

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
  const [found, setFound] = useState<readonly Destination[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const typed = typedAddress(text);
  // With something chosen the field shows its name, which is not a search.
  const term = chosen || typed ? '' : text.trim();

  useEffect(() => {
    let current = true;
    // Waits for a pause in typing, so a word is one search.
    const timer = setTimeout(() => {
      void findMenuTargets(term).then((result) => {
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
  }, [term, t]);

  const destination: Destination | null =
    chosen ?? (typed ? { type: 'http', id: '', title: typed, url: typed, visible: true } : null);
  const options = [
    ...fixed.filter((entry) => entry.title.toLowerCase().includes(term.toLowerCase())),
    ...(found ?? []),
  ];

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
        <TextField
          label={t('menu.field.link')}
          value={text}
          onChange={(next) => {
            setText(next);
            setChosen(null);
          }}
          autoComplete="off"
          placeholder={t('menu.field.link.placeholder')}
          helpText={t('menu.field.link.help')}
        />
        {failure ? (
          <Text as="p" tone="critical">
            {failure}
          </Text>
        ) : null}
        {found === null ? (
          <Spinner size="small" />
        ) : options.length === 0 ? (
          <Text as="p" tone="subdued">
            {t('menu.pick.none')}
          </Text>
        ) : (
          <ul className="df-menupick" aria-label={t('menu.pick.results')}>
            {options.map((entry) => (
              <li key={`${entry.type}:${entry.id}`}>
                <button
                  type="button"
                  className="df-menupick__option"
                  aria-pressed={chosen?.type === entry.type && chosen.id === entry.id}
                  onClick={() => {
                    setChosen(entry);
                    setText(entry.title);
                    // The record's name is the label most people want.
                    if (label.trim() === '') setLabel(entry.title);
                  }}
                >
                  <span>{entry.title}</span>
                  <span className="df-menupick__kind">
                    {entry.visible ? null : (
                      <Badge tone="warning">{t('menu.link.unpublished')}</Badge>
                    )}
                    {entry.id ? t(`menu.target.${entry.type}`) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </BlockStack>
    </Modal>
  );
}

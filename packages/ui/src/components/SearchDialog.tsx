'use client';

/**
 * UI · components/SearchDialog.tsx
 * Search over everything in the store, from anywhere (⌘K).
 *
 * Results come as somebody types, grouped by kind, with the screens of the
 * navigation among them. The chips narrow to one kind. The last searches are
 * kept on this device, per store, and can be cleared. Enter goes to the page
 * with all the results, which also is what there is when nothing can look
 * things up here.
 * Layer: ui.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { useTranslate } from '../i18n/provider';
import { Button } from '../kit/Button';
import { appLink } from './app-link';
import { Icon, type IconName } from './icons';

export interface SearchHit {
  readonly id: string;
  readonly title: string;
  readonly path: string;
}

export interface SearchGroupOfHits {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  readonly failed?: boolean;
  readonly hits: readonly SearchHit[];
}

export interface SearchDialogProps {
  readonly onClose: () => void;
  readonly storeName: string;
  /** Under which this device keeps the last searches. */
  readonly storageKey: string;
  readonly startsWith?: string;
  /** The kinds the chips offer, in the reader's language. */
  readonly kinds?: readonly { readonly id: string; readonly label: string }[];
  /** The screens of the navigation, which are searched here. */
  readonly screens: readonly SearchHit[];
  readonly onLookUp?: (term: string, kind: string | null) => Promise<readonly SearchGroupOfHits[]>;
  readonly onNavigate: (path: string) => void;
  /** All the results, on a page of their own. */
  readonly onSearch: (term: string) => void;
}

const KEPT = 5;
const TYPING_MS = 200;

function readRecent(key: string): readonly string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(kept) ? kept.filter((entry): entry is string => typeof entry === 'string').slice(0, KEPT) : [];
  } catch {
    return [];
  }
}

function keepRecent(key: string, terms: readonly string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(terms));
  } catch {
    // A private window keeps nothing, and the search works without it.
  }
}

/** Letters without their marks, so "reglages" finds "Réglages". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function SearchDialog({
  onClose, storeName, storageKey, startsWith = '', kinds = [], screens, onLookUp, onNavigate, onSearch,
}: SearchDialogProps) {
  const t = useTranslate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [term, setTerm] = useState(startsWith);
  const [kind, setKind] = useState<string | null>(null);
  const [recent, setRecent] = useState<readonly string[]>(() => readRecent(storageKey));
  const [found, setFound] = useState<{ readonly for: string; readonly groups: readonly SearchGroupOfHits[] } | null>(null);
  const words = term.trim();
  const asked = `${kind ?? ''}\n${words}`;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    element?.querySelector('input')?.select();
    return () => element?.close();
  }, []);

  const lookUp = useRef(onLookUp);
  lookUp.current = onLookUp;
  useEffect(() => {
    if (!words || !lookUp.current) return undefined;
    let left = false;
    const timer = setTimeout(() => {
      lookUp.current!(words, kind).then(
        (groups) => { if (!left) setFound({ for: asked, groups }); },
        () => { if (!left) setFound({ for: asked, groups: [{ id: 'failed', label: '', failed: true, hits: [] }] }); },
      );
    }, TYPING_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [words, kind, asked]);

  const pages = useMemo(
    () => (words && kind === null ? screens.filter((screen) => plain(screen.title).includes(plain(words))).slice(0, 4) : []),
    [screens, words, kind],
  );
  const waiting = Boolean(words && onLookUp && found?.for !== asked);
  const groups: readonly SearchGroupOfHits[] = !words
    ? []
    : [
        ...(pages.length > 0 ? [{ id: 'screens', label: t('search.screens'), icon: 'menu' as const, hits: pages }] : []),
        // The last answer stays until the next one is here, so the list does not blink.
        ...(found?.groups ?? []).filter((group) => group.failed || group.hits.length > 0),
      ];

  const hits = groups.reduce((sum, group) => sum + group.hits.length, 0);

  const remember = () => {
    if (!words) return;
    const next = [words, ...recent.filter((entry) => entry !== words)].slice(0, KEPT);
    keepRecent(storageKey, next);
  };
  const go = (act: () => void) => {
    remember();
    onClose();
    act();
  };

  /** Down and up walk the results from the field and back to it. */
  const onKeyDown = (event: { key: string; preventDefault(): void }) => {
    // A search field keeps the first Escape for itself, to empty it.
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    const stops = Array.from(dialog.current?.querySelectorAll<HTMLElement>('input, .df-find__hit') ?? []);
    if (stops.length < 2) return;
    event.preventDefault();
    const at = stops.indexOf(document.activeElement as HTMLElement);
    stops[(Math.max(at, 0) + step + stops.length) % stops.length]!.focus();
  };

  return (
    <dialog
      ref={dialog}
      className="df-find"
      aria-label={t('chrome.search')}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <form
        role="search"
        className="df-find__bar"
        onSubmit={(event) => {
          event.preventDefault();
          if (words) go(() => onSearch(words));
        }}
      >
        <Icon name="search" size={18} outline />
        <input
          type="search"
          value={term}
          placeholder={t('chrome.search')}
          aria-label={t('chrome.search')}
          autoComplete="off"
          onChange={(event) => setTerm(event.target.value)}
        />
        <button type="button" className="df-close" aria-label={t('kit.close')} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </form>

      {kinds.length > 1 ? (
        <div className="df-find__kinds" role="group" aria-label={t('search.kinds')}>
          {kinds.map((entry) => (
            <Button
              key={entry.id}
              size="slim"
              pressed={kind === entry.id}
              onClick={() => setKind((now) => (now === entry.id ? null : entry.id))}
            >
              {entry.label}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="df-find__body">
        <p className="df-visually-hidden" role="status">
          {words && !waiting ? t(hits === 1 ? 'search.found.one' : 'search.found', { count: hits }) : ''}
        </p>
        {!words && recent.length > 0 ? (
          <section>
            <div className="df-find__heading">
              <h2>{t('search.recent')}</h2>
              <Button
                variant="tertiary"
                size="slim"
                onClick={() => {
                  setRecent([]);
                  keepRecent(storageKey, []);
                  dialog.current?.querySelector('input')?.focus();
                }}
              >
                {t('search.recent.clear')}
              </Button>
            </div>
            {recent.map((entry) => (
              <button
                key={entry}
                type="button"
                className="df-find__hit"
                onClick={() => {
                  setTerm(entry);
                  dialog.current?.querySelector('input')?.focus();
                }}
              >
                <Icon name="clock" size={16} />
                <span>{entry}</span>
              </button>
            ))}
          </section>
        ) : null}
        {!words && recent.length === 0 ? (
          <p className="df-find__none">{t('search.empty', { store: storeName })}</p>
        ) : null}

        {groups.map((group) => (
          <section key={group.id}>
            {group.label ? <div className="df-find__heading"><h2>{group.label}</h2></div> : null}
            {group.failed ? <p className="df-find__none">{t('search.failed')}</p> : null}
            {group.hits.map((hit) => (
              <a key={hit.id} className="df-find__hit" {...appLink(hit.path, () => go(() => onNavigate(hit.path)))}>
                <Icon name={group.icon ?? 'search'} size={16} outline />
                <span>{hit.title}</span>
              </a>
            ))}
          </section>
        ))}
        {words && waiting && groups.length === 0 ? <p className="df-find__none">{t('chrome.loading')}</p> : null}
        {words && !waiting && onLookUp && groups.length === 0 ? (
          <p className="df-find__none">{t('search.none.title', { term: words })}</p>
        ) : null}
        {words ? (
          <button type="button" className="df-find__hit df-find__all" onClick={() => go(() => onSearch(words))}>
            <Icon name="search" size={16} outline />
            <span>{t('search.all', { term: words })}</span>
          </button>
        ) : null}
      </div>
    </dialog>
  );
}

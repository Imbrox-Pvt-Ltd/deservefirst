'use client';

/**
 * UI · kit/FilterField.tsx
 * One field to search a list and to narrow it.
 *
 * What is typed is searched for. A press on the field lists the filters, and
 * typing lists the values that match; one that is chosen becomes a chip in the
 * field. A chip pressed offers its other values, and its cross takes it off.
 *
 * It is a `combobox`: the focus stays in the box and the arrow keys walk the
 * list, so somebody can type, choose and type on.
 * Layer: ui.
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '../components/icons';
import { useTranslate } from '../i18n/provider';
import { Menu } from './Menu';

export interface AppliedFilter {
  readonly key: string;
  readonly label: string;
  /** Which of the `filterChoices` it came from, so it can be changed in place. */
  readonly choiceKey?: string;
  readonly value?: string;
  readonly onRemove: () => void;
}

export interface IndexFilterChoice {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { label: string; value: string }[];
  onSelect(value: string): void;
}

/** A way to narrow that needs more than one choice, such as a window. */
export interface FilterAction {
  readonly label: string;
  readonly onAction: () => void;
}

export interface FilterFieldProps {
  /** What stands in the empty box, and what it is called. */
  readonly label: string;
  readonly value: string;
  /** Without it the box only looks for filters. */
  readonly onChange?: (value: string) => void;
  readonly applied: readonly AppliedFilter[];
  readonly choices: readonly IndexFilterChoice[];
  readonly actions: readonly FilterAction[];
  /** Under the list of filters. */
  readonly note?: ReactNode;
}

/** Long enough that a word is one request, short enough to feel like typing. */
const TYPING_MS = 250;
/** Values offered for what is typed, before the list hides more than it helps. */
const MATCHES = 8;

const plain = (text: string) => text.trim().replace(/\s+/g, ' ');

/**
 * What is in the box belongs to the person typing. The address follows, and a
 * slow answer to an earlier letter must not put that letter back.
 */
function useTyped(value: string, onChange?: (value: string) => void) {
  const [typed, setTyped] = useState(value);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(value);
  const said = useRef(value);
  const send = useRef(onChange);
  send.current = onChange;

  const stop = () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    // An address holds no space at the end, and the next word needs one.
    if (pending.current || plain(value) === plain(said.current)) return;
    said.current = value;
    setTyped(value);
  }, [value]);

  const flush = () => {
    if (!pending.current) return;
    stop();
    said.current = latest.current;
    send.current?.(said.current);
  };
  return {
    typed,
    flush,
    type: (next: string) => {
      setTyped(next);
      stop();
      latest.current = next;
      pending.current = setTimeout(flush, TYPING_MS);
    },
    /** At once, and only when it was asked for before. */
    clear: () => {
      stop();
      setTyped('');
      if (plain(said.current) === '') return;
      said.current = '';
      send.current?.('');
    },
  };
}

interface Offer {
  readonly label: string;
  /** Leads to more to choose from. */
  readonly leads?: boolean;
  run(): void;
}

export function FilterField({ label, value, onChange, applied, choices, actions, note }: FilterFieldProps) {
  const t = useTranslate();
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const words = useTyped(value, onChange);
  /** `matches` while somebody types, so the filters do not lie over what is found. */
  const [open, setOpen] = useState<'all' | 'matches' | null>(null);
  const [at, setAt] = useState(-1);
  /** The filter that was asked for and has no value yet, and what is typed to find one. */
  const [adding, setAdding] = useState<{ readonly key: string; readonly text: string } | null>(null);
  const added = choices.find((choice) => choice.key === adding?.key);

  const show = (next: typeof open) => {
    setOpen(next);
    setAt(-1);
  };
  const ask = (next: typeof adding) => {
    setAdding(next);
    show(next ? 'all' : null);
  };

  const text = added ? (adding?.text ?? '') : words.typed;
  const wanted = plain(text).toLocaleLowerCase();
  const fits = (option: { readonly label: string }) => option.label.toLocaleLowerCase().includes(wanted);
  const unused = choices.filter((choice) => !applied.some((filter) => filter.choiceKey === choice.key));

  const matches: Offer[] = wanted === '' ? [] : choices.flatMap((choice) =>
    choice.options
      .filter(fits)
      .filter((option) => !applied.some((filter) => filter.choiceKey === choice.key && filter.value === option.value))
      .map((option) => ({
        label: t('kit.about', { name: choice.label, value: option.label }),
        run: () => {
          // The words were the search for it.
          words.clear();
          show(null);
          choice.onSelect(option.value);
        },
      })),
  ).slice(0, MATCHES);

  const values = (choice: IndexFilterChoice): Offer[] =>
    choice.options.filter(fits).map((option) => ({
      label: option.label,
      run: () => {
        ask(null);
        choice.onSelect(option.value);
      },
    }));

  const ways: Offer[] = [
    ...unused.map((choice) => ({
      label: choice.label,
      leads: true,
      run: () => {
        words.flush();
        ask({ key: choice.key, text: '' });
      },
    })),
    ...actions.map((action) => ({
      label: action.label,
      run: () => {
        words.flush();
        show(null);
        action.onAction();
      },
    })),
  ];

  const offers = added ? values(added) : [...matches, ...(open === 'all' ? ways : [])];
  const shown = open !== null && (offers.length > 0 || Boolean(added) || (open === 'all' && Boolean(note)));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      if (!shown) show('all');
      else if (offers.length > 0) setAt(at < 0 && step < 0 ? offers.length - 1 : (at + step + offers.length) % offers.length);
    } else if (event.key === 'Enter') {
      // Never the form some lists stand in.
      event.preventDefault();
      const offer = shown ? (offers[at] ?? (added && offers.length === 1 ? offers[0] : undefined)) : undefined;
      if (offer) return offer.run();
      if (added) return;
      words.flush();
      show(null);
    } else if (event.key === 'Escape' && (shown || added)) {
      // One thing at a time: a window behind it listens for the same key.
      event.preventDefault();
      event.stopPropagation();
      ask(null);
    } else if (event.key === 'Backspace' && added && text === '') {
      event.preventDefault();
      ask(null);
    }
  };

  const named = added ? t('kit.filters.value', { name: added.label }) : label;
  return (
    <div className="df-filterfield">
      <span className="df-filterfield__mark"><Icon name="search" size={18} outline /></span>
      {applied.map((filter) => {
        const choice = choices.find((entry) => entry.key === filter.choiceKey);
        return (
          <span className="df-chip" key={filter.key}>
            {choice ? (
              <Menu
                label={filter.label}
                variant="tertiary"
                size="slim"
                items={choice.options.map((option) => ({
                  content: option.label,
                  selected: option.value === filter.value,
                  onAction: () => choice.onSelect(option.value),
                }))}
              />
            ) : (
              <span className="df-chip__words">{filter.label}</span>
            )}
            <button
              type="button"
              className="df-tag__remove"
              aria-label={t('kit.tag.remove', { name: filter.label })}
              onClick={() => {
                filter.onRemove();
                // The button goes with its chip, and the focus would go with it.
                box.current?.focus();
              }}
            >
              <Icon name="close" size={12} />
            </button>
          </span>
        );
      })}
      {added ? <span className="df-chip df-chip--asked" aria-hidden="true">{added.label}</span> : null}
      <input
        ref={box}
        type="text"
        role="combobox"
        className="df-filterfield__box"
        aria-label={named}
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? `${id}-list` : undefined}
        aria-activedescendant={shown && at >= 0 && offers[at] ? `${id}-${at}` : undefined}
        // Beside a chip there is no doubt what the field is for, and on a phone no room.
        placeholder={applied.length > 0 && !added ? undefined : named}
        autoComplete="off"
        enterKeyHint="search"
        value={text}
        onClick={() => show('all')}
        onKeyDown={onKeyDown}
        onBlur={() => {
          words.flush();
          ask(null);
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (added) setAdding({ key: added.key, text: next });
          else words.type(next);
          show(added || plain(next) === '' ? 'all' : 'matches');
        }}
      />
      {!added && words.typed !== '' ? (
        <button
          type="button"
          className="df-tag__remove"
          aria-label={t('kit.filters.clearSearch')}
          onClick={() => {
            words.clear();
            box.current?.focus();
          }}
        >
          <Icon name="close" size={12} />
        </button>
      ) : null}
      {shown ? (
        // A press here leaves the focus in the box, or the list would close under it.
        <div className="df-menu__list df-filterfield__list" onMouseDown={(event) => event.preventDefault()}>
          <div role="listbox" id={`${id}-list`} aria-label={added ? named : t('kit.filters.add')}>
            {offers.map((offer, index) => (
              <div
                key={index}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === at}
                className="df-menu__item"
                ref={index === at ? (element) => element?.scrollIntoView({ block: 'nearest' }) : undefined}
                onClick={offer.run}
              >
                <span>{offer.label}</span>
                {offer.leads ? <span className="df-menu__tick"><Icon name="chevron-right" size={14} /></span> : null}
              </div>
            ))}
          </div>
          {offers.length === 0 && added ? <p className="df-filterfield__note">{t('kit.filters.none')}</p> : null}
          {note && !added ? <div className="df-filterfield__note">{note}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

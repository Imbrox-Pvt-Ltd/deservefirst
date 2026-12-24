/**
 * UI · kit/Tag.tsx
 * A removable label — a filter that is applied, a keyword on a product.
 *
 * Distinct from Badge, which reports a state nobody can remove. If it has an
 * X on it, it is a Tag; if it says "Paid", it is a Badge. Merging them produces
 * a component with a `removable` flag that is wrong half the time.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { Icon } from '../components/icons';

import { useTranslate } from '../i18n/provider';

export interface TagProps {
  readonly onRemove?: () => void;
  readonly children: ReactNode;
}

export function Tag({ onRemove, children }: TagProps) {
  const t = useTranslate();

  return (
    <span className="df-tag">
      {children}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          /* Names the thing being removed, not just "remove" — a screen reader
             running through a row of filters otherwise hears "remove, remove,
             remove" with no way to tell them apart. */
          /**
           * Built from a key with the name as a VALUE (**B72-004**). It was a
           * template literal, which put an English verb and an English fallback
           * noun into a string no catalogue could reach — and word order is
           * exactly what a template literal cannot give another language.
           */
          aria-label={t('kit.tag.remove', {
            name: typeof children === 'string' ? children : t('kit.tag.item'),
          })}
          className="df-tag__remove"
        >
          <Icon name="close" size={12} />
        </button>
      ) : null}
    </span>
  );
}

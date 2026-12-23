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

import { color } from '../system/colors';
import { RADIUS, SPACE, TYPE } from '../system/scales';

import { useTranslate } from '../i18n/provider';

export interface TagProps {
  readonly onRemove?: () => void;
  readonly children: ReactNode;
}

export function Tag({ onRemove, children }: TagProps) {
  const t = useTranslate();

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: SPACE['100'],
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        background: color('surfaceSelected'),
        color: color('text'),
        borderRadius: RADIUS['200'],
        padding: `${SPACE['50']} ${SPACE['200']}`,
        fontSize: TYPE.bodySm.fontSize,
        lineHeight: TYPE.bodySm.lineHeight,
      }}
    >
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
          style={{
            border: 0,
            background: 'none',
            color: 'inherit',
            cursor: 'pointer',
            padding: 0,
            lineHeight: 1,
            fontSize: 14,
          }}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}

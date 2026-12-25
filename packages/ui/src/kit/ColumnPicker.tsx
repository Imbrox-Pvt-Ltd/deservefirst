'use client';

/**
 * UI · kit/ColumnPicker.tsx
 * Which columns a list shows.
 *
 * The tick follows the press. The rows follow the address, which takes a moment
 * longer, and a second press must not undo the first.
 * Layer: ui.
 */

import { useEffect, useState } from 'react';

import { useTranslate } from '../i18n/provider';
import { columnIsVisible, toggleColumn } from '../templates/column-visibility';
import { Menu } from './Menu';

export interface ColumnPickerProps {
  readonly columns: readonly {
    readonly id: string;
    readonly title: string;
    /** Names the row, so it cannot be taken away. */
    readonly fixed?: boolean;
  }[];
  /** As in the address. Empty is every column. */
  readonly selected: readonly string[];
  onChange(next: readonly string[]): void;
}

export function ColumnPicker({ columns, selected, onChange }: ColumnPickerProps) {
  const t = useTranslate();
  const [asked, setAsked] = useState(selected);
  // By what it says: the address gives a new array each time it is read.
  const now = selected.join();
  useEffect(() => setAsked(now === '' ? [] : now.split(',')), [now]);

  return (
    <Menu
      label={t('kit.columns')}
      icon="columns"
      iconOnly
      variant="tertiary"
      align="end"
      items={columns.map((column) => ({
        content: column.title,
        checked: columnIsVisible(column.id, asked),
        disabled: column.fixed,
        onAction: () => {
          const next = toggleColumn(column.id, asked, columns.map(({ id }) => id));
          setAsked(next);
          onChange(next);
        },
      }))}
    />
  );
}

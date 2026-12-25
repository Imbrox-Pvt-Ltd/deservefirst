'use client';

/**
 * Web · components/SearchedList.tsx
 * One panel of the Dev Dashboard: a search field over a table of what the
 * organization has.
 *
 * It looks through the rows that are already here. An organization has a
 * handful of stores and apps, and the API sends them all at once.
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';

import { Card, EmptyState, TextField, useTranslate } from '@deservefirst/ui';

export function SearchedList<T>({ items, words, label, empty, children }: {
  readonly items: readonly T[];
  /** What a row is found by. */
  readonly words: (item: T) => readonly (string | null)[];
  readonly label: string;
  readonly empty: { readonly title: string; readonly body: string };
  readonly children: (found: readonly T[]) => ReactNode;
}) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const asked = text.trim().toLocaleLowerCase();
  const found = asked === ''
    ? items
    : items.filter((item) => words(item).some((word) => word?.toLocaleLowerCase().includes(asked)));

  return (
    <Card padding="0">
      {items.length === 0 ? (
        <EmptyState heading={empty.title} description={empty.body} />
      ) : (
        <>
          <div className="dfd-search">
            <TextField label={label} labelHidden type="search" placeholder={label} value={text} onChange={setText} autoComplete="off" />
          </div>
          {found.length === 0 ? (
            <EmptyState heading={t('developer.search.none')} description={t('developer.search.none.body')} />
          ) : children(found)}
        </>
      )}
    </Card>
  );
}

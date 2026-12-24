'use client';

/**
 * Web · components/theme-editor/use-chosen.ts
 * What the names a setting holds stand for now.
 *
 * One rule for every picker: a name nobody holds any more is kept and said to
 * be missing. Taking it out of the theme would be deciding for the merchant,
 * and saying nothing would leave an empty place with no reason for it.
 * Layer: web.
 */

import { useEffect, useState } from 'react';

import { resolveThemeResources, type PickFrom, type ResourceMatch } from '../../app/actions/theme-resources';

export interface Chosen {
  readonly name: string;
  /** Null when this store has no such record. */
  readonly match: ResourceMatch | null;
}

/** Null while it is being asked, or when it could not be. */
export function useChosen(type: string, names: readonly string[], from?: PickFrom): readonly Chosen[] | null {
  const [chosen, setChosen] = useState<{ readonly key: string; readonly all: readonly Chosen[] | null } | null>(null);
  // Contents, not the array: a new array of the same names asks nothing new.
  const key = JSON.stringify([type, names, from ?? {}]);

  useEffect(() => {
    const [kind, wanted, where] = JSON.parse(key) as [string, readonly string[], PickFrom];
    if (wanted.length === 0) {
      setChosen({ key, all: [] });
      return undefined;
    }
    let current = true;
    void resolveThemeResources(kind, wanted, where).then((result) => {
      if (!current) return;
      const found = new Map(result.matches.map((match) => [match.handle, match]));
      setChosen({ key, all: result.ok ? wanted.map((name) => ({ name, match: found.get(name) ?? null })) : null });
    });
    return () => {
      current = false;
    };
  }, [key]);

  return chosen?.key === key ? chosen.all : null;
}

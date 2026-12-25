'use client';

/**
 * Web · components/staff/PermissionTree.tsx
 * What a role can do, by area: every area has a box for all of it and a count.
 *
 * A box is closed when the reader does not hold that right everywhere the role
 * can be given. The API would refuse it, so the row says so beforehand.
 * Layer: web.
 */

import { useMemo, useState } from 'react';

import { Checkbox, Text, TextField, useTranslate } from '@deservefirst/ui';

import { permissionLabel } from '../../lib/declared-words';
import { permissionGroups, withItsView } from '../../lib/permission-groups';
import type { RolesOverview } from '../../lib/roles';

export function PermissionTree({ overview, saved, value, always, disabled, onChange }: {
  readonly overview: RolesOverview;
  /** What the role has already may always be taken out, and put back. */
  readonly saved: readonly string[];
  readonly value: readonly string[];
  /** One that comes with every choice: ticked, and not to be taken out. */
  readonly always?: string;
  readonly disabled: boolean;
  onChange(permissions: readonly string[]): void;
}) {
  const t = useTranslate();
  const [find, setFind] = useState('');
  const groups = useMemo(() => permissionGroups(overview.grantable), [overview]);
  const term = find.trim().toLocaleLowerCase();
  const chosen = new Set(value);
  const offered = overview.grantable.map(({ key }) => key);
  const mayGive = (key: string) => overview.holding.includes(key) || saved.includes(key);
  const open = (key: string) => !disabled && key !== always && mayGive(key);

  const put = (keys: readonly string[], on: boolean) =>
    onChange(
      on
        ? [...new Set([...value, ...keys.flatMap((key) => withItsView(key, offered)).filter(open)])]
        : value.filter((key) => !keys.includes(key)),
    );

  const shown = groups
    .map((group) => {
      const title = t(`roles.group.${group.id}`);
      const found = title.toLocaleLowerCase().includes(term)
        ? group.permissions
        : group.permissions.filter((entry) => permissionLabel(t, entry).toLocaleLowerCase().includes(term));
      return { ...group, title, found };
    })
    .filter(({ found }) => found.length > 0);

  return (
    <>
      <TextField
        label={t('roles.permissions.search')}
        labelHidden
        type="search"
        placeholder={t('roles.permissions.search')}
        autoComplete="off"
        value={find}
        onChange={setFind}
      />
      {shown.length === 0 ? <Text as="p" tone="subdued">{t('roles.permissions.none')}</Text> : null}
      <div className="df-permissions">
        {shown.map(({ id, title, permissions, found }) => {
          const keys = permissions.map(({ key }) => key);
          const on = keys.filter((key) => chosen.has(key)).length;
          const free = keys.filter(open);
          const all = free.length > 0 && free.every((key) => chosen.has(key));
          return (
            // Keyed by the search too: what it finds is shown open, and what somebody opened stays so.
            <div key={term === '' ? id : `${id}?`} className="df-permissions__group">
              {/* Beside the summary, not in it: a screen reader takes a summary as one button. */}
              <Checkbox
                label={t('roles.group.all', { group: title })}
                labelHidden
                checked={on === keys.length || all}
                indeterminate={on > 0 && on < keys.length}
                disabled={free.length === 0}
                onChange={() => put(free, !all)}
              />
              <details open={term !== '' || keys.some((key) => key === always || saved.includes(key))}>
                <summary>
                  <span className="df-permissions__title">{title}</span>
                  <span className="df-permissions__count">
                    <span aria-hidden="true">{on}/{keys.length}</span>
                    <span className="df-visually-hidden">{t('roles.group.count', { on, all: keys.length })}</span>
                  </span>
                </summary>
                <div className="df-permissions__rows">
                  {found.map((entry) => (
                    <Checkbox
                      key={entry.key}
                      label={permissionLabel(t, entry)}
                      helpText={entry.key === always ? t('roles.included') : disabled || mayGive(entry.key) ? undefined : t('roles.notYours')}
                      checked={chosen.has(entry.key)}
                      disabled={!open(entry.key)}
                      onChange={(ticked) => put([entry.key], ticked)}
                    />
                  ))}
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </>
  );
}

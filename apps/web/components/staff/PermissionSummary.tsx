'use client';

/**
 * Web · components/staff/PermissionSummary.tsx
 * Everything somebody can do, whichever of their roles it comes from.
 *
 * To read, not to change: the roles above it are where that is done.
 * Layer: web.
 */

import { useMemo, useState } from 'react';

import { Icon, SettingsCard, Text, TextField, useTranslate } from '@deservefirst/ui';

import { permissionLabel } from '../../lib/declared-words';
import { permissionGroups } from '../../lib/permission-groups';
import type { RolesOverview } from '../../lib/roles';

export function PermissionSummary({ offered, held, own }: {
  readonly own: boolean;
  /** Every permission a role here can carry, with its words. */
  readonly offered: RolesOverview['grantable'];
  readonly held: readonly string[];
}) {
  const t = useTranslate();
  const [find, setFind] = useState('');
  const groups = useMemo(() => permissionGroups(offered), [offered]);
  const term = find.trim().toLocaleLowerCase();
  const has = new Set(held);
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
    <SettingsCard title={t('staff.person.summary')} description={t(own ? 'staff.person.summary.own' : 'staff.person.summary.help')}>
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
      <div className="df-permissions df-permissions--read">
        {shown.map(({ id, title, permissions, found }) => {
          const on = permissions.filter(({ key }) => has.has(key)).length;
          return (
            <div key={term === '' ? id : `${id}?`} className="df-permissions__group">
              <details open={term !== ''}>
                <summary>
                  <span className="df-permissions__title">{title}</span>
                  <span className="df-permissions__count">
                    <span aria-hidden="true">{on}/{permissions.length}</span>
                    <span className="df-visually-hidden">{t('staff.person.count', { on, all: permissions.length })}</span>
                  </span>
                </summary>
                <ul className="df-permissions__rows">
                  {found.map((entry) => (
                    <li key={entry.key} className={has.has(entry.key) ? undefined : 'df-permissions__no'}>
                      <Icon name={has.has(entry.key) ? 'check' : 'close'} size={16} />
                      <span>{permissionLabel(t, entry)}</span>
                      <span className="df-visually-hidden">{t(has.has(entry.key) ? 'staff.person.may' : 'staff.person.mayNot')}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}

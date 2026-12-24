'use client';

/**
 * Web · components/staff/RolesList.tsx
 * The roles people here can be given, each a link to what it can do.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { Badge, Button, SettingsCard, SettingsRow, SettingsRows, useTranslate } from '@deservefirst/ui';

import { roleHelp } from '../../lib/declared-words';
import type { RolesOverview } from '../../lib/roles';
import { roleLabel } from '../../lib/staff-access';
import { useGuardedPush } from '../platform/UnsavedGuard';

export function RolesList({ handle, overview, canManage }: {
  readonly handle: string;
  readonly overview: RolesOverview;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const go = useGuardedPush();
  return (
    <SettingsCard
      title={t('organization.roles.title')}
      description={t('roles.list.help')}
      actions={
        canManage ? (
          <Button url={settingsPaths.role(handle, 'new')} onClick={() => go(settingsPaths.role(handle, 'new'))}>
            {t('roles.add')}
          </Button>
        ) : undefined
      }
    >
      <SettingsRows>
        {overview.roles.map((role) => (
          <SettingsRow
            key={role.id}
            href={settingsPaths.role(handle, role.id)}
            onGo={go}
            name={roleLabel(t, { ...role, preset: role.preset ?? null })}
            line={role.preset ? t(`staff.role.${role.preset}.help`) : roleHelp(t, role)}
            end={
              <>
                {role.system ? <Badge>{t('organization.roles.builtIn')}</Badge> : null}
                <span>{t(role.memberCount === 1 ? 'roles.people.one' : 'roles.people.many', { count: role.memberCount })}</span>
              </>
            }
          />
        ))}
      </SettingsRows>
    </SettingsCard>
  );
}

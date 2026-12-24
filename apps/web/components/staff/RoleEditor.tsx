'use client';

/**
 * Web · components/staff/RoleEditor.tsx
 * One role: its name, what it is for, and everything it can do.
 *
 * Built-in roles open too, to be read and copied: people are given them, and
 * "what does this let them do" is asked before anything is changed.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { settingsPaths } from '@deservefirst/contracts';
import {
  Banner, BlockStack, Button, ContextualSaveBar, Modal, SettingsCard, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { addRole, removeRole, saveRole, type RoleResult } from '../../app/actions/roles';
import { namedValues } from '../../lib/declared-words';
import { roleForm, sameRole, usersPath, type RolesOverview, type RoleView } from '../../lib/roles';
import { roleLabel } from '../../lib/staff-access';
import { useGuardedPush, useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';
import { PermissionTree } from './PermissionTree';

export function RoleEditor({ handle, overview, view, canManage }: {
  readonly handle: string;
  readonly overview: RolesOverview;
  readonly view: RoleView;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const go = useGuardedPush();
  const { role, copyOf } = view;
  const people = usersPath(handle);
  const title = (of: NonNullable<RoleView['role']>) => roleLabel(t, { ...of, preset: of.preset ?? null });

  const [saved, setSaved] = useState(() => roleForm({ role, copyOf: null }, overview, ''));
  const [form, setForm] = useState(() =>
    roleForm(view, overview, copyOf ? t('roles.copyName', { name: title(copyOf) }) : ''),
  );
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<RoleResult | null>(null);
  const [done, setDone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const locked = !canManage || Boolean(role?.system);
  const dirty = !leaving && !locked && !sameRole(form, saved);
  useUnsavedChanges(dirty);
  const hidden = saved.permissions.filter((key) => !overview.grantable.some((entry) => entry.key === key)).length;
  const put = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

  const save = () => {
    if (!dirty || pending) return;
    run(async () => {
      setRefused(null);
      setDone(false);
      const result = role ? await saveRole(role.id, form) : await addRole(form);
      if (!result.ok) return setRefused(result);
      setSaved(form);
      if (role) {
        setDone(true);
        return router.refresh();
      }
      setLeaving(true);
      router.replace(result.id ? settingsPaths.role(handle, result.id) : people);
    });
  };

  const remove = () =>
    run(async () => {
      if (!role) return;
      setRefused(null);
      const result = await removeRole(role.id).finally(() => setAsking(false));
      if (!result.ok) return setRefused(result);
      setLeaving(true);
      router.replace(people);
    });

  return (
    <BlockStack gap="600">
      {dirty ? (
        <div style={{ position: 'sticky', insetBlockStart: 0, zIndex: 30 }}>
          <ContextualSaveBar
            saveAction={{ onAction: save, formId: 'role', loading: pending, disabled: pending }}
            discardAction={{ onAction: () => (role ? setForm(saved) : go(people)) }}
          />
        </div>
      ) : null}
      {refused?.error ? (
        <div role="alert">
          <Banner tone="critical" title={t('state.saveFailed')}>{t(refused.error, namedValues(t, refused.params))}</Banner>
        </div>
      ) : null}
      {done && !dirty ? <Banner tone="success" onDismiss={() => setDone(false)}>{t('state.saved')}</Banner> : null}
      {role?.system ? <Banner tone="info">{t('roles.builtIn.help')}</Banner> : null}

      <form id="role" noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
      <SettingsCard title={t('roles.details')}>
        <TextField
          label={t('organization.roles.name')}
          value={role?.system ? title(role) : form.name}
          maxLength={255}
          autoComplete="off"
          disabled={locked || pending}
          onChange={(name) => put({ name })}
        />
        {role?.system ? null : (
          <TextField
            label={t('roles.description')}
            helpText={t('roles.description.help')}
            value={form.description}
            multiline={3}
            autoComplete="off"
            disabled={locked || pending}
            onChange={(description) => put({ description })}
          />
        )}
      </SettingsCard>
      </form>

      <SettingsCard title={t('roles.permissions')} description={t('organization.roles.choose')}>
        <PermissionTree
          overview={overview}
          saved={saved.permissions}
          value={form.permissions}
          disabled={locked || pending}
          onChange={(permissions) => put({ permissions })}
        />
        {hidden > 0 ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {t(hidden === 1 ? 'organization.roles.hidden.one' : 'organization.roles.hidden.many', { count: hidden })}
          </Text>
        ) : null}
      </SettingsCard>

      {role && !locked ? (
        <div>
          <Button variant="critical" disabled={pending} onClick={() => setAsking(true)}>{t('roles.delete')}</Button>
        </div>
      ) : null}
      <Modal
        open={asking}
        destructive
        title={t('roles.delete.title', { name: role?.name ?? '' })}
        onClose={() => setAsking(false)}
        primaryAction={{ content: t('roles.delete'), loading: pending, disabled: pending, onAction: remove }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(false) }}
      >
        {t('roles.delete.body')}
      </Modal>
    </BlockStack>
  );
}

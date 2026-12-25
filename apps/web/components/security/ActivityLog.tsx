'use client';

/**
 * Web · components/security/ActivityLog.tsx
 * Who came in, who was not let in, and who changed what about access.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Banner, Button, SettingsCard, SettingsRow, SettingsRows, Text, enumLabel, useTranslate,
} from '@deservefirst/ui';

import { olderActivity } from '../../app/actions/organization-security';
import type { ActivityDto } from '../../lib/organization-security';
import { useFormWork } from '../platform/use-form-work';
import { useStoreTime } from '../StoreTime';

export function ActivityLog({ first, organizationId }: { readonly first: ActivityDto; readonly organizationId: string }) {
  const t = useTranslate();
  const write = useStoreTime();
  const [older, setOlder] = useState<ActivityDto>({ entries: [], more: first.more });
  const [failed, setFailed] = useState(false);
  const [pending, run] = useFormWork(() => setFailed(true));
  // Read again, the first page may have moved on; nothing is shown twice.
  const entries = [...new Map([...first.entries, ...older.entries].map((entry) => [entry.id, entry])).values()];
  const last = entries.at(-1);

  const more = () =>
    run(async () => {
      if (!last) return;
      const answer = await olderActivity(organizationId, last.at);
      setFailed(answer === null);
      if (answer) setOlder((now) => ({ entries: [...now.entries, ...answer.entries], more: answer.more }));
    });

  return (
    <SettingsCard>
      {entries.length === 0 ? <Text as="p" tone="subdued">{t('orgSecurity.activity.none')}</Text> : (
        <SettingsRows>
          {entries.map((entry) => (
            <SettingsRow
              key={entry.id}
              name={[enumLabel(t, 'orgSecurity.did', entry.action), entry.subject].filter(Boolean).join(': ')}
              line={[
                // Without a person it was the platform's operator.
                entry.actor ? (entry.actor.name ?? entry.actor.email) : t('orgSecurity.activity.operator'),
                entry.address, entry.device,
              ].filter(Boolean).join(' · ')}
              end={<span>{write(entry.at, { withTime: true })}</span>}
            />
          ))}
        </SettingsRows>
      )}
      {failed ? <div role="alert"><Banner tone="critical">{t('state.actionFailed')}</Banner></div> : null}
      {older.more ? (
        <div><Button loading={pending} disabled={pending} onClick={more}>{t('orgSecurity.activity.older')}</Button></div>
      ) : null}
    </SettingsCard>
  );
}

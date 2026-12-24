'use client';

/**
 * Web · components/content/ScheduleDialog.tsx
 * Asks for the moment something becomes visible, on the store's clock.
 *
 * The zone is named beside it: two people in two countries scheduling one shop
 * have to mean the same morning.
 * Layer: web.
 */

import { useState } from 'react';

import { instantFromStoreTime, nextHalfHour } from '@deservefirst/contracts';
import { Modal, TextField, useTranslate } from '@deservefirst/ui';

import type { StoreClock, VisibilityValue } from '../../lib/content-admin';

/** Mounted while it asks, so each time starts from what is set now. */
export function ScheduleDialog({ at, clock, allowPast, onAccept, onClose }: {
  readonly at: string;
  readonly clock: StoreClock;
  readonly allowPast: boolean;
  onAccept(value: VisibilityValue): void;
  onClose(): void;
}) {
  const t = useTranslate();
  const [draft, setDraft] = useState(() => at || nextHalfHour(Date.now(), clock.timeZone));
  const [problem, setProblem] = useState<string | undefined>();

  const accept = () => {
    const instant = instantFromStoreTime(draft, clock.timeZone);
    if (!instant) return setProblem(t('cms.schedule.invalid'));
    const future = new Date(instant).getTime() > Date.now();
    if (!future && !allowPast) return setProblem(t('cms.schedule.past'));
    onAccept({ state: future ? 'hidden' : 'visible', at: draft });
  };

  return (
    <Modal
      open
      title={t('cms.schedule.set')}
      onClose={onClose}
      primaryAction={{ content: t('cms.schedule.accept'), onAction: accept }}
      secondaryAction={{ content: t('cms.cancel'), onAction: onClose }}
    >
      <TextField
        label={t('cms.schedule.field')}
        type="datetime-local"
        autoComplete="off"
        value={draft}
        onChange={(next) => {
          setDraft(next);
          setProblem(undefined);
        }}
        helpText={t('cms.schedule.zone', { zone: clock.timeZone })}
        error={problem}
      />
    </Modal>
  );
}

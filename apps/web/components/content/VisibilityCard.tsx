'use client';

/**
 * Web · components/content/VisibilityCard.tsx
 * Visible or hidden, and when that changes.
 *
 * A date is asked for beside the heading. Once there is one it stands under the
 * answer it belongs to, with the way to change it: a scheduled record is hidden
 * until then. It is on the STORE's clock, and the dialog names the zone.
 * Layer: web.
 */

import { useState } from 'react';

import { formatStoreTime, instantFromStoreTime } from '@deservefirst/contracts';
import { Button, Card, Text, useTranslate } from '@deservefirst/ui';

import type { StoreClock, VisibilityValue } from '../../lib/content-admin';
import { ScheduleDialog } from './ScheduleDialog';

export function VisibilityCard({
  value,
  onChange,
  clock,
  disabled,
  error,
  allowPast,
  words,
}: {
  value: VisibilityValue;
  onChange(next: VisibilityValue): void;
  clock: StoreClock;
  disabled?: boolean;
  error?: string;
  /** A post may be dated in the past. A page has no date of its own to set. */
  allowPast: boolean;
  /** Where this noun's Visible and Hidden live: French agrees with a page, not a post. */
  words: 'articles.visibility' | 'page.visibility';
}) {
  const t = useTranslate();
  const [asking, setAsking] = useState(false);

  const spoken = (at: string) =>
    formatStoreTime(instantFromStoreTime(at, clock.timeZone), { ...clock, withTime: true });

  const scheduled = value.at !== '';

  return (
    <Card
      title={t('page.visibility.title')}
      actions={scheduled ? undefined : (
        <Button
          variant="tertiary"
          icon="calendar-clock"
          disabled={disabled}
          accessibilityLabel={t('cms.schedule.set')}
          onClick={() => setAsking(true)}
        />
      )}
    >
      <fieldset className="df-answers">
        <legend className="df-visually-hidden">{t('page.visibility.title')}</legend>
        {(['visible', 'hidden'] as const).map((state) => (
          <div key={state}>
            <label>
              <input
                type="radio"
                name="cms-visibility"
                value={state}
                checked={value.state === state}
                disabled={disabled}
                onChange={() => onChange({ state, at: '' })}
              />
              <Text as="span">{t(`${words}.${state}`)}</Text>
            </label>
            {scheduled && value.state === state ? (
              <div className="df-answers__when" title={t('cms.schedule.zone', { zone: clock.timeZone })}>
                <Text as="span" tone="subdued">
                  {t(state === 'hidden' ? 'cms.schedule.until' : 'cms.schedule.asOf', {
                    date: spoken(value.at) ?? value.at,
                  })}
                </Text>
                <Button
                  variant="tertiary"
                  icon="edit"
                  disabled={disabled}
                  accessibilityLabel={t('cms.schedule.edit')}
                  onClick={() => setAsking(true)}
                />
                {state === 'hidden' ? (
                  <Button
                    variant="tertiary"
                    icon="close"
                    disabled={disabled}
                    accessibilityLabel={t('cms.schedule.remove')}
                    onClick={() => onChange({ state: 'hidden', at: '' })}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
        {error ? (
          <Text as="p" tone="critical" variant="bodySm">
            {error}
          </Text>
        ) : null}
      </fieldset>

      {asking ? (
        <ScheduleDialog
          at={value.at}
          clock={clock}
          allowPast={allowPast}
          onClose={() => setAsking(false)}
          onAccept={(next) => {
            setAsking(false);
            onChange(next);
          }}
        />
      ) : null}
    </Card>
  );
}

'use client';

/**
 * Web · components/content-types/EntryStatusCard.tsx
 * Active or draft, and when an entry becomes active by itself.
 *
 * Says who will see an active one, because the same word means a public page
 * for one type and nothing at all for a type that is kept private.
 * Layer: web.
 */

import { useState } from 'react';

import { formatStoreTime, instantFromStoreTime, publishesPages, type ContentTypeSettings } from '@deservefirst/contracts';
import { BlockStack, Button, Card, Select, Text, useTranslate } from '@deservefirst/ui';

import type { StoreClock, VisibilityValue } from '../../lib/content-admin';
import { ScheduleDialog } from '../content/ScheduleDialog';

export type EntryStatus = 'published' | 'draft' | 'scheduled';
/** One that becomes active on a later day is not active yet. */
export const entryStatusOf = ({ state, at }: VisibilityValue): EntryStatus =>
  state === 'visible' ? 'published' : at === '' ? 'draft' : 'scheduled';

export function EntryStatusCard({ value, onChange, settings, clock, disabled, error }: {
  readonly value: VisibilityValue;
  onChange(next: VisibilityValue): void;
  readonly settings: ContentTypeSettings;
  readonly clock: StoreClock;
  readonly disabled: boolean;
  readonly error?: string;
}) {
  const t = useTranslate();
  const [asking, setAsking] = useState(false);
  const status = entryStatusOf(value);
  const date = formatStoreTime(instantFromStoreTime(value.at, clock.timeZone), { ...clock, withTime: true }) ?? value.at;
  const reach = t(`metaobject.status.reach.${publishesPages(settings) ? 'pages' : settings.onStorefront ? 'themes' : 'private'}`);

  return (
    <Card
      title={t('metaobject.status.title')}
      actions={value.at === '' ? (
        <Button
          variant="tertiary"
          icon="calendar-clock"
          disabled={disabled}
          accessibilityLabel={t('cms.schedule.set')}
          onClick={() => setAsking(true)}
        />
      ) : undefined}
    >
      <BlockStack gap="200">
        <Select
          label={t('metaobject.status.title')}
          labelHidden
          value={status}
          disabled={disabled}
          error={error}
          helpText={reach}
          onChange={(next) => next !== status && onChange({ state: next === 'published' ? 'visible' : 'hidden', at: '' })}
          options={(['published', 'draft', ...(status === 'scheduled' ? ['scheduled'] : [])] as const)
            .map((one) => ({ value: one, label: t(`metaobject.status.${one}`) }))}
        />
        {value.at === '' ? null : (
          <div className="df-answers__when" style={{ margin: 0, padding: 0 }} title={t('cms.schedule.zone', { zone: clock.timeZone })}>
            <Text as="span" tone="subdued">
              {t(status === 'scheduled' ? 'metaobject.schedule.from' : 'cms.schedule.asOf', { date })}
            </Text>
            <Button
              variant="tertiary"
              icon="edit"
              disabled={disabled}
              accessibilityLabel={t('cms.schedule.edit')}
              onClick={() => setAsking(true)}
            />
            {status === 'scheduled' ? (
              <Button
                variant="tertiary"
                icon="close"
                disabled={disabled}
                accessibilityLabel={t('cms.schedule.remove')}
                onClick={() => onChange({ state: 'hidden', at: '' })}
              />
            ) : null}
          </div>
        )}
      </BlockStack>
      {asking ? (
        <ScheduleDialog
          at={value.at}
          clock={clock}
          allowPast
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

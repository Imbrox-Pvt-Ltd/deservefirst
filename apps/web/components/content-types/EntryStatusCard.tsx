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
import { BlockStack, Button, Card, InlineStack, Select, Text, useTranslate } from '@deservefirst/ui';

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
    <Card>
      <BlockStack gap="300">
        <Select
          label={t('metaobject.status.title')}
          value={status}
          disabled={disabled}
          error={error}
          helpText={reach}
          onChange={(next) => next !== status && onChange({ state: next === 'published' ? 'visible' : 'hidden', at: '' })}
          options={(['published', 'draft', ...(status === 'scheduled' ? ['scheduled'] : [])] as const)
            .map((one) => ({ value: one, label: t(`metaobject.status.${one}`) }))}
        />
        {value.at === '' ? null : (
          <BlockStack gap="100">
            <Text as="p" variant="bodySm">
              {t(status === 'scheduled' ? 'metaobject.schedule.from' : 'cms.schedule.asOf', { date })}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">{t('cms.schedule.zone', { zone: clock.timeZone })}</Text>
          </BlockStack>
        )}
        <InlineStack gap="200">
          <Button size="slim" disabled={disabled} onClick={() => setAsking(true)}>
            {t(value.at === '' ? 'cms.schedule.set' : 'cms.schedule.edit')}
          </Button>
          {status === 'scheduled' ? (
            <Button size="slim" disabled={disabled} onClick={() => onChange({ state: 'hidden', at: '' })}>
              {t('cms.schedule.remove')}
            </Button>
          ) : null}
        </InlineStack>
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

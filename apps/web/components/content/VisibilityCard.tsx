'use client';

/**
 * Web · components/content/VisibilityCard.tsx
 * Visible or hidden, and when that changes.
 *
 * A scheduled record is hidden until its date, so the date sits beside Hidden
 * with a way to edit it and a way to remove it. The date is on the STORE's
 * clock and the zone is named beside it: two people in two countries scheduling
 * one shop have to mean the same morning.
 * Layer: web.
 */

import { useState } from 'react';

import { formatStoreTime, instantFromStoreTime, nextHalfHour } from '@deservefirst/contracts';
import { BlockStack, Button, Card, InlineStack, Modal, Text, TextField, useTranslate } from '@deservefirst/ui';

import type { StoreClock, VisibilityValue } from '../../lib/content-admin';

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
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | undefined>();

  const spoken = (at: string) =>
    formatStoreTime(instantFromStoreTime(at, clock.timeZone), { ...clock, withTime: true });

  const open = () => {
    setProblem(undefined);
    setDraft(value.at !== '' ? value.at : nextHalfHour(Date.now(), clock.timeZone));
  };

  const accept = () => {
    const instant = instantFromStoreTime(draft ?? '', clock.timeZone);
    if (!instant) return setProblem(t('cms.schedule.invalid'));
    const future = new Date(instant).getTime() > Date.now();
    if (!future && !allowPast) return setProblem(t('cms.schedule.past'));
    onChange({ state: future ? 'hidden' : 'visible', at: draft! });
    setDraft(null);
  };

  const scheduled = value.at !== '';

  return (
    <Card>
      <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <legend style={{ padding: 0, marginBottom: 12 }}>
          <Text as="span" variant="headingSm">
            {t('page.visibility.title')}
          </Text>
        </legend>
        <BlockStack gap="200">
          {(['visible', 'hidden'] as const).map((state) => (
            <InlineStack key={state} gap="200" blockAlign="center">
              <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', minHeight: 28 }}>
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
                <Text as="span" tone="subdued" variant="bodySm">
                  {t(state === 'hidden' ? 'cms.schedule.until' : 'cms.schedule.asOf', {
                    date: spoken(value.at) ?? value.at,
                  })}
                </Text>
              ) : null}
            </InlineStack>
          ))}

          <InlineStack gap="200">
            <Button size="slim" disabled={disabled} onClick={open}>
              {t(scheduled ? 'cms.schedule.edit' : 'cms.schedule.set')}
            </Button>
            {scheduled && value.state === 'hidden' ? (
              <Button
                size="slim"
                disabled={disabled}
                onClick={() => onChange({ state: 'hidden', at: '' })}
              >
                {t('cms.schedule.remove')}
              </Button>
            ) : null}
          </InlineStack>

          {scheduled ? (
            <Text as="p" tone="subdued" variant="bodySm">
              {t('cms.schedule.zone', { zone: clock.timeZone })}
            </Text>
          ) : null}
          {error ? (
            <Text as="p" tone="critical" variant="bodySm">
              {error}
            </Text>
          ) : null}
        </BlockStack>
      </fieldset>

      <Modal
        open={draft !== null}
        title={t('cms.schedule.set')}
        onClose={() => setDraft(null)}
        primaryAction={{ content: t('cms.schedule.accept'), onAction: accept }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setDraft(null) }}
      >
        <TextField
          label={t('cms.schedule.field')}
          type="datetime-local"
          autoComplete="off"
          value={draft ?? ''}
          onChange={(next) => {
            setDraft(next);
            setProblem(undefined);
          }}
          helpText={t('cms.schedule.zone', { zone: clock.timeZone })}
          error={problem}
        />
      </Modal>
    </Card>
  );
}

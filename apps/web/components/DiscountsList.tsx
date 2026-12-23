'use client';

/**
 * Web · components/DiscountsList.tsx
 * A store's discount codes: what they take off, and whether they are live.
 *
 * `B24-004` recorded Discounts as a missing product — no table, no module, no
 * screen. This screen is deliberately not a chart: the only number on it is
 * `usageCount`, and that counts placed orders. A redemption graph would be the
 * fabrication R5 refuses, and there is nothing to graph until orders start
 * carrying codes.
 *
 * Every string is a translation key. Four screens were migrated before this
 * one, so a new screen starting on keys costs nothing and starting on literals
 * would be adding to a debt somebody else has to pay.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { createDiscount, setDiscountStatus } from '../app/actions/discounts';
import { useCalendarDate } from './StoreTime';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface DiscountDto {
  readonly id: string;
  readonly code: string;
  readonly kind: 'percentage' | 'fixed';
  readonly value: number;
  readonly currency: string | null;
  readonly status: 'draft' | 'active' | 'archived';
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly minimumSubtotalMinor: number | null;
  readonly usageLimit: number | null;
  readonly usageCount: number;
}

const STATUS_TONE: Record<string, 'success' | 'attention' | undefined> = {
  active: 'success',
  draft: 'attention',
  archived: undefined,
};

export function DiscountsList({
  handle,
  discounts,
  storeCurrency,
  canManage,
}: {
  readonly handle: string;
  readonly discounts: readonly DiscountDto[];
  /** What this shop trades in — a fixed amount is created in it, not guessed. */
  readonly storeCurrency: string;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const day = useCalendarDate();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [kind, setKind] = useState('percentage');
  const [value, setValue] = useState('');
  const [minimum, setMinimum] = useState('');
  const [limit, setLimit] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  useUnsavedChanges(code !== '' || value !== '' || minimum !== '' || limit !== '' || endsAt !== '');

  /**
   * A refusal in the merchant's own language (§4.9.4 / §9.24, **B66-005**).
   *
   * This screen printed `result.error` — the API's English `detail` — so a
   * French merchant who typed a code with a space in it, or reused one, read
   * English on a French screen. `reason` is a catalogue key and its params are
   * data, so `t()` renders the whole sentence.
   *
   * Nothing is translated before interpolation here, unlike the request screen
   * (**B65-004**): none of these refusals carries a closed-vocabulary word. The
   * four values are a width, a percentage ceiling, a date, and the merchant's
   * own code — the last of which must NOT be translated, for the same reason a
   * theme's field names are not (**B67-003**).
   */
  const explain = (result: {
    reason?: string;
    params?: Readonly<Record<string, string | number>>;
    error?: string;
  }) => (result.reason ? t(result.reason, result.params ?? {}) : result.error ?? t('discounts.failed'));

  const act = (
    run: () => Promise<{
      ok: boolean;
      error?: string;
      reason?: string;
      params?: Readonly<Record<string, string | number>>;
    }>,
    after?: () => void,
  ) =>
    startTransition(async () => {
      setError(null);
      const result = await run();
      if (!result.ok) {
        setError(explain(result));
        return;
      }
      after?.();
      router.refresh();
    });

  /**
   * What a code takes off, in words.
   *
   * A percentage and a fixed amount are different sentences, not one field with
   * a symbol stuck on it — "10%" and "$5.00 off" read differently and a merchant
   * scans this column to tell them apart.
   */
  const describes = (discount: DiscountDto) =>
    discount.kind === 'percentage'
      ? t('discounts.describes.percentage', { value: discount.value })
      : t('discounts.describes.fixed', {
          amount: (discount.value / 100).toFixed(2),
          currency: discount.currency ?? storeCurrency,
        });

  return (
    <Page title={t('discounts.title')} subtitle={t('discounts.subtitle')}>
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('discounts.failed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('discounts.list.title')}</Text>

              {discounts.length === 0 ? (
                <Text as="p" tone="subdued">{t('discounts.list.empty')}</Text>
              ) : (
                <BlockStack gap="300">
                  {discounts.map((discount) => (
                    <BlockStack gap="100" key={discount.id}>
                      <InlineStack gap="200" blockAlign="center">
                        <Text as="span" fontWeight="medium">{discount.code}</Text>
                        <Badge tone={STATUS_TONE[discount.status]}>
                          {t(`discounts.status.${discount.status}`)}
                        </Badge>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {describes(discount)}
                          {discount.endsAt
                            ? ` · ${t('discounts.until', {
                                date: day(discount.endsAt),
                              })}`
                            : ''}
                        </Text>
                      </InlineStack>

                      <Text as="span" tone="subdued" variant="bodySm">
                        {/*
                          * The only number on this screen, and it counts placed
                          * orders. Nothing here estimates revenue influenced or
                          * draws a redemption curve — there is nothing to draw
                          * from until orders start carrying codes.
                          */}
                        {discount.usageLimit === null
                          ? t('discounts.used', { count: discount.usageCount })
                          : t('discounts.used.limited', {
                              count: discount.usageCount,
                              limit: discount.usageLimit,
                            })}
                      </Text>

                      {canManage ? (
                        <InlineStack gap="200">
                          {discount.status === 'active' ? (
                            <Button
                              size="slim"
                              loading={pending}
                              onClick={() => act(() => setDiscountStatus(handle, discount.id, 'draft'))}
                            >
                              {t('discounts.pause')}
                            </Button>
                          ) : (
                            <Button
                              size="slim"
                              loading={pending}
                              onClick={() => act(() => setDiscountStatus(handle, discount.id, 'active'))}
                            >
                              {t('discounts.activate')}
                            </Button>
                          )}
                          {discount.status === 'archived' ? null : (
                            <Button
                              size="slim"
                              loading={pending}
                              onClick={() => act(() => setDiscountStatus(handle, discount.id, 'archived'))}
                            >
                              {t('discounts.archive')}
                            </Button>
                          )}
                        </InlineStack>
                      ) : null}
                    </BlockStack>
                  ))}
                </BlockStack>
              )}
            </BlockStack>
          </Box>
        </Card>

        {canManage ? (
          <Card>
            <Box padding="400">
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('discounts.create.title')}</Text>

                <TextField
                  label={t('discounts.field.code')}
                  value={code}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setCode}
                  helpText={t('discounts.field.code.help')}
                />
                <Select
                  label={t('discounts.field.kind')}
                  options={[
                    { label: t('discounts.kind.percentage'), value: 'percentage' },
                    { label: t('discounts.kind.fixed', { currency: storeCurrency }), value: 'fixed' },
                  ]}
                  value={kind}
                  disabled={pending}
                  onChange={setKind}
                />
                <TextField
                  label={
                    kind === 'percentage'
                      ? t('discounts.field.percent')
                      : t('discounts.field.amount', { currency: storeCurrency })
                  }
                  type="number"
                  value={value}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setValue}
                />
                <TextField
                  label={t('discounts.field.minimum', { currency: storeCurrency })}
                  type="number"
                  value={minimum}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setMinimum}
                  helpText={t('discounts.field.optional')}
                />
                <TextField
                  label={t('discounts.field.limit')}
                  type="number"
                  value={limit}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setLimit}
                  helpText={t('discounts.field.optional')}
                />
                <TextField
                  label={t('discounts.field.endsAt')}
                  type="date"
                  value={endsAt}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setEndsAt}
                  helpText={t('discounts.field.optional')}
                />

                <div>
                  <Button
                    loading={pending}
                    disabled={code.trim() === '' || value.trim() === ''}
                    onClick={() =>
                      act(
                        () =>
                          createDiscount(handle, {
                            code,
                            kind,
                            /**
                             * A fixed amount is typed in major units and stored
                             * in minor ones. The conversion happens once, here,
                             * rather than being half-done in two places.
                             */
                            value:
                              kind === 'fixed'
                                ? Math.round(Number(value) * 100)
                                : Math.trunc(Number(value)),
                            currency: kind === 'fixed' ? storeCurrency : null,
                            startsAt: null,
                            endsAt: endsAt === '' ? null : new Date(endsAt).toISOString(),
                            minimumSubtotalMinor:
                              minimum === '' ? null : Math.round(Number(minimum) * 100),
                            usageLimit: limit.trim() === '' ? null : limit.trim(),
                          }),
                        () => {
                          setCode('');
                          setValue('');
                          setMinimum('');
                          setLimit('');
                          setEndsAt('');
                        },
                      )
                    }
                  >
                    {t('discounts.create.action')}
                  </Button>
                </div>

                <Text as="p" tone="subdued" variant="bodySm">
                  {t('discounts.create.note')}
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}
      </BlockStack>
    </Page>
  );
}

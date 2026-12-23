'use client';

/**
 * Web · components/SegmentDetail.tsx
 * A segment: its conditions, and who currently matches them.
 *
 * The member list is shown as a SAMPLE with a live count, not as the segment's
 * contents, because a segment has no contents — it has a question and whatever
 * currently answers it. Presenting a stored-looking list is how people come to
 * believe membership was captured at a moment in time.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { saveSegment } from '../app/actions/segments';
import type { CustomerDto, SegmentConditionDto, SegmentDto } from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/**
 * What a segment can ask about, as KEYS (**B82-038**).
 *
 * Declared here and resolved at the render edge below, for the reason the rail
 * does it that way: a module-level table has no hook in scope, so the words
 * cannot resolve where they are written.
 *
 * Not shared with the collection builder's operators, and that is a decision
 * rather than an oversight. The two screens deliberately word the same token
 * differently — `equals` reads `is equal to` against a product title and plain
 * `is` against a customer's account state — so one shared key would mean
 * CHANGING one screen's English, which is a copy decision and not this pack's.
 * What they do share is the French property: every operator below is
 * invariable, because the field beside it is masculine on one row and feminine
 * on the next (**B77-002**).
 */
const FIELDS = [
  // These two are the customer list's own filter words, resolved here rather
  // than written again — the select said `Account state` while the chip one
  // screen over said `Account status`, about the same stored field.
  { labelKey: 'customers.filters.consent', value: 'emailConsent' },
  { labelKey: 'customers.filters.status', value: 'state' },
  { labelKey: 'segment.field.countryCode', value: 'countryCode' },
  { labelKey: 'segment.field.ordersCount', value: 'ordersCount' },
  { labelKey: 'segment.field.totalSpent', value: 'totalSpent' },
  { labelKey: 'segment.field.tag', value: 'tag' },
];

const OPERATORS = [
  { labelKey: 'segment.operator.equals', value: 'equals' },
  { labelKey: 'segment.operator.notEquals', value: 'notEquals' },
  { labelKey: 'segment.operator.greaterThan', value: 'greaterThan' },
  { labelKey: 'segment.operator.lessThan', value: 'lessThan' },
];

export interface SegmentDetailProps {
  readonly handle: string;
  readonly segment: SegmentDto;
  readonly members: readonly CustomerDto[];
}

export function SegmentDetail({ handle, segment, members }: SegmentDetailProps) {
  const router = useRouter();
  const go = useGuardedPush();
  const t = useTranslate();
  const [name, setName] = useState(segment.name);
  const [match, setMatch] = useState<'all' | 'any'>(segment.match);
  const [conditions, setConditions] = useState<SegmentConditionDto[]>([...segment.conditions]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const dirty =
    name !== segment.name ||
    match !== segment.match ||
    JSON.stringify(conditions) !== JSON.stringify(segment.conditions);
  useUnsavedChanges(dirty);

  const save = () =>
    startTransition(async () => {
      const result = await saveSegment(handle, segment.id, segment.version, {
        name,
        match,
        conditions,
      });
      if (result.ok) {
        setError(null);
        router.refresh();
      } else {
        setError(result.error ?? t('state.saveFailed'));
      }
    });

  const patch = (index: number, next: Partial<SegmentConditionDto>) =>
    setConditions((current) =>
      current.map((condition, at) => (at === index ? { ...condition, ...next } : condition)),
    );

  /** The render edge for the declared vocabularies above. */
  const options = (entries: { labelKey: string; value: string }[]) =>
    entries.map((entry) => ({ label: t(entry.labelKey), value: entry.value }));

  return (
    <Page
      title={segment.name}
      titleMetadata={
        <Badge tone="info">
          {segment.count === undefined
            ? t('segment.counting')
            : /**
               * The count, and the `+` that says it was capped.
               *
               * One sentence with one `{count}` hole rather than a translated
               * noun glued to a number: French puts « clients » after the
               * figure as English does, but « au moins 500 clients » puts the
               * capped marker in FRONT of it, where a `+` suffix cannot go.
               * So the cap is a key of its own and the suffix is gone.
               */
              t(segment.capped ? 'segment.count.capped' : 'segment.count', {
                count: segment.count,
              })}
        </Badge>
      }
      backAction={{
        content: t('nav.store.segments'),
        onAction: () => go(`/store/${handle}/customers/segments`),
      }}
      primaryAction={{
        content: t('kit.save'),
        disabled: !dirty,
        loading: pending,
        onAction: save,
      }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.saveFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="400">
              <TextField
                label={t('segment.field.name')}
                value={name}
                autoComplete="off"
                disabled={pending}
                onChange={setName}
              />
              <Select
                label={t('segment.match.label')}
                options={[
                  { label: t('segment.match.all'), value: 'all' },
                  { label: t('segment.match.any'), value: 'any' },
                ]}
                value={match}
                disabled={pending}
                onChange={(value) => setMatch(value as 'all' | 'any')}
              />
            </BlockStack>
          </Box>
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingSm">{t('segment.conditions')}</Text>
              <Button
                size="slim"
                disabled={pending}
                onClick={() =>
                  setConditions((current) => [
                    ...current,
                    { field: 'emailConsent', operator: 'equals', value: 'subscribed' },
                  ])
                }
              >
                {t('segment.condition.add')}
              </Button>
            </InlineStack>
          </Box>

          {conditions.map((condition, index) => (
            <Box key={index} padding="400" borderBlockEndWidth="025" borderColor="border">
              <InlineStack gap="300" blockAlign="end" wrap={false}>
                <Box minWidth="220px">
                  <Select
                    label={t('segment.condition.field')}
                    labelHidden={index > 0}
                    options={options(FIELDS)}
                    value={condition.field}
                    disabled={pending}
                    onChange={(value) => patch(index, { field: value })}
                  />
                </Box>
                <Box minWidth="160px">
                  <Select
                    label={t('segment.condition.operator')}
                    labelHidden={index > 0}
                    options={options(OPERATORS)}
                    value={condition.operator}
                    disabled={pending}
                    onChange={(value) => patch(index, { operator: value as never })}
                  />
                </Box>
                <Box minWidth="200px">
                  <TextField
                    label={t('segment.condition.value')}
                    labelHidden={index > 0}
                    value={condition.value}
                    autoComplete="off"
                    disabled={pending}
                    onChange={(value) => patch(index, { value })}
                  />
                </Box>
                <Button
                  variant="tertiary"
                  tone="critical"
                  disabled={pending}
                  onClick={() => setConditions((current) => current.filter((_, at) => at !== index))}
                >
                  {t('segment.condition.remove')}
                </Button>
              </InlineStack>
            </Box>
          ))}
        </Card>

        <Card padding="0">
          <Box padding="400" borderBlockEndWidth="025" borderColor="border">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">{t('segment.members.title')}</Text>
              <Text as="p" tone="subdued" variant="bodySm">
                {t('segment.members.note')}
              </Text>
            </BlockStack>
          </Box>

          {members.length === 0 ? (
            <Box padding="500">
              <Text as="p" tone="subdued">{t('segment.members.none')}</Text>
            </Box>
          ) : (
            members.map((customer) => (
              <Box key={customer.id} padding="400" borderBlockEndWidth="025" borderColor="border">
                <InlineStack align="space-between" blockAlign="center">
                  <Button
                    variant="tertiary"
                    onClick={() => go(`/store/${handle}/customers/${customer.id}`)}
                  >
                    {customer.displayName}
                  </Button>
                  <Text as="span" tone="subdued" variant="bodySm">{customer.email ?? '—'}</Text>
                </InlineStack>
              </Box>
            ))
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}

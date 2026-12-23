'use client';

/**
 * Web · components/GiftCardsList.tsx
 * A store's gift cards, their balances, and the one moment a code exists.
 *
 * `B24-004` recorded Gift cards as a missing product. The screen that would have
 * been easy to build is a table of codes with a redemption chart above it; both
 * halves of that would be wrong. There are no codes to list — the platform
 * hashes them and cannot show them again — and there is still nothing to chart,
 * because a redemption history is a record this module does not keep yet (R5).
 *
 * So this screen does three honest things: it shows what each card is worth now
 * against what it was issued for, it shows a code exactly once at the moment it
 * is created, and it says what is and is not here.
 *
 * **B36-008.** That last sentence used to read "and it says plainly that the
 * checkout cannot spend one yet", and the copy said so too — for a whole batch
 * after Batch 36 made the checkout spend one. A screen that under-claims is not
 * the safe direction: a merchant reading it would have told a customer their
 * card was unusable while the storefront was quietly accepting it. The lesson is
 * that "what this cannot do yet" copy is a dated claim, and the batch that
 * changes the capability owns the sentence describing it.
 *
 * The code banner is the part to be careful with. It is dismissible, it is never
 * re-fetched, and nothing on this screen can bring it back — which is the whole
 * security property, made visible rather than assumed.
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
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { adjustGiftCardBalance, issueGiftCard, setGiftCardDisabled } from '../app/actions/gift-cards';
import { formatMoney } from '../lib/types';
import { useCalendarDate } from './StoreTime';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface GiftCardDto {
  readonly id: string;
  /** The last four characters. The rest was never stored. */
  readonly lastFour: string;
  readonly initialBalanceMinor: number;
  readonly balanceMinor: number;
  readonly currency: string;
  readonly status: 'active' | 'disabled' | 'used';
  readonly expiresAt: string | null;
  readonly customerId: string | null;
  readonly note: string | null;
}

const STATUS_TONE: Record<string, 'success' | 'attention' | undefined> = {
  active: 'success',
  disabled: 'attention',
  used: undefined,
};

export function GiftCardsList({
  handle,
  cards,
  storeCurrency,
  canManage,
}: {
  readonly handle: string;
  readonly cards: readonly GiftCardDto[];
  readonly storeCurrency: string;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** The code, for as long as this banner is on screen. Never re-fetchable. */
  const [issued, setIssued] = useState<{ code: string; lastFour: string } | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  useUnsavedChanges(amount !== '' || expiresAt !== '' || note !== '');

  /** Minor units as money, through the platform's formatter (R21). */
  const money = (minor: number, currency: string) =>
    formatMoney({ amount: (minor / 100).toFixed(2), currency });

  const act = (run: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await run();
      if (!result.ok) {
        setError(result.error ?? t('giftCards.failed'));
        return;
      }
      router.refresh();
    });

  const issue = () =>
    startTransition(async () => {
      setError(null);
      const result = await issueGiftCard(handle, {
        // Typed in major units, stored in minor. The conversion happens once.
        initialBalanceMinor: Math.round(Number(amount) * 100),
        currency: storeCurrency,
        expiresAt: expiresAt === '' ? null : new Date(expiresAt).toISOString(),
        customerId: null,
        note: note.trim() === '' ? null : note.trim(),
      });

      if (!result.ok) {
        setError(result.error ?? t('giftCards.failed'));
        return;
      }

      setIssued({ code: result.code as string, lastFour: result.lastFour as string });
      setAmount('');
      setExpiresAt('');
      setNote('');
      router.refresh();
    });

  return (
    <Page title={t('giftCards.title')} subtitle={t('giftCards.subtitle')}>
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('giftCards.failed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {/*
          * The one moment this code exists outside the customer's hands.
          *
          * Dismissible rather than auto-hiding, because somebody is copying it
          * into an email — and there is no "show again", because the platform
          * kept a hash and genuinely cannot produce it a second time.
          */}
        {issued ? (
          <Banner
            tone="success"
            title={t('giftCards.issued.title')}
            onDismiss={() => setIssued(null)}
          >
            <BlockStack gap="200">
              <Text as="p" fontWeight="semibold" breakWord>{issued.code}</Text>
              <Text as="p">{t('giftCards.issued.once')}</Text>
            </BlockStack>
          </Banner>
        ) : null}

        <Card>
          <Box padding="400">
            <BlockStack gap="200">
              <Text as="h2" variant="headingSm">{t('giftCards.how.title')}</Text>
              {/*
                * What this screen DOES, said here rather than discovered at a
                * checkout — including that a card is a payment and leaves the
                * order's total alone, which is the part a merchant reconciling
                * an order will otherwise have to work out for themselves.
                */}
              <Text as="p" tone="subdued">{t('giftCards.how.body')}</Text>
              {/*
                * And what it does NOT do, as its own line.
                *
                * R5 is about dead controls, but a missing one that a merchant
                * expects is the same problem wearing different clothes: they go
                * looking for a redemption history, do not find it, and cannot
                * tell whether it is absent or broken. Saying so costs a
                * sentence. This one must be deleted by the batch that builds
                * the history — see B36-008 in the header for what happens when
                * a "not yet" outlives the thing it described.
                */}
              <Text as="p" tone="subdued">{t('giftCards.how.notYet')}</Text>
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('giftCards.list.title')}</Text>

              {cards.length === 0 ? (
                <Text as="p" tone="subdued">{t('giftCards.list.empty')}</Text>
              ) : (
                <BlockStack gap="300">
                  {cards.map((card) => (
                    <GiftCardRow
                      key={card.id}
                      handle={handle}
                      card={card}
                      canManage={canManage}
                      money={money}
                      pending={pending}
                      act={act}
                    />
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
                <Text as="h2" variant="headingSm">{t('giftCards.issue.title')}</Text>

                <TextField
                  label={t('giftCards.field.amount', { currency: storeCurrency })}
                  type="number"
                  value={amount}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setAmount}
                  helpText={t('giftCards.field.amount.help')}
                />
                <TextField
                  label={t('giftCards.field.expiresAt')}
                  type="date"
                  value={expiresAt}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setExpiresAt}
                  helpText={t('giftCards.field.optional')}
                />
                <TextField
                  label={t('giftCards.field.note')}
                  value={note}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setNote}
                  helpText={t('giftCards.field.note.help')}
                />

                <div>
                  <Button
                    loading={pending}
                    disabled={amount.trim() === '' || Number(amount) <= 0}
                    onClick={issue}
                  >
                    {t('giftCards.issue.action')}
                  </Button>
                </div>

                <Text as="p" tone="subdued" variant="bodySm">
                  {t('giftCards.issue.note')}
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}
      </BlockStack>
    </Page>
  );
}

/**
 * One card.
 *
 * Its own component because the balance field is editable in place and holds
 * state — the same reason the inventory row is its own component.
 */
function GiftCardRow({
  handle,
  card,
  canManage,
  money,
  pending,
  act,
}: {
  readonly handle: string;
  readonly card: GiftCardDto;
  readonly canManage: boolean;
  readonly money: (minor: number, currency: string) => string;
  readonly pending: boolean;
  readonly act: (run: () => Promise<{ ok: boolean; error?: string }>) => void;
}) {
  const t = useTranslate();
  const day = useCalendarDate();
  const [balance, setBalance] = useState((card.balanceMinor / 100).toFixed(2));

  const dirty = Math.round(Number(balance) * 100) !== card.balanceMinor;

  return (
    <BlockStack gap="100">
      <InlineStack gap="200" blockAlign="center">
        {/* Four characters and four dots. There is nothing else to show. */}
        <Text as="span" fontWeight="medium">{`•••• ${card.lastFour}`}</Text>
        <Badge tone={STATUS_TONE[card.status]}>{t(`giftCards.status.${card.status}`)}</Badge>
        <Text as="span" tone="subdued" variant="bodySm">
          {t('giftCards.balanceOf', {
            balance: money(card.balanceMinor, card.currency),
            initial: money(card.initialBalanceMinor, card.currency),
          })}
        </Text>
      </InlineStack>

      {card.expiresAt || card.note ? (
        <Text as="span" tone="subdued" variant="bodySm">
          {card.expiresAt
            ? t('giftCards.expiresOn', { date: day(card.expiresAt) })
            : ''}
          {card.expiresAt && card.note ? ' · ' : ''}
          {card.note ?? ''}
        </Text>
      ) : null}

      {canManage ? (
        <InlineStack gap="200" blockAlign="end">
          <Box minWidth="140px">
            <TextField
              label={t('giftCards.field.balance')}
              type="number"
              value={balance}
              autoComplete="off"
              disabled={pending}
              onChange={setBalance}
            />
          </Box>
          <Button
            size="slim"
            disabled={pending || !dirty}
            onClick={() =>
              act(() =>
                adjustGiftCardBalance(handle, card.id, Math.round(Number(balance) * 100)),
              )
            }
          >
            {t('giftCards.balance.save')}
          </Button>
          <Button
            size="slim"
            loading={pending}
            onClick={() => act(() => setGiftCardDisabled(handle, card.id, card.status !== 'disabled'))}
          >
            {t(card.status === 'disabled' ? 'giftCards.enable' : 'giftCards.disable')}
          </Button>
        </InlineStack>
      ) : null}
    </BlockStack>
  );
}

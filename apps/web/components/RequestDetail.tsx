'use client';

/**
 * Web · components/RequestDetail.tsx
 * The quoting screen. Each line is priced individually, then the quote is sent
 * as a whole — which is the merchant's actual workflow, not an artefact of the
 * API shape.
 *
 * The available actions come from the request's status rather than being always
 * visible and sometimes failing. A button that is going to be refused should not
 * be offered.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Text,
  TextField,
} from '@deservefirst/ui';
import { useState } from 'react';

import { DetailScreen, useTranslate, type DetailSection } from '@deservefirst/ui';
import { ExtensionHost } from './ExtensionHost';
import { useStoreTime } from './StoreTime';

import {
  acceptRequest,
  declineRequest,
  quoteLine,
  removeLine,
  sendQuote,
  submitRequest,
} from '../app/actions/requests';
import { formatMoney, type RequestDto, type RequestLineDto } from '../lib/types';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const STATUS_TONE: Record<RequestDto['status'], 'success' | 'info' | 'attention' | 'critical' | undefined> = {
  draft: 'info',
  submitted: 'attention',
  quoted: 'info',
  accepted: 'success',
  declined: 'critical',
  expired: undefined,
  cancelled: undefined,
};

export function RequestDetail({
  handle,
  request,
  extensionUrl = null,
}: {
  handle: string;
  request: RequestDto;
  /**
   * The extension a merchant has installed on this surface, if any.
   *
   * Passed in rather than discovered here, so a screen with no installed
   * extension does not start a worker at all — and so this component has no
   * opinion about where extension code comes from.
   */
  extensionUrl?: string | null;
}) {
  const go = useGuardedPush();
  const t = useTranslate();
  const when = useStoreTime();
  const [current, setCurrent] = useState(request);
  const [banner, setBanner] = useState<{ tone: 'critical' | 'warning' | 'success'; message: string } | null>(null);
  const [pending, startTransition] = useFormWork((message) => setBanner({ tone: 'critical', message }));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  useUnsavedChanges(
    current.lines.some(
      (line) => drafts[line.id] !== undefined && drafts[line.id] !== (line.quotedPrice?.amount ?? ''),
    ),
  );

  /**
   * A refusal in the merchant's own language (§4.9.4 / §9.24, **B60-004**).
   *
   * Two steps, and the second is the one that is easy to miss. `reason` is a
   * catalogue key, so `t()` renders the sentence — but this module's refusals
   * carry STATUS CODES in their values (`{status}`, `{from}`, `{to}`), and a
   * code interpolated raw puts the English word "draft" inside a French
   * sentence. That is exactly what **B58-005** named one module over. The codes
   * are a closed vocabulary with its own catalogue entries, so they are
   * translated before they are interpolated.
   */
  const STATUS_VALUES = ['status', 'from', 'to'] as const;

  const explain = (result: { reason?: string; params?: Readonly<Record<string, string | number>>; error?: string }) => {
    if (!result.reason) return result.error ?? t('requests.failed');

    const values = { ...(result.params ?? {}) };
    for (const key of STATUS_VALUES) {
      const code = values[key];
      if (typeof code === 'string') values[key] = t(`request.status.${code}`);
    }
    return t(result.reason, values);
  };

  const run = (
    action: () => Promise<{
      ok: boolean;
      data?: RequestDto;
      error?: string;
      conflict?: boolean;
      reason?: string;
      params?: Readonly<Record<string, string | number>>;
    }>,
    success?: string,
    /** The line this answers. What is typed for the others stays. */
    quoted?: string,
  ) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok && result.data) {
        setCurrent(result.data);
        if (quoted) setDrafts(({ [quoted]: _, ...others }) => others);
        if (success) setBanner({ tone: 'success', message: success });
        return;
      }
      setBanner({
        tone: result.conflict ? 'warning' : 'critical',
        // A refusal here is usually a rule, not a fault — the service explains why.
        message: result.conflict ? t('requests.conflict', { detail: explain(result) }) : explain(result),
      });
    });

  const fullyQuoted = current.lines.length > 0 && current.lines.every((line) => line.quotedPrice);
  const editable = !['accepted', 'declined', 'expired', 'cancelled'].includes(current.status);

  const sections: DetailSection[] = [
    {
      id: 'lines',
      title: t('request.section.items', { count: current.lines.length }),
      content: (
        <BlockStack gap="300">
          {current.lines.map((line) => (
            <LineRow
              key={line.id}
              line={line}
              currency={current.currency}
              editable={editable}
              busy={pending}
              draft={drafts[line.id] ?? line.quotedPrice?.amount ?? ''}
              onDraftChange={(value) => setDrafts((all) => ({ ...all, [line.id]: value }))}
              onQuote={(amount) =>
                run(
                  () => quoteLine(handle, current.id, line.id, amount, current.currency, current.version),
                  undefined,
                  line.id,
                )
              }
              onRemove={() => run(() => removeLine(handle, current.id, line.id, current.version))}
            />
          ))}

          {current.lines.length === 0 && (
            <Text as="p" tone="subdued">{t('request.lines.none')}</Text>
          )}

          <InlineStack align="end" gap="200" blockAlign="center">
            <Text as="span" tone="subdued">{t('order.payment.subtotal')}</Text>
            <Text as="span" variant="headingLg">{formatMoney(current.subtotal)}</Text>
          </InlineStack>
          <Text as="p" tone="subdued" variant="bodySm">
            {t('request.subtotal.excludes')}
          </Text>
        </BlockStack>
      ),
    },
  ];

  if (current.note) {
    sections.push({
      id: 'note',
      title: t('request.section.note'),
      content: <Text as="p">{current.note}</Text>,
    });
  }

  sections.push({
    id: 'buyer',
    title: t('request.section.buyer'),
    placement: 'aside',
    content: (
      <BlockStack gap="200">
        <Text as="p" variant="bodyMd">{current.contactName ?? t('request.buyer.noName')}</Text>
        <Text as="p" tone="subdued" variant="bodySm">{current.contactEmail ?? t('request.buyer.noEmail')}</Text>
        {current.submittedAt && (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('request.buyer.submitted', { date: when(current.submittedAt) })}
          </Text>
        )}
      </BlockStack>
    ),
  });

  sections.push({
    id: 'status',
    title: t('products.column.status'),
    placement: 'aside',
    content: (
      <BlockStack gap="300">
        <InlineStack gap="200">
          {/**
           * `request.status.*` already held all seven values in both
           * catalogues (**B82-019**). They are deliberately lowercase — they
           * were written to drop into sentences like `request.status.notMutable`
           * — and this badge printed the wire's own lowercase word, so reusing
           * them changes the LANGUAGE without changing the casing. A
           * Title-Case `request.badge.*` beside them would be a parallel
           * vocabulary for one word, which is the defect this file's tests
           * record against `banner.saveFailed`. Noted for the register
           * instead: every other badge on the platform is Title Case.
           */}
          <Badge tone={STATUS_TONE[current.status]}>{t(`request.status.${current.status}`)}</Badge>
        </InlineStack>

        {current.quoteExpiresAt && current.status === 'quoted' && (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('request.quote.validUntil', { date: String(current.quoteExpiresAt).slice(0, 10) })}
          </Text>
        )}

        {/* Offered only when the transition would actually be allowed. */}
        {current.status === 'draft' && (
          <Button loading={pending} onClick={() => run(() => submitRequest(handle, current.id, current.version), t('request.submitted'))}>
            {t('request.action.submit')}
          </Button>
        )}

        {current.status === 'submitted' && (
          <BlockStack gap="200">
            <Button
              variant="primary"
              disabled={!fullyQuoted || pending}
              loading={pending}
              onClick={() => run(() => sendQuote(handle, current.id, current.version), t('request.quoteSent'))}
            >
              {t('request.action.sendQuote')}
            </Button>
            {!fullyQuoted && (
              <Text as="p" tone="subdued" variant="bodySm">
                {t('request.action.priceFirst')}
              </Text>
            )}
          </BlockStack>
        )}

        {current.status === 'quoted' && (
          <BlockStack gap="200">
            <Button
              variant="primary"
              loading={pending}
              onClick={() => run(() => acceptRequest(handle, current.id, current.version), t('request.accepted'))}
            >
              {t('request.action.accept')}
            </Button>
            <Button
              tone="critical"
              loading={pending}
              onClick={() => run(() => declineRequest(handle, current.id, 'declined by merchant', current.version))}
            >
              {t('request.action.decline')}
            </Button>
          </BlockStack>
        )}

        {current.status === 'accepted' && (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('request.accepted.later')}
          </Text>
        )}
      </BlockStack>
    ),
  });

  return (
    <DetailScreen
      title={current.reference}
      subtitle={t('page.currencyVersion.sub', { currency: current.currency, version: current.version })}
      backAction={{ onAction: () => go(`/store/${handle}/requests`) }}
      sections={sections}
      dirty={false}
      saving={pending}
      onSave={() => {}}
      onDiscard={() => {}}
      slotContent={{
        header: banner ? (
          <Banner tone={banner.tone} onDismiss={() => setBanner(null)}>
            <p>{banner.message}</p>
          </Banner>
        ) : null,
        /**
         * The `orders.request.detail` surface (§22.2).
         *
         * The context is exactly what the manifest declares and nothing else —
         * an extension gets the subtotal and the line COUNT, not the lines. One
         * that needs those should ask for scopes and read them through the API,
         * where the merchant approved it; passing them in here would be a grant
         * nobody made.
         */
        aside: extensionUrl ? (
          <ExtensionHost
            scriptUrl={extensionUrl}
            extensionName={t('request.extension.delivery')}
            context={{
              requestId: request.id,
              subtotal: request.subtotal?.amount ?? '0',
              currency: request.subtotal?.currency ?? request.currency,
              lineCount: request.lines.length,
            }}
            // Only the ids the surface declared. Anything else is dropped
            // rather than guessed at.
            onAction={(action) => {
              if (action === 'recalculate') setBanner({ tone: 'success', message: t('state.extension.recalculated') });
            }}
          />
        ) : null,
      }}
    />
  );
}

function LineRow({
  line,
  currency,
  editable,
  busy,
  draft,
  onDraftChange,
  onQuote,
  onRemove,
}: {
  line: RequestLineDto;
  currency: string;
  editable: boolean;
  busy: boolean;
  draft: string;
  onDraftChange(value: string): void;
  onQuote(amount: string): void;
  onRemove(): void;
}) {
  const t = useTranslate();
  const discounted =
    line.quotedPrice && Number(line.quotedPrice.amount) < Number(line.listPrice.amount);

  return (
    <Card>
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="start">
          <BlockStack gap="50">
            <Text as="p" variant="bodyMd" fontWeight="semibold">{line.title}</Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('request.line.list', {
                quantity: line.quantity,
                price: formatMoney(line.listPrice),
              })}
              {line.sku ? ` · ${line.sku}` : ''}
            </Text>
          </BlockStack>
          {discounted && <Badge tone="success">{t('request.line.discounted')}</Badge>}
        </InlineStack>

        {editable && (
          <InlineStack gap="200" blockAlign="end">
            <TextField
              label={t('request.field.price', { currency })}
              autoComplete="off"
              value={draft}
              onChange={onDraftChange}
            />
            <Button disabled={busy || draft.trim() === ''} onClick={() => onQuote(draft.trim())}>
              {line.quotedPrice ? t('request.line.update') : t('request.line.setPrice')}
            </Button>
            <Button tone="critical" variant="tertiary" disabled={busy} onClick={onRemove}>
              {t('variants.remove')}
            </Button>
          </InlineStack>
        )}

        {line.quotedPrice && (
          <Text as="p" variant="bodySm">
            {t('request.line.quoted', {
              price: formatMoney(line.quotedPrice),
              total: formatMoney({
                // Line total from the exact decimal string, formatted for display
                // only — the server holds the authoritative minor units.
                amount: (Number(line.quotedPrice.amount) * line.quantity).toFixed(2),
                currency,
              }),
            })}
          </Text>
        )}
      </BlockStack>
    </Card>
  );
}

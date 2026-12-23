'use client';

/**
 * Web · components/OrderDetail.tsx
 * One order.
 *
 * The reference's two-column shape: what was bought and what was paid on the
 * left, who and where on the right. That split is not decoration — the left
 * column is the transaction and the right is the context for it, and a merchant
 * scanning for "did this go through" looks left every time.
 *
 * SECTIONS WE CANNOT FILL SAY SO. Phase 2 stores an order's header — reference,
 * email, total, statuses, date — and not its line items, addresses or notes.
 * Drawing an empty "Products" card would read as an order with nothing in it,
 * which is a support ticket; saying the line items are not stored yet is the
 * truth and costs nothing.
 * Layer: web.
 */

import { Badge, BlockStack, Box, Button, Card, InlineGrid, InlineStack, Layout, Page, Text, useTranslate } from '@deservefirst/ui';

import { formatMoney, type OrderDto, type OrderLineDto } from '../lib/types';

const PAYMENT_TONE: Record<string, 'success' | 'attention' | 'critical' | 'neutral'> = {
  paid: 'success',
  // Not success: cash on delivery lives here, and money promised is not money
  // arrived. Green would tell somebody it was safe to ship.
  pending: 'attention',
  unpaid: 'neutral',
  failed: 'critical',
};

const FULFILMENT_TONE: Record<string, 'success' | 'attention' | 'neutral'> = {
  fulfilled: 'success',
  partial: 'attention',
  unfulfilled: 'neutral',
  cancelled: 'neutral',
};

/**
 * Status labels are KEYS, the same ones the orders list already prints.
 *
 * The map still exists because the API's value (`partial`) and the merchant's
 * word are different things — it just no longer decides what that word is in
 * every language. Reusing `orders.payment.*` / `orders.fulfilment.*` is what
 * stops the badge on this screen drifting from the badge on the list.
 */
const PAYMENT_LABEL: Record<string, string> = {
  paid: 'orders.payment.paid',
  pending: 'orders.payment.pending',
  unpaid: 'orders.payment.unpaid',
  failed: 'orders.payment.failed',
};

const FULFILMENT_LABEL: Record<string, string> = {
  fulfilled: 'orders.fulfilment.fulfilled',
  partial: 'orders.fulfilment.partial',
  unfulfilled: 'orders.fulfilment.unfulfilled',
  cancelled: 'orders.fulfilment.cancelled',
};

function placedAt(value: string | null, missing: string): string {
  if (!value) return missing;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return missing;
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * A card for something the model does not carry yet.
 *
 * Both props are KEYS. The title became one in Batch 81 and the body followed
 * in the same batch rather than the next: a French section heading sitting on
 * top of an English paragraph is a worse screen than either half alone, and
 * these four sentences live only here, so there was nothing to co-ordinate.
 */
function NotStoredYet({ title, what }: { title: string; what: string }) {
  const t = useTranslate();
  return (
    <Card>
      <BlockStack gap="200">
        <Text as="h2" variant="headingMd">
          {t(title)}
        </Text>
        <Text as="p" variant="bodyMd" tone="subdued">
          {t(what)}
        </Text>
      </BlockStack>
    </Card>
  );
}

export function OrderDetail({
  handle,
  order,
  lines,
}: {
  handle: string;
  order: OrderDto;
  /** Null when the read failed, which is different from an order with none. */
  lines: readonly OrderLineDto[] | null;
}) {
  const t = useTranslate();

  return (
    <Page
      title={order.reference}
      subtitle={placedAt(order.placedAt, t('order.placed.notRecorded'))}
      backAction={{ content: t('orders.title'), url: `/store/${handle}/orders` }}
      titleMetadata={
        <InlineStack gap="200">
          <Badge tone={PAYMENT_TONE[order.paymentStatus] ?? 'neutral'}>
            {t(PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus)}
          </Badge>
          <Badge tone={FULFILMENT_TONE[order.fulfilmentStatus] ?? 'neutral'}>
            {t(FULFILMENT_LABEL[order.fulfilmentStatus] ?? order.fulfilmentStatus)}
          </Badge>
        </InlineStack>
      }
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {lines === null ? (
              <NotStoredYet
                title="nav.store.products"
                what="order.items.unreadable"
              />
            ) : lines.length === 0 ? (
              <NotStoredYet
                title="nav.store.products"
                what="order.items.none"
              />
            ) : (
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    {t('nav.store.products')}
                  </Text>
                  {lines.map((line) => (
                    <InlineGrid columns="1fr auto" gap="200" key={line.id}>
                      <BlockStack gap="50">
                        <Text as="span" variant="bodyMd">
                          {line.title}
                        </Text>
                        {/* The price AGREED, not today's — the whole reason a
                            line is copied onto an order rather than referenced. */}
                        <Text as="span" variant="bodySm" tone="subdued">
                          {line.sku ? `${line.sku} · ` : ''}
                          {line.quantity} × {formatMoney(line.unitPrice)}
                        </Text>
                      </BlockStack>
                      <Text as="span" variant="bodyMd">
                        {formatMoney({
                          amount: (Number(line.unitPrice.amount) * line.quantity).toFixed(2),
                          currency: line.unitPrice.currency,
                        })}
                      </Text>
                    </InlineGrid>
                  ))}
                </BlockStack>
              </Card>
            )}

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  {t('order.section.payment')}
                </Text>

                {/**
                 * The breakdown, because a total on its own cannot be checked.
                 * Every figure here was frozen when the order was placed.
                 */}
                {order.subtotal ? (
                  <InlineGrid columns="1fr auto" gap="200">
                    <Text as="span" variant="bodyMd" tone="subdued">
                      {t('order.payment.subtotal')}
                    </Text>
                    <Text as="span" variant="bodyMd">
                      {formatMoney(order.subtotal)}
                    </Text>
                  </InlineGrid>
                ) : null}

                {/*
                  * The discount, between the goods and the delivery, and only
                  * when there was one.
                  *
                  * Without this row the screen showed $45.00 of goods plus
                  * $4.99 of delivery against a $45.49 total and left the
                  * merchant to work out where $4.50 went. The code is named
                  * beside the amount because "a discount" and "TENOFF" answer
                  * different questions.
                  */}
                {order.discountTotal && Number(order.discountTotal.amount) > 0 ? (
                  <InlineGrid columns="1fr auto" gap="200">
                    <Text as="span" variant="bodyMd" tone="subdued">
                      {order.discountCode
                        ? t('order.payment.discountCode', { code: order.discountCode })
                        : t('order.payment.discount')}
                    </Text>
                    <Text as="span" variant="bodyMd">
                      {`\u2212${formatMoney(order.discountTotal)}`}
                    </Text>
                  </InlineGrid>
                ) : null}

                {order.shippingTotal ? (
                  <InlineGrid columns="1fr auto" gap="200">
                    <Text as="span" variant="bodyMd" tone="subdued">
                      {order.shippingName ?? t('order.payment.delivery')}
                    </Text>
                    <Text as="span" variant="bodyMd">
                      {formatMoney(order.shippingTotal)}
                    </Text>
                  </InlineGrid>
                ) : null}

                {/**
                 * THREE states, not two, and the domain insists on the
                 * distinction: it refuses to store a tax figure with no source,
                 * because an unattributable one cannot be defended.
                 *
                 * Nothing looked      → "Not calculated"
                 * The store owes none → "Not applicable" (a deliberate answer)
                 * A provider answered → the figure
                 *
                 * Rendering the second as £0.00 would claim a calculation that
                 * never happened, which is the same lie in the other direction.
                 */}
                <InlineGrid columns="1fr auto" gap="200">
                  <Text as="span" variant="bodyMd" tone="subdued">
                    {t('order.payment.tax')}
                  </Text>
                  {!order.taxSource ? (
                    <Text as="span" variant="bodyMd" tone="subdued">
                      {t('order.tax.notCalculated')}
                    </Text>
                  ) : order.taxSource === 'not applicable' ? (
                    <Text as="span" variant="bodyMd" tone="subdued">
                      {t('order.tax.notApplicable')}
                    </Text>
                  ) : (
                    <Text as="span" variant="bodyMd">
                      {order.taxTotal ? formatMoney(order.taxTotal) : t('order.tax.notCalculated')}
                    </Text>
                  )}
                </InlineGrid>

                <InlineGrid columns="1fr auto" gap="200">
                  <Text as="span" variant="bodyMd" tone="subdued">
                    {t('orders.column.total')}
                  </Text>
                  <Text as="span" variant="bodyMd" fontWeight="semibold">
                    {formatMoney(order.total)}
                  </Text>
                </InlineGrid>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>

        <Layout.Section variant="oneThird">
          <BlockStack gap="400">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  {t('order.section.customer')}
                </Text>
                <BlockStack gap="100">
                  <Text as="p" variant="bodyMd" breakWord>
                    {order.email || t('order.customer.noEmail')}
                  </Text>
                  {order.email ? (
                    <Box>
                      <Button size="slim" url={`mailto:${order.email}`}>
                        {t('order.customer.email')}
                      </Button>
                    </Box>
                  ) : null}
                </BlockStack>
              </BlockStack>
            </Card>

            {order.shippingAddress ? (
              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingMd">
                    {t('order.section.shippingAddress')}
                  </Text>
                  {/* One line per part, skipping the ones nobody filled in —
                      a blank line reads as missing data rather than as an
                      address that simply has no second line. */}
                  {[
                    order.shippingAddress.name,
                    order.shippingAddress.line1,
                    order.shippingAddress.line2,
                    order.shippingAddress.city,
                    order.shippingAddress.postalCode,
                    order.shippingAddress.countryCode,
                    order.shippingAddress.phone,
                  ]
                    .filter((part) => typeof part === 'string' && part.trim() !== '')
                    .map((part, index) => (
                      <Text as="p" variant="bodyMd" key={`${part}-${index}`}>
                        {part}
                      </Text>
                    ))}
                </BlockStack>
              </Card>
            ) : (
              <NotStoredYet
                title="order.section.shippingAddress"
                what="order.address.none"
              />
            )}

            <NotStoredYet
              title="order.section.notesAndTags"
              what="order.notes.notYet"
            />
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

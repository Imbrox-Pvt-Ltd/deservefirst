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

import {
  Badge,
  BlockStack,
  Box,
  Button,
  Card,
  InlineGrid,
  InlineStack,
  Layout,
  Page,
  Text,
} from '@deservefirst/ui';

import { formatMoney, type OrderDto } from '../lib/types';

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

const PAYMENT_LABEL: Record<string, string> = {
  paid: 'Paid',
  pending: 'Payment pending',
  unpaid: 'Unpaid',
  failed: 'Payment failed',
};

const FULFILMENT_LABEL: Record<string, string> = {
  fulfilled: 'Fulfilled',
  partial: 'Partially fulfilled',
  unfulfilled: 'Unfulfilled',
  cancelled: 'Cancelled',
};

function placedAt(value: string | null): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** A card for something the model does not carry yet. */
function NotStoredYet({ title, what }: { title: string; what: string }) {
  return (
    <Card>
      <BlockStack gap="200">
        <Text as="h2" variant="headingMd">
          {title}
        </Text>
        <Text as="p" variant="bodyMd" tone="subdued">
          {what}
        </Text>
      </BlockStack>
    </Card>
  );
}

export function OrderDetail({ handle, order }: { handle: string; order: OrderDto }) {
  return (
    <Page
      title={order.reference}
      subtitle={placedAt(order.placedAt)}
      backAction={{ content: 'Orders', url: `/store/${handle}/orders` }}
      titleMetadata={
        <InlineStack gap="200">
          <Badge tone={PAYMENT_TONE[order.paymentStatus] ?? 'neutral'}>
            {PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus}
          </Badge>
          <Badge tone={FULFILMENT_TONE[order.fulfilmentStatus] ?? 'neutral'}>
            {FULFILMENT_LABEL[order.fulfilmentStatus] ?? order.fulfilmentStatus}
          </Badge>
        </InlineStack>
      }
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            <NotStoredYet
              title="Products"
              what="Line items are not stored on an order yet. An order records what was agreed and what was paid; the items it was agreed for arrive with Phase 3."
            />

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Payment
                </Text>

                <InlineGrid columns="1fr auto" gap="200">
                  <Text as="span" variant="bodyMd" tone="subdued">
                    Total
                  </Text>
                  <Text as="span" variant="bodyMd" fontWeight="semibold">
                    {formatMoney(order.total)}
                  </Text>
                </InlineGrid>

                {/**
                 * Said out loud rather than shown as a zero. "Tax £0.00" is a
                 * claim that tax was calculated and came to nothing; this is
                 * the honest version of "no tax provider is configured".
                 */}
                <InlineGrid columns="1fr auto" gap="200">
                  <Text as="span" variant="bodyMd" tone="subdued">
                    Estimated tax
                  </Text>
                  <Text as="span" variant="bodyMd" tone="subdued">
                    Not calculated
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
                  Customer
                </Text>
                <BlockStack gap="100">
                  <Text as="p" variant="bodyMd" breakWord>
                    {order.email || 'No email recorded'}
                  </Text>
                  {order.email ? (
                    <Box>
                      <Button size="slim" url={`mailto:${order.email}`}>
                        Email customer
                      </Button>
                    </Box>
                  ) : null}
                </BlockStack>
              </BlockStack>
            </Card>

            <NotStoredYet
              title="Shipping address"
              what="Addresses are captured at checkout and not yet kept on the order."
            />

            <NotStoredYet
              title="Notes and tags"
              what="Not available until orders can be edited, which is Phase 3."
            />
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

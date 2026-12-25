'use client';

/**
 * Web · components/home/widgets.tsx
 * The number cards of a dashboard, and what stands there when it has none.
 * Layer: web.
 */

import {
  BlockStack,
  Box,
  Card,
  InlineGrid,
  InlineStack,
  Text,
  useTranslate,
  type Translator,
} from '@deservefirst/ui';

import type { DashboardWidgetDto } from '../../lib/types';
import { useStoreClock } from '../StoreTime';

export function WidgetGrid({
  widgets,
  onOpen,
}: {
  widgets: readonly DashboardWidgetDto[];
  onOpen: (href: string) => void;
}) {
  return (
    <InlineGrid columns={{ xs: 1, sm: 2, md: 3, lg: 4 }} gap="400">
      {widgets.map((widget) => (
        <Widget key={widget.id} widget={widget} onOpen={widget.href ? () => onOpen(widget.href!) : undefined} />
      ))}
    </InlineGrid>
  );
}

export function NothingYet() {
  const t = useTranslate();
  return (
    <Card>
      <Box padding="500">
        <BlockStack gap="200">
          <Text as="h2" variant="headingMd">{t('dashboard.empty.title')}</Text>
          <Text as="p" tone="subdued">
            {t('dashboard.empty.body')}
          </Text>
        </BlockStack>
      </Box>
    </Card>
  );
}

/**
 * A card's words, found by its id. A card the catalogue has never heard of, from
 * an app for instance, keeps the words it was declared with.
 */
export function cardWords(t: Translator, widget: DashboardWidgetDto, part: 'label' | 'description'): string {
  const key = `dashboard.${widget.id}.${part}`;
  const words = t(key);
  return words === key ? (widget[part] ?? '') : words;
}

function Widget({ widget, onOpen }: { widget: DashboardWidgetDto; onOpen?: () => void }) {
  const t = useTranslate();
  const { locale } = useStoreClock();
  return (
    <Card padding="0">
      <Box padding="400">
        <BlockStack gap="200">
          <Text as="h3" variant="headingSm" tone="subdued">{cardWords(t, widget, 'label')}</Text>

          {widget.unavailable ? (
            // Saying a number could not be produced beats showing a zero that
            // reads as fact. One failing metric must not quietly become "0".
            <Text as="p" tone="critical" variant="bodySm">{t('dashboard.unavailable')}</Text>
          ) : (
            <InlineStack gap="200" blockAlign="baseline">
              <Text as="p" variant="heading2xl">{format(widget, t, locale)}</Text>
            </InlineStack>
          )}

          {widget.description ? (
            <Text as="p" tone="subdued" variant="bodySm">{cardWords(t, widget, 'description')}</Text>
          ) : null}

          {onOpen ? (
            <Box paddingBlockStart="100">
              <Text as="span" variant="bodySm">
                {/* Seven of them stand side by side, so each says what it opens. */}
                <button
                  type="button"
                  className="df-widget-link"
                  aria-label={t('kit.about', { name: t('dashboard.view'), value: cardWords(t, widget, 'label') })}
                  onClick={onOpen}
                >
                  {t('dashboard.view')}
                </button>
              </Text>
            </Box>
          ) : null}
        </BlockStack>
      </Box>
    </Card>
  );
}

function format(widget: DashboardWidgetDto, t: Translator, locale: string): string {
  const value = widget.value ?? 0;
  if (widget.format === 'percent') return new Intl.NumberFormat(locale, { style: 'percent' }).format(value);
  if (widget.format === 'duration') return t(value === 1 ? 'dashboard.day' : 'dashboard.days', { count: value });
  return new Intl.NumberFormat(locale).format(value);
}

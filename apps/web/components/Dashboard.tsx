'use client';

/**
 * Web · components/Dashboard.tsx
 * A dashboard, rendered from whatever the modules contributed.
 *
 * This file knows nothing about products, requests or stock. It knows about
 * widgets — which is the same bargain as the navigation and the settings
 * overlay, applied to the first screen a merchant sees. Enabling a module makes
 * its card appear; disabling one makes it vanish; nobody edits this file for
 * either.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import {
  Banner,
  BlockStack,
  Box,
  Card,
  InlineGrid,
  InlineStack,
  Page,
  Text,
  useTranslate,
  type Translator,
} from '@deservefirst/ui';

import type { DashboardWidgetDto } from '../lib/types';
import { useStoreClock } from './StoreTime';

export interface DashboardProps {
  readonly handle: string;
  /**
   * Home greets by name — the merchant's OWN store name, interpolated as a
   * value and never translated (**B67-003**). Absent on the other two slots,
   * which do not greet anybody.
   */
  readonly storeName?: string;
  /** Null when they could not be read, which is not a store without any. */
  readonly widgets: readonly DashboardWidgetDto[] | null;
  /**
   * The other slots are titled for what they show, as KEYS (**B82-028**).
   *
   * Two props rather than one, and separate from `storeName`, because that is
   * the defect this closes: analytics and growth were passing their SUBTITLE
   * through `storeName`, so one prop carried a merchant's record on one screen
   * and platform copy on two others. A sweep that decides what is copy from the
   * attribute's NAME cannot see that — nothing called `storeName` looks like
   * chrome — which is the whole of **B82-028**'s argument about the name axis.
   */
  readonly titleKey?: string;
  readonly subtitleKey?: string;
  /** Something true of the whole store, said above every card. */
  readonly notice?: ReactNode;
}

export function Dashboard({ handle, storeName, widgets: given, titleKey, subtitleKey, notice }: DashboardProps) {
  const router = useRouter();
  const t = useTranslate();

  const widgets = given ?? [];

  /**
   * Split by kind rather than rendered in one grid: a checklist is full width
   * and a metric is a tile, and putting a five-row card into a four-column grid
   * makes both look wrong.
   */
  const checklists = widgets.filter((widget) => widget.kind === 'checklist');
  const metrics = widgets.filter((widget) => widget.kind !== 'checklist');

  return (
    <Page
      title={titleKey ? t(titleKey) : t('page.storeHome.welcome', { name: storeName ?? handle })}
      windowTitle={titleKey ? undefined : t('nav.store.home')}
      subtitle={subtitleKey ? t(subtitleKey) : undefined}
    >
      <BlockStack gap="400">
        {notice}
        {given === null ? (
          <Banner tone="critical">{t('dashboard.failed')}</Banner>
        ) : widgets.length === 0 ? (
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
        ) : (
          <BlockStack gap="400">
            {checklists.map((widget) => (
              <SetupGuide
                key={widget.id}
                widget={widget}
                onOpen={(href) => router.push(href.replace(':handle', handle))}
              />
            ))}

            <InlineGrid columns={{ xs: 1, sm: 2, md: 3, lg: 4 }} gap="400">
            {metrics.map((widget) => (
              <Widget
                key={widget.id}
                widget={widget}
                onOpen={
                  widget.href
                    ? () => router.push(widget.href!.replace(':handle', handle))
                    : undefined
                }
              />
            ))}
            </InlineGrid>
          </BlockStack>
        )}
      </BlockStack>
    </Page>
  );
}

/**
 * The set-up guide.
 *
 * Full width and first, because that is the job it does: a merchant on day one
 * is asking what to do next, not how many drafts they have. Every step is
 * answered by the server from real state on every render — there is no
 * dismissed flag and no stored progress, so a step un-ticks itself if the thing
 * it counted goes away.
 */
function SetupGuide({
  widget,
  onOpen,
}: {
  widget: DashboardWidgetDto;
  onOpen: (href: string) => void;
}) {
  const t = useTranslate();
  const steps = widget.steps ?? [];
  const done = steps.filter((step) => step.done).length;

  // Nothing left to do is not a card worth keeping on the home screen forever.
  if (steps.length > 0 && done === steps.length) return null;

  return (
    <Card
      padding="0"
      title={t(widget.label)}
      description={widget.unavailable ? t('dashboard.unavailable') : t('setup.progress', { done, total: steps.length })}
    >
      <Box padding="400">
        <BlockStack gap="300">
          <BlockStack gap="200">
            {steps.map((step) => (
              <InlineStack key={step.id} gap="300" blockAlign="start" wrap={false}>
                {/*
                  * A drawn mark rather than an emoji or an icon font: this has
                  * to read the same on every platform, and it is the only thing
                  * on the card carrying the answer.
                  */}
                <span aria-hidden className={step.done ? 'df-step df-step--done' : 'df-step'}>
                  {step.done ? '✓' : ''}
                </span>
                <BlockStack gap="50">
                  <Text as="span" variant="bodyMd" tone={step.done ? 'subdued' : undefined}>
                    {step.href && !step.done ? (
                      <button type="button" className="df-widget-link" onClick={() => onOpen(step.href!)}>
                        {t(step.label)}
                      </button>
                    ) : (
                      t(step.label)
                    )}
                  </Text>
                  {step.description ? (
                    <Text as="span" tone="subdued" variant="bodySm">{t(step.description)}</Text>
                  ) : null}
                </BlockStack>
              </InlineStack>
            ))}
          </BlockStack>
        </BlockStack>
      </Box>
    </Card>
  );
}

/**
 * A card's words, found by its id. A card the catalogue has never heard of, from
 * an app for instance, keeps the words it was declared with.
 */
function cardWords(t: Translator, widget: DashboardWidgetDto, part: 'label' | 'description'): string {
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

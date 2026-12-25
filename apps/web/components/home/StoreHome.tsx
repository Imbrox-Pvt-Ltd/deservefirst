'use client';

/**
 * Web · components/home/StoreHome.tsx
 * The first screen of a store: what to do first, or what is going on.
 *
 * A store where nothing has happened shows the steps to begin with. Once there
 * are records or somebody waits for an answer, those come first and the steps
 * that are left go under them. Which cards there are is the modules' business:
 * this file sorts them by kind and knows no module by name.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import {
  Badge,
  Banner,
  Button,
  Card,
  Page,
  Text,
  appLink,
  isIconName,
  useTranslate,
  type IconName,
} from '@deservefirst/ui';

import type { DashboardWidgetDto } from '../../lib/types';
import { useStoreClock, useStoreTime } from '../StoreTime';
import { StartCards } from './StartCards';
import { NothingYet, WidgetGrid, cardWords } from './widgets';

/** Two rows of three. The next step moves up when one is done. */
const FIRST_STEPS = 6;
/** Under the store's own news there is one row of them. */
const LATER_STEPS = 3;

export interface StoreHomeProps {
  readonly handle: string;
  readonly storeName: string;
  /** Null when they could not be read, which is not a store without any. */
  readonly widgets: readonly DashboardWidgetDto[] | null;
  readonly notice?: ReactNode;
}

export function StoreHome({ handle, storeName, widgets: given, notice }: StoreHomeProps) {
  const t = useTranslate();
  const router = useRouter();
  const inStore = (href: string) => href.replace(':handle', handle);
  const open = (href: string) => router.push(inStore(href));

  const widgets = given ?? [];
  const of = (kind: NonNullable<DashboardWidgetDto['kind']>) =>
    widgets.filter((widget) => (widget.kind ?? 'metric') === kind);

  const lists = of('list').filter((list) => list.unavailable || (list.rows ?? []).length > 0);
  const waiting = of('waiting');
  const metrics = of('metric');
  const actions = of('action').filter((action) => action.href);
  const guides = of('checklist');
  const left = guides.flatMap((guide) => guide.steps ?? []).filter((step) => !step.done);
  const broken = guides.filter((guide) => guide.unavailable);

  const busy = lists.length > 0 || waiting.some((widget) => widget.unavailable || (widget.value ?? 0) > 0);
  const starting = !busy && left.length > 0;
  const nothing = !busy && !starting && metrics.length + actions.length + broken.length === 0;

  return (
    <Page windowTitle={t('nav.store.home')}>
      <div className="df-home">
        <div className="df-home__hello">
          <Text as="h1" variant="headingXl">{t('page.storeHome.welcome', { name: storeName })}</Text>
          {given && !nothing ? (
            <Text as="p" variant="headingXl">{t(starting ? 'home.start' : 'home.news')}</Text>
          ) : null}
          {!starting && actions.length > 0 ? (
            <div className="df-home__actions" role="group" aria-label={t('home.actions')}>
              {actions.map((action) => (
                <Button
                  key={action.id}
                  icon={glyph(action.icon ?? undefined)}
                  url={inStore(action.href!)}
                  external={action.external}
                  onClick={() => open(action.href!)}
                >
                  {cardWords(t, action, 'label')}
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="df-home__notice">{notice}</div>
        {given === null ? <Banner tone="critical">{t('dashboard.failed')}</Banner> : null}
        {given && nothing ? <NothingYet /> : null}
        {starting ? <StartCards steps={left.slice(0, FIRST_STEPS)} heading="h2" onOpen={open} /> : null}

        {busy ? (
          <div className={`df-home__news${waiting.length > 0 && lists.length > 0 ? ' df-home__news--two' : ''}`}>
            {lists.length > 0 ? (
              <div className="df-home__column">
                {lists.map((list) => <RecordCard key={list.id} list={list} inStore={inStore} onOpen={open} />)}
              </div>
            ) : null}
            {waiting.length > 0 ? <WaitingCard widgets={waiting} inStore={inStore} onOpen={open} /> : null}
          </div>
        ) : null}

        {metrics.length > 0 ? <WidgetGrid widgets={metrics} onOpen={open} /> : null}

        {busy && left.length > 0 ? (
          <section className="df-home__left">
            <Text as="h2" variant="headingMd">{t('home.left')}</Text>
            <StartCards steps={left.slice(0, LATER_STEPS)} heading="h3" onOpen={open} />
          </section>
        ) : null}

        {broken.map((guide) => (
          <Card key={guide.id} title={t(guide.label)}>
            <Text as="p" tone="subdued">{t('dashboard.unavailable')}</Text>
          </Card>
        ))}
      </div>
    </Page>
  );
}

/** A glyph the kit does not have is no glyph. */
const glyph = (name: string | undefined): IconName | undefined => (isIconName(name) ? name : undefined);

interface CardProps {
  readonly inStore: (href: string) => string;
  readonly onOpen: (href: string) => void;
}

/** The records worked on last, each with its state, its day and the way to it. */
function RecordCard({ list, inStore, onOpen }: CardProps & { list: DashboardWidgetDto }) {
  const t = useTranslate();
  const when = useStoreTime();
  const name = cardWords(t, list, 'label');
  return (
    <Card
      padding="0"
      title={name}
      actions={
        list.href ? (
          <Button
            variant="tertiary"
            size="slim"
            url={inStore(list.href)}
            onClick={() => onOpen(list.href!)}
            accessibilityLabel={t('kit.about', { name: t('home.all'), value: name })}
          >
            {t('home.all')}
          </Button>
        ) : undefined
      }
    >
      {list.unavailable ? (
        <div className="df-home__lines"><p className="df-home__line df-home__line--quiet">{t('dashboard.unavailable')}</p></div>
      ) : (
        <ul className="df-home__lines">
          {(list.rows ?? []).map((row) => (
            <li key={row.id}>
              <a className="df-home__line" {...appLink(inStore(row.href), () => onOpen(row.href))}>
                <span className="df-home__name" title={row.title}>{row.title}</span>
                {row.status ? <Badge tone={row.status.tone}>{t(row.status.label)}</Badge> : null}
                <span className="df-home__when">{when(row.at)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What asks for somebody, with how many. Nothing left to do is said, not shown as zeros. */
function WaitingCard({ widgets, inStore, onOpen }: CardProps & { widgets: readonly DashboardWidgetDto[] }) {
  const t = useTranslate();
  const { locale } = useStoreClock();
  const shown = widgets.filter((widget) => widget.unavailable || (widget.value ?? 0) > 0);
  return (
    <Card padding="0" title={t('home.waiting')}>
      {shown.length === 0 ? (
        <div className="df-home__lines"><p className="df-home__line df-home__line--quiet">{t('home.waiting.none')}</p></div>
      ) : (
        <ul className="df-home__lines">
          {shown.map((widget) => (
            <li key={widget.id}>
              <a className="df-home__line" {...appLink(inStore(widget.href ?? ''), () => onOpen(widget.href ?? ''))}>
                <span className="df-home__name">{cardWords(t, widget, 'label')}</span>
                {widget.unavailable ? (
                  <Text as="span" tone="subdued" variant="bodySm">{t('home.uncounted')}</Text>
                ) : (
                  <Badge tone="attention">{new Intl.NumberFormat(locale).format(widget.value ?? 0)}</Badge>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

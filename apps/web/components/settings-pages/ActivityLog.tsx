'use client';

/**
 * Web · components/settings-pages/ActivityLog.tsx
 * The store's activity log: who did what to which record, newest first.
 *
 * A line gives the names of the fields that changed and never their values.
 * What it is narrowed by and the place in it are in the address, so the way
 * back in the browser leads to the lines somebody came from. Layer: web.
 */

import { settingsPaths, type ActivityEntry, type ActivityKind } from '@deservefirst/contracts';
import {
  Banner, Card, EmptyState, IndexFilters, IndexTable, Link, Pagination, Text, useTranslate, type Translator,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';

import { activityHref, logAddress, type SettingsPage } from '../../lib/settings-pages';
import { useStoreTime } from '../StoreTime';

const UNKNOWN = '—';
const SHOWN_FIELDS = 4;

/** The field's label where it has one, or its name as an app would read it. */
function fieldWord(t: Translator, field: string): string {
  const key = `settings.activity.field.${field}`;
  const word = t(key);
  return word === key ? field : word;
}

export function ActivityLog({ handle, page, onGo }: {
  readonly handle: string;
  readonly page: Extract<SettingsPage, { kind: 'audit' }>;
  onGo(href: string): void;
}) {
  const t = useTranslate();
  const time = useStoreTime();
  const router = useRouter();
  const { log: { entries, kinds, newer, older }, only, exportFailed } = page;
  const kindWord = (kind: ActivityKind) => t(`settings.activity.kind.${kind}`);
  const narrow = (kind: ActivityKind | null) => router.push(logAddress(handle, { only: kind }));

  const changes = ({ changed }: ActivityEntry) => {
    const words = changed.slice(0, SHOWN_FIELDS).map((field) => fieldWord(t, field)).join(', ');
    const more = changed.length - SHOWN_FIELDS;
    return more > 0 ? t('settings.activity.more', { fields: words, count: more }) : words || UNKNOWN;
  };

  return (
    <>
      {exportFailed ? (
        <div role="alert">
          <Banner tone="critical" title={t('settings.activity.exportFailed')}>
            <Text as="p">{t('settings.activity.exportFailed.help')}</Text>
          </Banner>
        </div>
      ) : null}
      <Text as="p" tone="subdued">{t('settings.activity.lead')}</Text>
      <Card padding="0">
        <IndexFilters
          queryPlaceholder={t('settings.activity.filter')}
          appliedFilters={only ? [{
            key: 'kind', label: t('settings.activity.only', { kind: kindWord(only) }), choiceKey: 'kind', value: only,
            onRemove: () => narrow(null),
          }] : []}
          onClearAll={() => narrow(null)}
          filterChoices={[{
            key: 'kind',
            label: t('settings.activity.column.resource'),
            options: kinds.map((kind) => ({ value: kind, label: kindWord(kind) })),
            onSelect: (kind) => narrow(kind as ActivityKind),
          }]}
        />
        <IndexTable
          resourceName={{ singular: t('settings.activity.entry'), plural: t('settings.activity.entries') }}
          itemCount={entries.length}
          selectable={false}
          headings={[
            { title: t('settings.activity.column.date') },
            { title: t('settings.activity.column.actor') },
            { title: t('settings.activity.column.actorType') },
            { title: t('settings.activity.column.action') },
            { title: t('settings.activity.column.resource'), grows: true },
            { title: t('settings.activity.column.changes') },
          ]}
          emptyState={
            <EmptyState
              heading={t(only ? 'settings.activity.none' : 'settings.activity.empty')}
              description={t(only ? 'settings.activity.none.help' : 'settings.activity.empty.help')}
            />
          }
        >
          {entries.map((entry, index) => {
            const href = activityHref(handle, entry.resource);
            const kind = kindWord(entry.resource.kind);
            const title = entry.resource.title ?? kind;
            return (
              <IndexTable.Row id={entry.id} key={entry.id} position={index}>
                <IndexTable.Cell asHeader>{time(entry.at, { withTime: true })}</IndexTable.Cell>
                <IndexTable.Cell>{entry.actor ?? UNKNOWN}</IndexTable.Cell>
                <IndexTable.Cell>{t(`settings.activity.actor.${entry.actorType}`)}</IndexTable.Cell>
                <IndexTable.Cell>{t(`settings.activity.action.${entry.action}`)}</IndexTable.Cell>
                <IndexTable.Cell>
                  {href ? <Link url={href} removeUnderline>{title}</Link> : <Text as="span" breakWord>{title}</Text>}
                  {title === kind ? null : <Text as="p" tone="subdued" variant="bodySm">{kind}</Text>}
                </IndexTable.Cell>
                <IndexTable.Cell><Text as="span" breakWord>{changes(entry)}</Text></IndexTable.Cell>
              </IndexTable.Row>
            );
          })}
        </IndexTable>
      </Card>
      {newer || older ? (
        <Pagination
          hasPrevious={newer !== null}
          hasNext={older !== null}
          onPrevious={() => onGo(logAddress(handle, { only, before: newer! }))}
          onNext={() => onGo(logAddress(handle, { only, after: older! }))}
        />
      ) : null}
      {entries.length === 0 && !newer && !older && !only ? null : (
        <Text as="p" tone="subdued" variant="bodySm">
          {t('settings.activity.note')} <Link url={settingsPaths.users(handle)}>{t('settings.activity.note.users')}</Link>
        </Text>
      )}
    </>
  );
}

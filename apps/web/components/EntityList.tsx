'use client';

/**
 * Web · components/EntityList.tsx
 * One list screen for every entity, driven by the resource definition's declared
 * columns (§13.2). Products, collections and customers all render through this;
 * none of them has a list component of its own.
 *
 * If adding an entity required copying this file, the "one resource definition →
 * every surface" claim would be marketing rather than architecture.
 * Layer: web.
 */

import { Badge, BlockStack, Button, Text } from '@deservefirst/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';

import type { Connection, FilterToken, SavedView } from '@deservefirst/contracts';
import {
  enumLabel,
  listIsNarrowed,
  ListScreen,
  useListState,
  useTranslate,
  type BulkAction,
  type ListColumn,
  type PageAction,
  type Translator,
  type ViewActions,
} from '@deservefirst/ui';

import { formatMoney, type MoneyDto } from '../lib/types';

/**
 * A facet the resource declares as filterable, and the values it accepts.
 *
 * Declared beside the columns and for the same reason: the list screen should
 * not know that customers have an account status any more than it knows they
 * have a name. §3.10 requires facet filters where the reference has them, and
 * putting them HERE rather than in a per-entity component means every list
 * built on this file gets the chrome instead of one list getting it twice.
 */
export interface DeclaredFilter {
  readonly field: string;
  readonly label: string;
  readonly options: readonly { readonly label: string; readonly value: string }[];
}

/** A column as the resource declares it, before it knows how to render. */
export interface DeclaredColumn {
  readonly field: string;
  readonly label: string;
  readonly defaultVisible: boolean;
  /** Offers the heading as a sort. Only where the resource declares it sortable. */
  readonly sortable?: boolean;
}

/**
 * A facet value's label, from what the screen declared.
 *
 * The declared options carry the i18n key for each value, so a live facet is
 * matched back to its declaration by VALUE. A value the screen never declared —
 * a status added to the resource since — falls back to the raw value, which is
 * a visible identifier rather than a blank row. The same argument
 * `createTranslator` makes for returning the key it was given.
 */
function labelFor(
  filter: DeclaredFilter,
  value: string,
  t: (key: string) => string,
): string {
  const declared = filter.options.find((option) => option.value === value);
  return declared ? t(declared.label) : value;
}

export interface EntityListProps<T extends { id: string }> {
  readonly title: string;
  readonly handle: string;
  readonly urlSegment: string;
  /**
   * What one of these is called, and what many are — as KEYS (**B82-029**).
   *
   * Resolved in ONE place below and used everywhere, which is the thing that
   * was wrong here. `ListScreen` was handed `t(resourceName.plural)` and the
   * empty state below interpolated the RAW prop into « Pas encore de
   * {plural}. », so the two disagreed about what this list is called: the
   * header said « bons de commande » and the empty state said `purchase
   * orders`. A `{param}` must not carry platform-written English
   * (**B58-005**), and once routes started passing keys the same line would
   * have put a raw key in front of a merchant, which is worse.
   */
  readonly resourceName: { singular: string; plural: string };
  readonly columns: readonly DeclaredColumn[];
  readonly connection: Connection<T>;
  readonly views: readonly SavedView[];
  readonly createLabel?: string;
  /**
   * Actions beside the primary one — a label and where it goes (**B55-005**).
   *
   * `ListScreen` has taken these since it was written and `EntityList` never
   * passed any, so no list on this platform has ever had one. Blog posts needs
   * exactly this: "Manage blogs" belongs ON the posts screen, because the
   * captured nav has no Blogs entry and inventing one would be drift —
   * `blogResource` says so, and this is how the reference reaches it.
   */
  readonly secondaryActions?: readonly {
    readonly label: string;
    /** Where it leads, under the store. Or `onAction`, for one that stays here. */
    readonly href?: string;
    onAction?(): void;
    /** A file rather than a screen: the browser fetches it, once, and stays here. */
    readonly download?: boolean;
  }[];
  /** False where a row has no screen of its own, so it leads nowhere. */
  readonly rowsOpen?: boolean;
  /** The part of a row's screens it opens, such as `entries`. Absent opens the row itself. */
  readonly rowPart?: string;
  /** The list this one is under. Its words are a key or a name somebody typed. */
  readonly backAction?: { readonly label: string; readonly url: string };
  /** Per-entity overrides for fields that need more than a default renderer. */
  readonly renderers?: Readonly<Record<string, (row: T) => ReactNode>>;
  /** What a selection can do. Absent means no selection column at all. */
  readonly bulkActions?: readonly BulkAction[];
  /** Facet choosers for this entity — §3.10. Empty means search and tabs only. */
  readonly filters?: readonly DeclaredFilter[];
  /**
   * The store's live filter values, keyed by field (**B40-008**).
   *
   * Optional: a screen that has not been migrated keeps its declared options,
   * and a screen whose facets call failed does too. Absent and empty are the
   * same thing here.
   */
  readonly facets?: Record<string, readonly string[]>;
  /**
   * Which catalogue vocabulary each enum column speaks, by field (**B82-019**).
   *
   * `{ state: 'customers.status', emailConsent: 'customers.consent' }`. Per
   * FIELD rather than per list because one list can carry two: the customers
   * list has an account status AND an email-subscription state, and they are
   * different words. Per LIST rather than one shared `status.*` because French
   * agrees with the noun, not with the English (**B77-002**).
   *
   * A field with no entry renders exactly as it did before, so this is
   * additive: an unmigrated list is unchanged, and migrating one is one line
   * in its route.
   *
   * Only for PLATFORM enums. A metaobject definition's `type` column is a
   * handle the merchant typed and deliberately has no entry here — it must read
   * identically in every locale (**B67-003**).
   */
  readonly statusNamespaces?: Readonly<Record<string, string>>;
  /** The first cell is the link to its row, though other cells are drawn here. */
  readonly rowsLink?: boolean;
  /** See `ListScreen`. */
  readonly tools?: ReactNode;
  readonly filterLabel?: (filter: FilterToken) => string | null;
  /** Lets a person keep views of their own. See `ListScreen`. */
  readonly viewActions?: ViewActions;
  /** Behind "More actions" in the header. Its words are already translated. */
  readonly moreActions?: readonly PageAction[];
}

/**
 * Which status strings render as a pill, and in what tone.
 *
 * A value missing from this map falls through to plain text — which is how one
 * column ended up with two treatments: a page's `draft` drew a badge and its
 * `published` drew bare text, in the same Visibility column, one row apart.
 * Every status a list can actually show belongs here, so the column reads as
 * one thing.
 */
const STATUS_TONE: Record<string, 'success' | 'info' | 'attention' | undefined> = {
  active: 'success',
  published: 'success',
  subscribed: 'success',
  accepted: 'success',
  draft: 'info',
  invited: 'info',
  quoted: 'info',
  pending: 'attention',
  submitted: 'attention',
  archived: undefined,
  disabled: undefined,
  declined: undefined,
  'not-subscribed': undefined,
  unknown: undefined,
};

/**
 * The default renderer, chosen from the value's own shape. It handles the four
 * cases that cover almost every column — status-like strings, money, booleans
 * and plain values — so a resource only supplies a renderer when it genuinely
 * needs one.
 *
 * **B82-019, and this function is where most of that gap actually lived.**
 *
 * It used to render `` <Badge>{text.replace(/-/g, ' ')}</Badge> `` — the WIRE's
 * own word, with its hyphen swapped for a space so `not-subscribed` read as
 * English. On a French seat the collections list said `manual` / `automated`,
 * requests said `declined` / `accepted` / `quoted` / `submitted`, customers
 * said `disabled` / `active` / `invited`, and messages said `spam` / `replied`
 * / `read` / `new`. Four screens the register did not name, all of them through
 * this one line, because "products, collections and customers all render
 * through this".
 *
 * The de-hyphenation is the tell. It is a cosmetic that only works in English
 * and cannot survive translation: there is nothing to swap a hyphen for in a
 * language that spells the state differently.
 *
 * `namespace` rather than a shared `status.*` family, because French agrees
 * with its own noun (**B77-002**): `active` is `Actif` for a `point de
 * terminaison` and `Active` for a `boutique`, and one shared key would be wrong
 * half the time. The list says which vocabulary its column speaks.
 *
 * With no namespace it falls back to exactly the old behaviour, so a list that
 * has not been migrated keeps working and migrating one is adding a line to the
 * route — the same bargain `t(column.label)` already makes above.
 */
function renderValue(value: unknown, t: Translator, namespace?: string): ReactNode {
  if (value === null || value === undefined || value === '') return '—';

  if (typeof value === 'object' && value !== null && 'amount' in value && 'currency' in value) {
    return formatMoney(value as MoneyDto);
  }

  if (typeof value === 'boolean') return value ? t('common.yes') : t('common.no');

  const text = String(value);
  if (Object.prototype.hasOwnProperty.call(STATUS_TONE, text)) {
    return (
      <Badge tone={STATUS_TONE[text]}>
        {namespace ? enumLabel(t, namespace, text) : text.replace(/-/g, ' ')}
      </Badge>
    );
  }

  /**
   * A value the tone map has never heard of is still a status when the column
   * declares a vocabulary.
   *
   * `manual`, `automated`, `ordered`, `received` and `in-transit` are all
   * absent from `STATUS_TONE`, so they fell past the badge branch entirely and
   * were printed as bare text — which is why the collections list said
   * `manual`. Tone and translation are two questions and this answers the
   * second one whether or not the first has an answer.
   */
  if (namespace) {
    const label = enumLabel(t, namespace, text);
    if (label !== text) return label;
  }

  return text;
}

export function EntityList<T extends { id: string }>({
  title,
  handle,
  urlSegment,
  resourceName,
  columns,
  connection,
  views,
  createLabel,
  secondaryActions,
  renderers = {},
  bulkActions,
  filters = [],
  facets,
  statusNamespaces = {},
  rowsOpen = true,
  rowPart,
  backAction,
  rowsLink = false,
  tools,
  filterLabel,
  viewActions,
  moreActions,
}: EntityListProps<T>) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, options) =>
      options.replace ? router.replace(url, { scroll: false }) : router.push(url),
  }, views);

  const listColumns = useMemo<ListColumn<T>[]>(
    () =>
      columns.map((column) => ({
        id: column.field,
        sortable: column.sortable,
        /**
         * Run through the translator, like the view tabs in `ListScreen`.
         *
         * `t()` returns anything it does not recognise unchanged, so a list
         * whose route still passes English keeps working exactly as it did —
         * and migrating one becomes swapping its strings for keys in the route,
         * with no change here.
         */
        title: t(column.label),
        render: (row) => {
          const custom = renderers[column.field];
          if (custom) return custom(row);
          return renderValue(
            (row as Record<string, unknown>)[column.field],
            t,
            statusNamespaces[column.field],
          );
        },
      })),
    [columns, renderers, statusNamespaces, t],
  );

  /**
   * The declared facets, bound to the URL.
   *
   * The chooser only writes a token; reading it back is the list engine's job,
   * which is why nothing here holds filter state. Choosing a value a resource
   * does not declare filterable now produces a named 422 rather than an empty
   * list (B17-010), so a wrong entry here fails loudly instead of quietly.
   */
  const filterChoices = useMemo(
    () =>
      filters
        .map((filter) => {
          /**
           * The store's own values when the resource offers them (**B40-008**).
           *
           * A declared `options` array is the same set the resource already
           * declares as `values`, typed a second time — nothing keeps the two
           * in step, which is B28-STD-001's shape in the UI layer. When
           * `/facets` answers for this field, its values win and the declared
           * list becomes the fallback for a screen that has not been migrated
           * or a call that failed.
           *
           * Labels stay the screen's business. A facet returns `draft`; only
           * the screen knows it should read "Drafts", and only it knows the key.
           */
          const live = facets?.[filter.field];
          const options = live
            ? live.map((value) => ({
                value,
                label: labelFor(filter, value, t),
              }))
            : filter.options.map((option) => ({ ...option, label: t(option.label) }));

          return {
            key: filter.field,
            label: t(filter.label),
            options,
            onSelect: (value: string) =>
              state.setFilter({ field: filter.field, operator: ':', value }),
          };
        })
        // A facet the store has no values for is not shown at all: an open
        // dropdown with nothing in it reads as broken.
        .filter((choice) => choice.options.length > 0),
    [facets, filters, state, t],
  );

  /** Whether the merchant narrowed the list themselves — a search counts. */
  const typed = state.narrowed;
  /** A tab narrows it too: an empty "Hidden" tab is not an empty store. */
  const filtered = listIsNarrowed(state.query, views);

  const base = `/store/${handle}/${urlSegment}`;
  const rowPath = ({ id }: T) => `${base}/${id}${rowPart ? `/${rowPart}` : ''}`;

  /**
   * Resolved once, read three times (**B82-029**).
   *
   * The header, the search field and the empty state all name this resource,
   * and before this they did not all name it the same way: two went through
   * `t()` and the third interpolated the prop. One binding is what makes that
   * unrepresentable.
   */
  const named = { singular: t(resourceName.singular), plural: t(resourceName.plural) };

  return (
    <ListScreen<T>
      title={t(title)}
      resourceName={named}
      connection={connection}
      columns={listColumns}
      views={views}
      state={state}
      filterChoices={filterChoices}
      tools={tools}
      viewActions={viewActions}
      moreActions={moreActions}
      filterLabel={filterLabel}
      backAction={backAction ? { content: t(backAction.label), url: backAction.url } : undefined}
      primaryAction={
        createLabel ? { label: t(createLabel), onAction: () => router.push(`${base}/new`) } : undefined
      }
      secondaryActions={(secondaryActions ?? []).map((action) => ({
        label: t(action.label),
        onAction: () => {
          if (action.onAction) return action.onAction();
          const to = `/store/${handle}/${action.href}`;
          if (action.download) window.location.assign(to);
          else router.push(to);
        },
      }))}
      bulkActions={bulkActions}
      /**
       * No bulk actions of its own, because none of them existed.
       *
       * Export, Bulk edit and Delete each wrote a value into the URL that
       * nothing read, so all three changed the address bar and did nothing
       * else. Nor is there anything to wire them to: no route serves CSV,
       * `/store/{handle}/bulk/{entity}` has no screen, and NOT ONE of the
       * twelve collections this component serves has a DELETE handler — the
       * composed route table declares them, but modules mount their own
       * controllers and none implements it.
       *
       * Removed rather than disabled: a button that does nothing is a worse
       * promise than no button. Each comes back the day its backend does.
       */
      {...(rowsOpen
        ? {
            // A screen that draws its own cells puts its own link in one, and a
            // link inside a link is two answers to one click.
            rowHref: !rowsLink && columns.some((column) => renderers[column.field])
              ? undefined
              : rowPath,
            onRowClick: (row: T) => router.push(rowPath(row)),
          }
        : {})}
      emptyState={
        /**
         * "None yet" and "none match" are different answers (§3.3.1).
         *
         * This said "No customers match this view yet" to a shop with no
         * customers at all, which reads as a filter problem and sends somebody
         * looking for the filter they did not set. With a filter applied the
         * opposite mistake is worse: "you have no customers" to a merchant with
         * four of them, none of whom are declined.
         */
        filtered ? (
          <BlockStack gap="200">
            <Text as="p" tone="subdued">
              {t('list.empty.filtered', { plural: named.plural })}
            </Text>
            <div>
              <Button size="slim" onClick={() => state.selectView(typed ? state.query.savedViewId : null)}>
                {t('list.filters.clear')}
              </Button>
            </div>
          </BlockStack>
        ) : (
          <Text as="p" tone="subdued">
            {t('list.empty', { plural: named.plural })}
          </Text>
        )
      }
    />
  );
}

/**
 * Core · activity/activity.controller.ts
 * The store's activity log, a page at a time or as a file.
 *
 * Whoever may see the store's settings may open it, and finds in it only the
 * records they may read: the history of a customer says something about them,
 * and takes the right to see customers.
 * Layer: core.
 */

import { isActivityKind, type ActivityEntry, type RequestContext, type StoreId } from '@deservefirst/contracts';

import { csvCell } from '../entity-toolkit';
import { FileResult, controller, type ModuleController, type RouteRequest } from '../http/controller';
import { withRequestContext } from '../tenant-context';
import type { ActivityLog, ActivitySource } from './activity-log';

export interface GuardedSource extends ActivitySource {
  readonly permission: string;
  readonly moduleId: string;
}

export interface ActivityServices {
  readonly log: ActivityLog;
  readonly sources: readonly GuardedSource[];
  /** The modules this store has on. */
  availableModules(storeId: StoreId): Promise<ReadonlySet<string>>;
}

const PAGE = 50;
const FILE_PAGE = 200;

const HEADINGS = {
  en: ['Date (UTC)', 'Actor', 'Actor type', 'Action', 'Resource', 'Name', 'Changes'],
  fr: ['Date (UTC)', 'Auteur', 'Type d’auteur', 'Action', 'Ressource', 'Nom', 'Modifications'],
} as const;

export function activityController(services: ActivityServices): ModuleController {
  const sourcesFor = async (context: RequestContext) => {
    const available = await services.availableModules(context.storeId as StoreId);
    return services.sources.filter(
      ({ permission, moduleId }) => context.permissions.includes(permission) && available.has(moduleId),
    );
  };
  const kindIn = (request: RouteRequest) => {
    const asked = request.query.get('kind');
    if (asked === null || asked === '') return undefined;
    if (isActivityKind(asked)) return asked;
    throw Object.assign(new Error('No history is kept of that.'), {
      status: 422, code: 'validation_failed', pointer: 'kind', reason: 'activity.error.kind',
    });
  };

  return controller('platform', [
    {
      method: 'GET',
      path: '/activity',
      permission: 'store.settings.read',
      handle: async (request) =>
        services.log.page({
          sources: await sourcesFor(request.context),
          kind: kindIn(request),
          after: request.query.get('after') ?? undefined,
          before: request.query.get('before') ?? undefined,
          limit: PAGE,
        }),
    },
    {
      /** The whole log, read a part at a time while it is being sent. */
      method: 'GET',
      path: '/activity.csv',
      permission: 'store.settings.read',
      handle: async (request) => {
        const sources = await sourcesFor(request.context);
        const kind = kindIn(request);
        const headings = HEADINGS[request.query.get('language') === 'fr' ? 'fr' : 'en'];
        return new FileResult('text/csv; charset=utf-8', 'activity.csv', lines());

        async function* lines(): AsyncGenerator<string> {
          // The mark tells a spreadsheet the file is UTF-8.
          yield `\uFEFF${headings.map(csvCell).join(',')}\r\n`;
          for (let after: string | undefined; ; ) {
            // The request's own scope has ended by the time the later parts are read.
            const { entries, older } = await withRequestContext(request.context, () =>
              services.log.page({ sources, kind, after, limit: FILE_PAGE }),
            );
            if (entries.length > 0) yield entries.map(lineOf).join('');
            if (older === null) return;
            after = older;
          }
        }
      },
    },
  ]);
}

const lineOf = ({ at, actor, actorType, action, resource, changed }: ActivityEntry): string =>
  `${[at, actor ?? '', actorType, action, resource.kind, resource.title ?? '', changed.join(' ')].map(csvCell).join(',')}\r\n`;

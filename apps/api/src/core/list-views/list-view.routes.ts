/**
 * Core · list-views/list-view.routes.ts
 * The saved views of a list, as addresses the list's own module mounts.
 *
 * Mounted by the module, so that a module switched off takes its views along,
 * and under the right to read the list: whoever may look at it may keep how
 * they looked at it, for themselves. The views every list opens with belong to
 * the screen and are not here, so nobody can rename or delete those.
 * Layer: core/api.
 */

import type { OwnListView } from '@deservefirst/contracts';

import type { RouteDefinition, RouteRequest } from '../http/controller';
import { isDuplicateKey } from '../entity-toolkit/named-write';
import { MAX_VIEWS, ListViewError, askedFrom, orderFrom, stillKnown, viewName, type ViewList } from './list-view';
import type { SqlListViews, StoredView, ViewOwner } from './sql-list-views';

export interface ListViewRoutes {
  /** Below `/views/`, and may name a part of the address: `entries/:typeId`. */
  readonly path: string;
  /** The right to read the list itself. */
  readonly permission: string;
  /** The entity its rows are, for the screen. */
  readonly entity: string;
  readonly views: SqlListViews;
  /** Asked per request: what a list knows can depend on the store's own fields. */
  list(request: RouteRequest): ViewList | Promise<ViewList>;
}

const gone = () => new ListViewError('That view no longer exists.', 'view.error.missing', 404, 'not_found');
const moved = () => new ListViewError('This view was changed somewhere else. Reload, then try again.', 'view.error.conflict', 409, 'conflict');

async function named<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    throw new ListViewError('You already have a view with that name.', 'view.error.name.taken', 409, 'conflict');
  }
}

export function listViewRoutes({ path, permission, entity, views, list }: ListViewRoutes): readonly RouteDefinition[] {
  const base = `/views/${path}`;

  const asked = async (request: RouteRequest): Promise<{ owner: ViewOwner; known: ViewList }> => {
    const { userId } = request.context;
    // An app acts for a store and has no tabs of its own.
    if (!userId || request.context.actorType === 'app') {
      throw new ListViewError('Saved views belong to a person.', 'view.error.person', 403, 'forbidden');
    }
    const known = await list(request);
    return { owner: { userId, list: known.key }, known };
  };
  const existing = async (owner: ViewOwner, request: RouteRequest): Promise<StoredView> => {
    const view = await views.find(owner, String(request.params.viewId));
    if (!view) throw gone();
    return view;
  };
  const shown = (known: ViewList, view: StoredView, position: number): OwnListView => ({
    id: view.id, entity, name: view.name, columns: [], shared: false, position, version: view.version, ...stillKnown(known, view),
  });
  const add = async (owner: ViewOwner, known: ViewList, name: string, content: Pick<StoredView, 'text' | 'filters' | 'sort'>) => {
    const { length } = await views.all(owner);
    if (length >= MAX_VIEWS) {
      throw new ListViewError(`You can keep ${MAX_VIEWS} views of a list. Delete one first.`, 'view.error.tooMany', 422, 'validation_failed', { count: MAX_VIEWS });
    }
    return shown(known, await named(() => views.insert(owner, name, content)), length);
  };

  return [
    {
      method: 'GET',
      path: base,
      permission,
      handle: async (request) => {
        const { owner, known } = await asked(request);
        return { views: (await views.all(owner)).map((view, index) => shown(known, view, index)), max: MAX_VIEWS };
      },
    },
    {
      method: 'POST',
      path: base,
      permission,
      status: 201,
      handle: async (request) => {
        const { owner, known } = await asked(request);
        const { name, query, order } = request.body;
        return add(owner, known, viewName(name), { ...askedFrom(known, query), sort: orderFrom(known, order) });
      },
    },
    {
      method: 'POST',
      path: `${base}/:viewId/duplicate`,
      permission,
      status: 201,
      handle: async (request) => {
        const { owner, known } = await asked(request);
        const { text, filters, sort } = await existing(owner, request);
        return add(owner, known, viewName(request.body.name), { text, filters, sort });
      },
    },
    {
      method: 'PATCH',
      path: `${base}/:viewId`,
      permission,
      handle: async (request) => {
        const { owner, known } = await asked(request);
        const view = await existing(owner, request);
        const { name, query, order, version } = request.body;
        if (version !== undefined && Number(version) !== view.version) throw moved();
        const next: StoredView = {
          ...view,
          ...(name === undefined ? {} : { name: viewName(name) }),
          ...(query === undefined ? {} : askedFrom(known, query)),
          ...(order === undefined ? {} : { sort: orderFrom(known, order) }),
          version: view.version + 1,
        };
        if (!(await named(() => views.change(owner, next, view.version)))) throw moved();
        const position = (await views.all(owner)).findIndex(({ id }) => id === view.id);
        return shown(known, next, Math.max(0, position));
      },
    },
    {
      method: 'DELETE',
      path: `${base}/:viewId`,
      permission,
      handle: async (request) => {
        const { owner } = await asked(request);
        if (!(await views.remove(owner, String(request.params.viewId)))) throw gone();
        return { deleted: true };
      },
    },
  ];
}

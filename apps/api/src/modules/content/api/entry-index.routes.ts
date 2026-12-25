/**
 * Content · api/entry-index.routes.ts
 * What a list can be narrowed by, and one change to many records at once.
 * Layer: api.
 */

import {
  CONTENT_KINDS,
  RICH_TEXT_REQUEST_BYTES,
  canSortBy,
  operatorsFor,
  type ListedFieldOwner,
} from '@deservefirst/contracts';

import type { RouteDefinition, RouteRequest } from '../../../core/http/controller';
import { BULK_EDITS, BULK_EDIT_KINDS, bulkEdit, type BulkEdit } from '../application';
import { permissionMissing } from '../application/blog-post-service';
import { ContentInvariantError } from '../domain';
import { actorOf, entryActorOf } from './blog.routes';
import type { ContentServices } from './content.controller';

const oneOf = <T extends string>(allowed: readonly T[], value: unknown, field: string): T => {
  const known = allowed.find((name) => name === value);
  if (!known) {
    throw new ContentInvariantError(field, `must be one of ${allowed.join(', ')}`, 'content.error.bulkAction');
  }
  return known;
};

/** The version is what each was seen at, so nobody changes one that has moved on since. */
function itemsFrom(sent: unknown): BulkEdit['items'] {
  if (!Array.isArray(sent)) throw new ContentInvariantError('items', 'must be a list', 'content.list.invalid');
  return sent.map((item: unknown) => {
    const { id, version } = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || id === '' || !Number.isInteger(version)) {
      throw new ContentInvariantError('items', 'each needs an id and a version', 'content.list.invalid');
    }
    return { id, version: version as number };
  });
}

/**
 * The routes here ask for the right to entries, which is the narrower one: the
 * right to content gives it too. Posts, pages and blogs need that wider one.
 */
function assertHolds(request: RouteRequest, permission: 'content.read' | 'content.manage'): void {
  if (!request.context.permissions.includes(permission)) throw permissionMissing(permission);
}

export function entryIndexRoutes(services: ContentServices): readonly RouteDefinition[] {
  return [
    {
      /** `article`, `page`, `blog`, or a content type's id. */
      method: 'GET',
      path: '/field-lists/:scope',
      permission: 'content.entries.read',
      handle: async (request) => {
        const scope = request.params.scope!;
        const owner = CONTENT_KINDS.find((known): known is ListedFieldOwner => known === scope && known !== 'entry');
        if (owner) assertHolds(request, 'content.read');
        else await services.metaobjects.getDefinition(scope);
        const state = await services.fieldLists.state(owner ? { kind: owner } : { kind: 'entry', typeId: scope });
        return {
          ready: state.ready,
          done: state.done,
          total: state.total,
          repeated: state.repeated,
          fields: state.fields
            .filter((field) => field.filterable)
            .map(({ token, name, type }) => ({ token, name, type, sortable: canSortBy(type), operators: operatorsFor(type) })),
        };
      },
    },
    {
      method: 'POST',
      path: '/bulk-edits',
      permission: 'content.entries.manage',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      handle: async (request) => {
        const { action, items, field, value } = request.body;
        const kind = oneOf(BULK_EDIT_KINDS, request.body.kind, 'kind');
        if (kind !== 'entry') assertHolds(request, 'content.manage');
        return bulkEdit(
          services,
          {
            kind,
            action: oneOf(BULK_EDITS, action, 'action'),
            items: itemsFrom(items),
            ...(typeof field === 'string' ? { field } : {}),
            value,
          },
          kind === 'entry' ? entryActorOf(request) : actorOf(request),
        );
      },
    },
  ];
}

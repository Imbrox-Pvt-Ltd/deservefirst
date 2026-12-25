/**
 * Content · api/custom-field.routes.ts
 * The fields a store defines for its posts, pages, blogs and the shop itself.
 *
 * Reading them needs no more than reading content does, because the editors
 * show them to everybody who opens one. Changing them is the content-type
 * permission: a field is structure, and structure outlives the post it was
 * thought of for. Changing what readers have of one takes the right to publish
 * as well, which the service asks of the records that fill it.
 * Layer: api.
 */

import {
  type CustomFieldType,
  DEFAULT_FIELD_NAMESPACE,
  fieldKeyFrom,
  FIELD_OWNERS,
  isFieldOwner,
  type FieldOwner,
} from '@deservefirst/contracts';

import { publishRight } from '../../../core/entity-toolkit';
import type { RouteDefinition, RouteRequest } from '../../../core/http/controller';
import type { CustomFieldService, MetaobjectService, RecordFields, RecordKind, RecordLabel, ShopFields } from '../application';
import { permissionMissing } from '../application/blog-post-service';
import { ContentInvariantError } from '../domain';
import { acceptOnly, assertAppMay, fieldReader, fieldValuesFrom, listOf } from './accept';
import { entryActorOf, yesNo } from './blog.routes';

function ownerFrom(value: unknown): FieldOwner {
  if (isFieldOwner(value)) return value;
  throw new ContentInvariantError('owner', `must be one of ${FIELD_OWNERS.join(', ')}`, 'customField.error.owner');
}

const words = (value: unknown): string => (value === undefined || value === null ? '' : String(value));

const SWITCHES = ['rules', 'pinned', 'filterable', 'uniqueValues'];

const switchesIn = (body: RouteRequest['body']) => ({
  rules: body.rules,
  pinned: yesNo(body, 'pinned'),
  filterable: yesNo(body, 'filterable'),
  uniqueValues: yesNo(body, 'uniqueValues'),
});

/** What this store's pages, posts and blogs are called, by id or by a word of their title. */
export interface RecordLookup {
  named(kind: RecordKind, ids: readonly string[]): Promise<readonly RecordLabel[]>;
  search(kind: RecordKind, term: string): Promise<readonly RecordLabel[]>;
}

export interface CustomFieldRouteServices {
  readonly recordLabels: RecordLookup;
  readonly customFields: CustomFieldService;
  readonly recordFields: Readonly<Record<FieldOwner, RecordFields>>;
  readonly metaobjects: MetaobjectService;
  readonly shopFields: ShopFields;
}

/** A number somebody was shown, or one that matches nothing. */
const seenCount = (request: RouteRequest, name: string): number => {
  const seen = request.query.get(name);
  return seen !== null && /^\d+$/.test(seen) ? Number(seen) : -1;
};

/** The shop is not content: what it holds is for whoever may see the store's settings, and only their own. */
function assertOwnShop(request: RouteRequest): void {
  if (!request.context.permissions.includes('store.settings.read')) throw permissionMissing('store.settings.read');
  if (request.params.id !== (request.storeId as string)) {
    throw Object.assign(new Error('No such shop.'), { status: 404, code: 'not_found' });
  }
}

export function customFieldRoutes(services: CustomFieldRouteServices): RouteDefinition[] {
  const { customFields: fields, metaobjects } = services;

  /** Everything a form needs to draw the fields: what they are, hold and point at. */
  const form = async (request: RouteRequest) => {
    const owner = ownerFrom(request.params.owner);
    if (owner === 'shop' && request.params.id) assertOwnShop(request);
    const own = services.recordFields[owner];
    const values = request.params.id ? await own.read(request.params.id) : {};
    return {
      definitions: await fields.list(owner),
      values,
      ...(await own.labels(values, fieldReader(request))),
    };
  };

  const versionOf = (request: RouteRequest) => Number(request.body.version ?? -1);
  return [
    { method: 'GET', path: '/custom-fields/:owner', permission: 'content.read', handle: form },
    { method: 'GET', path: '/custom-fields/:owner/:id', permission: 'content.read', handle: form },
    {
      /** The values of the shop's own fields, by `namespace.key`. Only what is sent changes. */
      method: 'PATCH',
      path: '/shop-fields',
      permission: 'store.settings.manage',
      handle: async (request) => {
        acceptOnly(request.body, ['fields']);
        return { values: await services.shopFields.save(request.storeId as string, fieldValuesFrom(request.body.fields), fieldReader(request)) };
      },
    },
    {
      /** Entries of one content type to choose from. `?search=` narrows by name. */
      method: 'GET',
      path: '/metaobject-definitions/:id/choices',
      permission: 'content.entries.read',
      handle: async (request) =>
        metaobjects.choices(request.params.id!, request.query.get('search') ?? ''),
    },
    {
      /** Pages, posts or blogs to choose from, the last changed first. */
      method: 'GET',
      path: '/field-choices/:owner',
      permission: 'content.read',
      handle: async (request) => {
        const kind = ownerFrom(request.params.owner);
        // There is one shop, and no field that points at it.
        return kind === 'shop' ? [] : services.recordLabels.search(kind, request.query.get('search') ?? '');
      },
    },
    {
      method: 'GET',
      path: '/field-definitions',
      permission: 'content.read',
      handle: async (request) => {
        const owner = request.query.get('owner');
        return fields.list(owner === null ? undefined : ownerFrom(owner));
      },
    },
    {
      method: 'GET',
      path: '/field-definitions/:id',
      permission: 'content.read',
      handle: async (request) => fields.get(request.params.id!),
    },
    {
      /** Without a key, the name makes one. Visible to themes unless told otherwise. */
      method: 'POST',
      path: '/field-definitions',
      permission: 'content.definitions.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        acceptOnly(body, ['owner', 'namespace', 'key', 'name', 'description', 'type', 'contentTypeId', 'onStorefront', ...SWITCHES]);
        const name = words(body.name);
        return fields.create({
          owner: ownerFrom(body.owner),
          namespace: words(body.namespace) || DEFAULT_FIELD_NAMESPACE,
          key: words(body.key) || fieldKeyFrom(name),
          name,
          description: words(body.description) || null,
          type: words(body.type) as CustomFieldType,
          contentTypeId: words(body.contentTypeId) || null,
          onStorefront: yesNo(body, 'onStorefront') ?? true,
          ...switchesIn(body),
        }, publishRight(request.context));
      },
    },
    {
      /** Deleted fields whose values are still stored, with how many records hold one. */
      method: 'GET',
      path: '/hidden-fields/:owner',
      permission: 'content.definitions.manage',
      handle: async (request) => fields.hidden(ownerFrom(request.params.owner)),
    },
    {
      /** Which fields live or scheduled records fill, so that a screen can say who may change them. */
      method: 'GET',
      path: '/field-reach/:owner',
      permission: 'content.definitions.manage',
      handle: async (request) => fields.reaches(ownerFrom(request.params.owner)),
    },
    {
      /** What was destroyed for good: the field, how many records, who and when. */
      method: 'GET',
      path: '/field-erasures/:owner',
      permission: 'content.definitions.manage',
      handle: async (request) => fields.erasures(ownerFrom(request.params.owner)),
    },
    {
      method: 'GET',
      path: '/metaobject-definitions/:id/field-erasures',
      permission: 'content.types.manage',
      handle: async (request) => metaobjects.fieldErasures(request.params.id!),
    },
    {
      /** `records` is how many the person was told would lose theirs. */
      method: 'DELETE',
      path: '/hidden-fields/:owner/:id',
      permission: 'content.definitions.manage',
      handle: async (request) => {
        await fields.eraseHidden(ownerFrom(request.params.owner), request.params.id!, seenCount(request, 'records'), publishRight(request.context));
        return { deleted: true };
      },
    },
    {
      /** Fields taken off a content type whose values are still stored. */
      method: 'GET',
      path: '/metaobject-definitions/:id/hidden-fields',
      permission: 'content.types.manage',
      handle: async (request) => metaobjects.hiddenFields(request.params.id!),
    },
    {
      method: 'DELETE',
      path: '/metaobject-definitions/:id/hidden-fields/:key',
      permission: 'content.types.manage',
      handle: async (request) => {
        assertAppMay(request, 'content.entries.manage');
        await metaobjects.eraseHiddenField(request.params.id!, request.params.key!, seenCount(request, 'records'), entryActorOf(request));
        return { deleted: true };
      },
    },
    {
      /** Every field of one kind of record, in the order its form shows them. */
      method: 'PUT',
      path: '/custom-fields/:owner/order',
      permission: 'content.definitions.manage',
      handle: async (request) => {
        const ids = listOf(request.body.ids, 'ids') ?? [];
        return fields.arrange(ownerFrom(request.params.owner), ids.map(String));
      },
    },
    {
      method: 'PATCH',
      path: '/field-definitions/:id',
      permission: 'content.definitions.manage',
      handle: async (request) => {
        const { body } = request;
        acceptOnly(body, ['version', 'name', 'description', 'onStorefront', ...SWITCHES]);
        return fields.update(request.params.id!, versionOf(request), {
          name: body.name === undefined ? undefined : words(body.name),
          description: body.description === undefined ? undefined : words(body.description) || null,
          onStorefront: yesNo(body, 'onStorefront'),
          ...switchesIn(body),
        }, publishRight(request.context));
      },
    },
    {
      method: 'DELETE',
      path: '/field-definitions/:id',
      permission: 'content.definitions.manage',
      handle: async (request) => {
        await fields.delete(request.params.id!, publishRight(request.context));
        return { deleted: true };
      },
    },
  ];
}

/**
 * Content · api/list-views.routes.ts
 * What a person may save of the lists of posts, pages, content types and entries.
 *
 * The store's own fields are asked for each time. A list can be narrowed by a
 * field as soon as it is filterable, and no longer once it is deleted.
 * Layer: api.
 */

import { canFilterBy, canSortBy, isFieldToken, type ResourceDefinition } from '@deservefirst/contracts';

import type { RouteDefinition, RouteRequest } from '../../../core/http/controller';
import { listViewRoutes, viewListOf, type SqlListViews, type ViewList } from '../../../core/list-views';
import type { MetaobjectService } from '../application';
import type { IndexScope } from '../application/content-type-ports';
import { blogPostResource, metaobjectDefinitionResource, metaobjectEntryResource, pageResource } from '../contracts';
import type { FieldListPort } from './blog.routes';

/** Filters of the post list that are not columns, as its repository reads them. */
const OF_POSTS = { tag: null, blog: null, authorName: null, visibility: ['visible', 'hidden', 'scheduled'] };

export function contentListViewRoutes({ fieldLists, metaobjects, listViews: views }: {
  readonly fieldLists: FieldListPort;
  readonly metaobjects: MetaobjectService;
  readonly listViews: SqlListViews;
}): readonly RouteDefinition[] {
  const withFields = async (key: string, resource: ResourceDefinition, scope: IndexScope, filters = {}): Promise<ViewList> => {
    const { fields } = await fieldLists.state(scope);
    const named = (token: string) => (isFieldToken(token) ? fields.find((field) => field.token === token && field.filterable) : undefined);
    return viewListOf(key, resource, {
      filters,
      filter: ({ field }) => canFilterBy(named(field)?.type ?? ''),
      sorts: (field) => canSortBy(named(field)?.type ?? ''),
    });
  };
  const types = viewListOf('metaobject-definitions', metaobjectDefinitionResource);

  return [
    ...listViewRoutes({
      path: 'blog_posts', permission: 'content.read', entity: 'BlogPost', views,
      list: () => withFields('blog_posts', blogPostResource, { kind: 'article' }, OF_POSTS),
    }),
    ...listViewRoutes({
      path: 'pages', permission: 'content.read', entity: 'Page', views,
      list: () => withFields('pages', pageResource, { kind: 'page' }),
    }),
    ...listViewRoutes({
      path: 'metaobject-definitions', permission: metaobjectDefinitionResource.permissions!.read!, entity: 'MetaobjectDefinition', views,
      list: () => types,
    }),
    ...listViewRoutes({
      path: 'entries/:typeId', permission: 'content.entries.read', entity: 'MetaobjectEntry', views,
      list: async ({ params }: RouteRequest) => {
        const typeId = params.typeId!;
        // A type of another store is not found, and has no views to ask for.
        await metaobjects.getDefinition(typeId);
        return withFields(`entries:${typeId}`, metaobjectEntryResource, { kind: 'entry', typeId });
      },
    }),
  ];
}

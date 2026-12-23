/**
 * Storefront · application/kept-pages.ts
 * What makes a kept page wrong to show, even on a bad day.
 *
 * A page is kept to stand in for one whose theme cannot be rendered. Content
 * that was changed or withdrawn since must not come back that way, so every
 * announcement of it throws the store's kept pages out. Publishing a theme does
 * not: a theme just published is exactly when a kept page is needed.
 * Layer: application.
 */

import { CATALOG_EVENTS } from '../../modules/catalog/events';
import { CONTENT_EVENTS } from '../../modules/content/events';
import { STOREFRONT_EVENTS } from '../events';

export const RETIRES_A_KEPT_PAGE: readonly string[] = [
  CATALOG_EVENTS.productUpdated,
  CATALOG_EVENTS.productPublished,
  CATALOG_EVENTS.productArchived,
  CATALOG_EVENTS.collectionUpdated,
  CONTENT_EVENTS.pageUnpublished,
  CONTENT_EVENTS.pageUpdated,
  CONTENT_EVENTS.pageDeleted,
  CONTENT_EVENTS.blogUpdated,
  CONTENT_EVENTS.blogDeleted,
  CONTENT_EVENTS.blogPostUpdated,
  CONTENT_EVENTS.blogPostPublished,
  CONTENT_EVENTS.blogPostDeleted,
  CONTENT_EVENTS.commentHidden,
  STOREFRONT_EVENTS.preferencesUpdated,
];

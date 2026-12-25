/**
 * Storefront · domain/index.ts
 * The theme model, with no I/O and no engine.
 * Layer: domain.
 */

export * from './settings-schema';
export * from './section-schema';
export * from './template-lint';
export * from './theme-compat';
export * from './own-scripts';
export * from './theme-source';
export * from './template-resolution';
export * from './routing';
export * from './storefront-surface';
export * from './tag-address';
export * from './locale-path';
export * from './request-params';
export * from './handles';
export * from './redirects';
export * from './handle-in-path';
export * from './stale-redirects';
export * from './sitemap';
export * from './robots';
export * from './feed';
export * from './head-fallback';
export * from './page-parts';
export * from './blog-moves';
export * from './preferences';
export * from './storefront-access';
export * from './visitor-regions';
export * from './visitor-privacy';
export * from './pixels';
export * from './held-frames';
export * from './structured-data';
export * from './entry-structured-data';
export * from './editor';
export * from './publishing';
export * from './form-submission';
export * from './comment-form';
export * from './csp';
export * from './drops';
export * from './page-cache';
export * from './plain-text';
export * from './public-writes';
export * from './domains';
export * from './resource-search';
export * from './theme-package';
export * from './theme-json';
export * from './theme-problem';
export * from './assets';
export * from './translations';
export * from './theme-settings';
export * from './internal-links';
export * from './meta-description';
export * from './all-products';
export * from './font-handle';
export * from './theme-coverage';
export * from './facets';
export * from './request-session';
export * from './object-reference';
export * from './unit-pricing';
export { previewTargetFor, previewUrlFor, storefrontOriginFor } from './preview';
export {
  CONTENT_PREVIEW_LIFETIME_MS,
  CONTENT_PREVIEW_PARAM,
  type PreviewableContent,
  openContentPreview,
  signContentPreview,
} from './content-preview';
export type { PreviewTarget, ResourceKind } from './preview';
export { defaultsOf, schemaOf, withDefaults, NO_DEFAULTS } from './section-defaults';
export type { SectionDefaults } from './section-defaults';
export { boundaryOf, listsOf, parseMultipart, parseMultipartAll } from './multipart';
export { renderThemeGlobal, themeGlobalValues } from './theme-global';
export type { ThemeGlobalFacts } from './theme-global';
export { openPreview, signPreview } from './preview-token';
export * from './editor-documents';
export * from './render-guard';
export { FOLLOWED_REFERENCES, followReferences, referenceBudget } from './followed-references';
export { entryLoaders, type EntryReader } from './entry-loaders';
export { safeUrl } from './safe-url';
export * from './content-types';
export * from './notifications';

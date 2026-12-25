/**
 * Storefront · domain/drops/index.ts
 * Every drop a theme can be handed.
 *
 * Importing from here is what registers them, which is what makes
 * `declaredDrops()` complete — and the audit that reads it meaningful. A drop
 * defined in a file nobody imports is a drop nobody reviewed.
 * Layer: domain (pure).
 */

export {
  createDropContext,
  declaredDrops,
  defineDrop,
  dropList,
  type DropContext,
  type DropFactory,
} from './define';

export {
  collectionDrop,
  imageDrop,
  productDrop,
  variantDrop,
  type CollectionRow,
  type ImageRow,
  type ProductRow,
  type VariantRow,
} from './catalog';

export {
  brandDrop,
  linkDrop,
  linklistDrop,
  paginateDrop,
  requestDrop,
  shopDrop,
  templateDrop,
  type LinkRow,
  type LinklistRow,
  type PaginateState,
  type RequestState,
  type ShopRow,
  type TemplateState,
} from './global';

export {
  articleDrop,
  blogDrop,
  commentDrop,
  pageDrop,
  policyDrop,
  type ArticleRow,
  type BlogRow,
  type CommentRow,
  type PageRow,
  type PolicyRow,
} from './content';

export {
  addressDrop,
  cartDrop,
  customerDrop,
  lineItemDrop,
  orderDrop,
  discountApplicationDrop,
  type AddressRow,
  type CartRow,
  type CustomerRow,
  type LineItemRow,
  type OrderRow,
  type DiscountApplicationRow,
} from './commerce';

export {
  blockDrop,
  formDrop,
  searchDrop,
  sectionDrop,
  settingsWithDefaults,
  type BlockState,
  type FormState,
  type SearchState,
  type SectionState,
} from './theme';

export {
  countryDrop,
  currencyDrop,
  languageDrop,
  localizationDrop,
  type CountryRow,
  type CurrencyRow,
  type LanguageRow,
  type LocalizationState,
} from './localization';

export {
  entryDrops,
  entryPageDrop,
  entrySystemDrop,
  genericFileDrop,
  ownFields,
  type EntryRow,
  type LibraryFileRow,
} from './custom-fields';

export {
  mediaDrop,
  mediaSourceDrop,
  metafieldDrop,
  type MediaRow,
  type MediaSourceRow,
  type MetafieldRow,
  type MetafieldTree,
} from './media';

export {
  facetsDrop,
  filterDrop,
  filterValueDrop,
  sortOptionDrop,
  type FacetState,
  type FilterRow,
  type FilterValueRow,
  type SortOptionRow,
} from './faceting';

export {
  contentTypeDrop,
  contentTypeFieldDrop,
  ENTRIES_WITHOUT_PAGING,
  metaobjectsDrop,
} from './content-types';
export { fieldLinkDrop, ratingDrop } from './field-values';
export { contentLookup, type ContentLookup } from './content-lookup';
export {
  createLookupBudget,
  lookupDrop,
  MAX_LOOKUPS_PER_RENDER,
  type LookupBudget,
  type LookupOptions,
} from './lookup';

export * from './routes';
export * from './recommendations';
export * from './availability';
export * from './search';

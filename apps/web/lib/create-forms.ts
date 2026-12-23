/**
 * Web · lib/create-forms.ts
 * What each "new" screen asks for — when it still uses CreateForm.
 *
 * SC-matching catalog/content creates (product, page, collection, blog post)
 * use BeginCreate (draft-on-enter → detail) per §3.11. This table remains for
 * entities whose SC create is a short focused form (PO, transfer, customer, …)
 * and for the field defaults BeginCreate still reads via CREATE_FORMS paths.
 *
 * Each CreateForm asks for the LEAST that makes a valid record when the
 * counterpart is a short SC create — not as a substitute for the full editor.
 * Layer: web/lib.
 */

import { CURRENCIES, storePaths } from '@deservefirst/contracts';

export type CreateFieldKind = 'text' | 'textarea' | 'email' | 'select' | 'date' | 'money';

export interface CreateField {
  readonly name: string;
  readonly label: string;
  readonly kind?: CreateFieldKind;
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly helpText?: string;
  readonly options?: readonly { label: string; value: string }[];
  /** Named source of options resolved by the page, e.g. the store's locations. */
  readonly optionsFrom?: 'locations';
  /**
   * Another field this one must not start out equal to.
   *
   * Two selects over the same list both defaulted to the first option, so a new
   * transfer opened with the same location in From and To and was refused the
   * instant it was saved — the form arrived pre-broken and blamed the merchant.
   */
  readonly distinctFrom?: string;
}

export interface CreateFormSpec {
  readonly title: string;
  /**
   * The catalogue key for `title`, resolved wherever the words are rendered.
   * Same contract as `NavItem.labelKey`: the English stays as the fallback and
   * as what a reader of this file sees.
   */
  readonly labelKey: string;
  readonly submitLabel: string;
  /**
   * The permission a seat needs to create one. The Add menu offers only what
   * the signed-in seat may actually create — an entry that 403s on arrival is
   * the affordance R5 forbids.
   */
  readonly permission: string;
  /** Where the blank one is created. From the URL grammar, never built here. */
  readonly newPath: (handle: string) => string;
  /** Where the list lives, for the back action and after a cancel. */
  readonly listPath: (handle: string) => string;
  /** Where to land once it exists, so the merchant carries on editing. */
  readonly detailPath: (handle: string, id: string) => string;
  readonly fields: readonly CreateField[];
}

export type CreateKind =
  | 'product' | 'collection' | 'customer' | 'request'
  | 'page' | 'purchase-order' | 'transfer' | 'metaobject-definition'
  | 'segment' | 'company'
  | 'menu' | 'blog-post';

export const CREATE_FORMS: Readonly<Record<CreateKind, CreateFormSpec>> = {
  product: {
    title: 'Add product',
    labelKey: 'products.add',
    submitLabel: 'Save product',
    permission: 'catalog.write',
    newPath: (h) => storePaths.productNew(h),
    listPath: (h) => storePaths.products(h),
    detailPath: (h, id) => storePaths.product(h, id),
    fields: [
      { name: 'title', label: 'Title', required: true, placeholder: 'Short sleeve t-shirt' },
      { name: 'description', label: 'Description', kind: 'textarea' },
      {
        name: 'price',
        label: 'Price',
        kind: 'money',
        required: true,
        helpText: 'A product with no price cannot be published.',
      },
    ],
  },

  collection: {
    title: 'Create collection',
    labelKey: 'collections.add',
    submitLabel: 'Save collection',
    permission: 'catalog.write',
    newPath: (h) => storePaths.collectionNew(h),
    listPath: (h) => storePaths.collections(h),
    detailPath: (h, id) => storePaths.collection(h, id),
    fields: [
      { name: 'title', label: 'Title', required: true, placeholder: 'Summer sale' },
      { name: 'description', label: 'Description', kind: 'textarea' },
    ],
  },

  customer: {
    title: 'New customer',
    labelKey: 'customers.add',
    submitLabel: 'Save customer',
    permission: 'customers.manage',
    newPath: (h) => storePaths.customerNew(h),
    listPath: (h) => storePaths.customers(h),
    detailPath: (h, id) => storePaths.customer(h, id),
    fields: [
      { name: 'firstName', label: 'First name' },
      { name: 'lastName', label: 'Last name' },
      {
        name: 'email',
        label: 'Email',
        kind: 'email',
        helpText: 'One shopper, one record — a duplicate email is refused.',
      },
      { name: 'phone', label: 'Phone' },
    ],
  },

  request: {
    title: 'Create request',
    labelKey: 'requests.add',
    submitLabel: 'Create request',
    permission: 'orders.manage',
    newPath: (h) => storePaths.requestNew(h),
    listPath: (h) => storePaths.requests(h),
    detailPath: (h, id) => storePaths.request(h, id),
    fields: [
      { name: 'contactName', label: 'Contact name' },
      {
        name: 'contactEmail',
        label: 'Contact email',
        kind: 'email',
        // The domain refuses a request that reaches nobody. Marking it required
        // here says so before the save rather than after it.
        required: true,
        helpText: 'A quote has to reach someone.',
      },
      {
        name: 'currency',
        label: 'Currency',
        kind: 'select',
        required: true,
        // The closed list the API validates against, not a second copy of it.
        // This held four of the six and the labels disagreed, so CAD and AUD
        // were values a merchant could not pick and the API accepted (B82-001).
        options: CURRENCIES.map(({ value, label }) => ({ value, label })),
        helpText: 'Every line on the request is priced in this currency.',
      },
      { name: 'note', label: 'Note', kind: 'textarea' },
    ],
  },

  menu: {
    title: 'Add menu',
    labelKey: 'menus.add',
    submitLabel: 'Save menu',
    permission: 'content.manage',
    newPath: (h) => storePaths.menuNew(h),
    listPath: (h) => storePaths.menus(h),
    detailPath: (h, id) => storePaths.menu(h, id),
    fields: [
      { name: 'title', label: 'Title', required: true, placeholder: 'Main menu' },
      {
        name: 'handle',
        label: 'Handle',
        required: true,
        placeholder: 'main-menu',
        // The handle is what a theme references, so it is asked for rather than
        // derived — a menu whose handle silently changed would break a theme.
        helpText: 'Themes reference a menu by its handle. It cannot be changed later.',
      },
    ],
  },

  'blog-post': {
    title: 'Add blog post',
    labelKey: 'articles.add',
    submitLabel: 'Save post',
    permission: 'content.manage',
    newPath: (h) => storePaths.articleNew(h),
    listPath: (h) => storePaths.articles(h),
    detailPath: (h, id) => storePaths.article(h, id),
    fields: [
      { name: 'title', label: 'Title', required: true, placeholder: 'Our new collection' },
      {
        name: 'body',
        label: 'Content',
        kind: 'textarea',
        helpText: 'Posts start as drafts. Publishing needs content and a date.',
      },
    ],
  },

  page: {
    title: 'Add page',
    labelKey: 'pages.add',
    submitLabel: 'Save page',
    permission: 'content.manage',
    newPath: (h) => storePaths.pageNew(h),
    listPath: (h) => storePaths.pages(h),
    detailPath: (h, id) => storePaths.page(h, id),
    fields: [
      { name: 'title', label: 'Title', required: true, placeholder: 'About us' },
      {
        name: 'body',
        label: 'Content',
        kind: 'textarea',
        helpText: 'Pages start hidden. Publishing needs content.',
      },
    ],
  },

  'purchase-order': {
    title: 'Create purchase order',
    labelKey: 'purchaseOrders.add',
    submitLabel: 'Create purchase order',
    permission: 'inventory.manage',
    newPath: (h) => storePaths.purchaseOrderNew(h),
    listPath: (h) => storePaths.purchaseOrders(h),
    detailPath: (h, id) => storePaths.purchaseOrder(h, id),
    fields: [
      { name: 'supplierName', label: 'Supplier', required: true, placeholder: 'Acme Supply' },
      {
        name: 'destinationLocationId',
        label: 'Destination',
        kind: 'select',
        required: true,
        optionsFrom: 'locations',
        helpText: 'Where the stock will arrive.',
      },
      { name: 'expectedAt', label: 'Expected arrival', kind: 'date' },
    ],
  },

  transfer: {
    title: 'Create transfer',
    labelKey: 'transfers.add',
    submitLabel: 'Create transfer',
    permission: 'inventory.manage',
    newPath: (h) => storePaths.transferNew(h),
    listPath: (h) => storePaths.transfers(h),
    detailPath: (h, id) => storePaths.transfer(h, id),
    fields: [
      { name: 'originLocationId', label: 'From', kind: 'select', required: true, optionsFrom: 'locations' },
      {
        name: 'destinationLocationId',
        label: 'To',
        kind: 'select',
        required: true,
        optionsFrom: 'locations',
        distinctFrom: 'originLocationId',
        helpText: 'A transfer needs two different locations.',
      },
    ],
  },

  segment: {
    title: 'Create segment',
    labelKey: 'segments.add',
    submitLabel: 'Save segment',
    permission: 'customers.manage',
    newPath: (h) => storePaths.customerSegmentNew(h),
    listPath: (h) => storePaths.customerSegments(h),
    detailPath: (h, id) => storePaths.customerSegment(h, id),
    fields: [
      { name: 'name', label: 'Name', required: true, placeholder: 'Subscribed customers' },
      {
        name: 'firstCondition',
        label: 'Customers where',
        kind: 'select',
        required: true,
        options: [
          { label: 'Subscribed to email', value: 'emailConsent:subscribed' },
          { label: 'Not subscribed to email', value: 'emailConsent:not-subscribed' },
          { label: 'Account enabled', value: 'state:enabled' },
          { label: 'Account disabled', value: 'state:disabled' },
        ],
        helpText: 'A segment needs at least one condition. Refine it after saving.',
      },
    ],
  },

  company: {
    title: 'Add company',
    labelKey: 'companies.add',
    submitLabel: 'Save company',
    permission: 'customers.manage',
    newPath: (h) => storePaths.companyNew(h),
    listPath: (h) => storePaths.companies(h),
    detailPath: (h, id) => storePaths.company(h, id),
    fields: [
      { name: 'name', label: 'Company name', required: true, placeholder: 'Northwind Trading' },
      {
        name: 'externalId',
        label: 'Their reference',
        helpText: 'What this buyer calls themselves — often your vendor number with them.',
      },
      {
        name: 'locationName',
        label: 'First location',
        required: true,
        placeholder: 'Head office',
        helpText: 'A company needs somewhere to ship and terms to bill on. Add more after saving.',
      },
      {
        name: 'countryCode',
        label: 'Country',
        required: true,
        placeholder: 'GB',
        helpText: 'Two-letter ISO code.',
      },
    ],
  },

  'metaobject-definition': {
    title: 'Add definition',
    labelKey: 'metaobjects.add',
    submitLabel: 'Save definition',
    permission: 'content.definitions.manage',
    newPath: (h) => storePaths.metaobjectNew(h),
    listPath: (h) => storePaths.metaobjects(h),
    detailPath: (h, id) => storePaths.metaobject(h, id),
    fields: [
      { name: 'name', label: 'Name', required: true, placeholder: 'Author' },
      {
        name: 'type',
        label: 'Type',
        required: true,
        placeholder: 'author',
        helpText: 'lower_snake_case, and permanent — entries are stored against it.',
      },
      {
        name: 'firstFieldName',
        label: 'First field',
        required: true,
        placeholder: 'Full name',
        helpText: 'A definition needs at least one field. Add the rest after saving.',
      },
    ],
  },
};

/** `Full name` → `full_name`, for a field key derived from what was typed. */
export function toFieldKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^([0-9])/, 'f$1');
}

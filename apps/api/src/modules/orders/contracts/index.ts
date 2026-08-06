/**
 * Orders · contracts/index.ts
 * The only surface other modules may import.
 * Layer: contracts (pure types).
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

export interface RequestSummary {
  readonly id: string;
  readonly reference: string;
  readonly customerId: string | null;
  readonly status: 'draft' | 'submitted' | 'quoted' | 'accepted' | 'declined' | 'expired' | 'cancelled';
  readonly lineCount: number;
  readonly currency: string;
}

export interface RequestSubmittedPayload {
  readonly requestId: string;
  readonly reference: string;
  readonly customerId: string | null;
  readonly lineCount: number;
}

export interface RequestAcceptedPayload {
  readonly requestId: string;
  readonly reference: string;
  /** Phase 2 turns this into an order; until then it is a signal, not a sale. */
  readonly subtotalAmountMinor: string;
  readonly currency: string;
}

/**
 * An order, as the admin lists and opens it.
 *
 * Read-only from the admin's point of view in this phase: an order is a record
 * of an agreement that already happened, and the workflows that change one —
 * fulfilling, refunding, cancelling — are Phase 3 (ADR 0004). Declaring a
 * create screen would offer a merchant a button that writes an order nobody
 * agreed to.
 *
 * The columns are the ones a merchant scans a list for: which order, who, when,
 * how much, and the two statuses they act on. Payment and fulfilment are
 * separate columns because they are separate decisions — "paid but not shipped"
 * and "shipped but not paid" are both normal and a single column would hide one.
 */
export const orderResource: ResourceDefinition = {
  name: 'Order',
  entity: 'Order',
  pluralName: 'Orders',
  urlSegment: 'orders',
  aggregateRoot: 'Order',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'reference', type: 'string', filterable: true, sortable: true, searchable: true },
    { name: 'email', type: 'string', filterable: true, searchable: true },
    { name: 'total', type: 'money', sortable: true },
    { name: 'paymentStatus', type: 'enum', values: ['unpaid', 'pending', 'paid', 'failed'], filterable: true },
    { name: 'fulfilmentStatus', type: 'enum', values: ['unfulfilled', 'partial', 'fulfilled', 'cancelled'], filterable: true },
    { name: 'placedAt', type: 'datetime', filterable: true, sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  // No create: see the note above.
  screens: ['list', 'detail'],
  columns: [
    { field: 'reference', label: 'Order', defaultVisible: true, position: 0 },
    { field: 'placedAt', label: 'Date', defaultVisible: true, position: 1 },
    { field: 'email', label: 'Customer', defaultVisible: true, position: 2 },
    { field: 'total', label: 'Total', defaultVisible: true, position: 3 },
    { field: 'paymentStatus', label: 'Payment', defaultVisible: true, position: 4 },
    { field: 'fulfilmentStatus', label: 'Fulfilment', defaultVisible: true, position: 5 },
  ],
  permissions: { read: 'orders.read', write: 'orders.manage', delete: 'orders.manage' },
};

export const requestResource: ResourceDefinition = {
  name: 'Request',
  entity: 'Request',
  pluralName: 'Requests',
  urlSegment: 'requests',
  aggregateRoot: 'Request',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'reference', type: 'string', unique: true, indexed: true, filterable: true, sortable: true, searchable: true },
    { name: 'customerId', type: 'reference', references: 'Customer', indexed: true, filterable: true },
    { name: 'contactEmail', type: 'string', filterable: true, searchable: true },
    { name: 'contactName', type: 'string', searchable: true },
    {
      name: 'status',
      type: 'enum',
      values: ['draft', 'submitted', 'quoted', 'accepted', 'declined', 'expired', 'cancelled'],
      filterable: true,
      sortable: true,
      indexed: true,
    },
    { name: 'currency', type: 'string', filterable: true },
    { name: 'lineCount', type: 'integer', filterable: true, sortable: true },
    { name: 'subtotal', type: 'money', filterable: true, sortable: true },
    { name: 'note', type: 'text' },
    // Staff-only: what the merchant thinks about this request is not the
    // buyer's business.
    { name: 'internalNote', type: 'text', visibility: 'private' },
    { name: 'quoteExpiresAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'submittedAt', type: 'datetime', filterable: true, sortable: true },
    { name: 'respondedAt', type: 'datetime', sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list', 'detail', 'create'],
  columns: [
    { field: 'reference', label: 'Request', defaultVisible: true, position: 0 },
    { field: 'contactName', label: 'Customer', defaultVisible: true, position: 1 },
    { field: 'status', label: 'Status', defaultVisible: true, position: 2 },
    { field: 'lineCount', label: 'Items', defaultVisible: true, position: 3 },
    { field: 'subtotal', label: 'Subtotal', defaultVisible: true, position: 4 },
    { field: 'submittedAt', label: 'Submitted', defaultVisible: false, position: 5 },
  ],
  permissions: { read: 'orders.read', write: 'orders.manage', delete: 'orders.manage' },
};

/**
 * Orders · contracts/index.ts
 * The only surface other modules may import.
 * Layer: contracts (pure types).
 */

import type { ResourceDefinition } from '@deservefirst/contracts';
import {
  FULFILMENT_STATUSES,
  PAYMENT_STATUSES,
  REQUEST_STATUSES,
  type RequestStatus,
} from '../domain';

export interface RequestSummary {
  readonly id: string;
  readonly reference: string;
  readonly customerId: string | null;
  readonly status: RequestStatus;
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
    /**
     * The breakdown, not only the total.
     *
     * All four are frozen at placement and already stored; the resource simply
     * did not expose them, so the order screen showed `$49.99` with no way to
     * see that it was $45.00 plus $4.99 of delivery. A merchant answering "why
     * am I being charged this" needs the parts.
     */
    { name: 'currency', type: 'string' },
    { name: 'subtotal', type: 'money' },
    /**
     * What a discount took off, and which code did it.
     *
     * The same argument as the breakdown above, one step further. Without these
     * the parts do not add up at all: an order read $45.00 of goods plus $4.99
     * of delivery against a $45.49 total, and the missing $4.50 appeared
     * nowhere on the screen or in the API. `discountCode` is filterable and
     * searchable because the question a merchant running a promotion actually
     * asks is "which orders used TENOFF", and until now nothing could answer it.
     */
    { name: 'discountTotal', type: 'money' },
    { name: 'discountCode', type: 'string', filterable: true, searchable: true },
    { name: 'shippingTotal', type: 'money' },
    { name: 'taxTotal', type: 'money' },
    { name: 'total', type: 'money', sortable: true },
    /**
     * Where it goes. Captured at checkout and stored on the order from the
     * moment it is placed — the detail screen said it was not kept, which was
     * wrong, and left a merchant unable to see the address they must ship to.
     */
    { name: 'shippingAddress', type: 'json' },
    { name: 'shippingName', type: 'string' },
    /**
     * Whether anything actually calculated the tax.
     *
     * The entity's own note says it: zero because a provider said so, and zero
     * because nobody looked, are the same number and different facts. Without
     * this the screen could only ever guess which it was showing.
     */
    { name: 'taxSource', type: 'string' },
    { name: 'paymentStatus', type: 'enum', values: [...PAYMENT_STATUSES], filterable: true },
    {
      name: 'fulfilmentStatus',
      type: 'enum',
      values: [...FULFILMENT_STATUSES],
      filterable: true,
    },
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
      /**
       * Derived from the domain's vocabulary, not typed out again (**R31**).
       *
       * This list and the one in `domain/request.ts` were two copies of the
       * same seven strings with nothing keeping them in step, which is the
       * whole of B28-STD-001: the manifest is what a merchant's filters are
       * built from, so a status added to the domain and forgotten here is one
       * nobody can filter by.
       */
      values: [...REQUEST_STATUSES],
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

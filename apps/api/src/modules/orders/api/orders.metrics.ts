/**
 * Orders · api/orders.metrics.ts
 * The numbers this module puts on a dashboard.
 * Layer: api.
 */

import { countRows, type MetricProvider } from '../../../core/dashboard';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { REQUEST_STATUS } from '../domain';

export function ordersMetrics(executor: QueryExecutor, dialect: SqlDialect): MetricProvider {
  return {
    moduleId: 'orders',
    metrics: {
      // Submitted and not yet priced — the queue a merchant is actually paid to
      // work through, which is why it sorts first on the home slot.
      awaitingQuote: countRows(executor, dialect, 'requests', { where: { status: REQUEST_STATUS.submitted } }),
      quotedAwaitingAnswer: countRows(executor, dialect, 'requests', { where: { status: REQUEST_STATUS.quoted } }),
      acceptedRequests: countRows(executor, dialect, 'requests', { where: { status: REQUEST_STATUS.accepted } }),
      declinedRequests: countRows(executor, dialect, 'requests', { where: { status: REQUEST_STATUS.declined } }),
    },
  };
}

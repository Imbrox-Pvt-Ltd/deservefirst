/**
 * apps/api · tests/faulty-queries.cjs
 * Loaded into an API before it starts, to put two mistakes in its queries: one
 * that names no store, and one that names it for one of its two tables.
 * Layer: tests.
 */
const {
  SqlWebhookDeliveryRepository, SqlWebhookSubscriptionRepository,
} = require('../dist/core/webhooks/webhook.repository.js');

SqlWebhookDeliveryRepository.prototype.recentForStore = async function none() {
  return this.executor.query('SELECT id FROM webhook_deliveries', []);
};
SqlWebhookSubscriptionRepository.prototype.listForStore = async function half() {
  await this.executor.query(
    'SELECT d.id FROM webhook_deliveries d JOIN webhook_subscriptions s ON s.id = d.subscription_id WHERE d.store_id = ?',
    ['a-value-nobody-may-read'],
  );
  return [];
};

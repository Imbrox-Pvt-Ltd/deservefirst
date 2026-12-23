/**
 * Core · mail/infrastructure/mail-message.repository.ts
 * The mail queue's rows.
 *
 * A message is CLAIMED by an update that only one process can win, and every
 * later write names the claim. A process that stalled past its claim therefore
 * changes nothing when it wakes up.
 *
 * Scope: platform. The people these are for may belong to no store.
 * Layer: infrastructure.
 */

import type {
  MailMessageRepository,
  MailMessageSummary,
  MailStatus,
  NewMailMessage,
  QueuedMail,
} from '../application/mail-queue';
import { maskedAddress } from '../domain/address';
import type { MailSendError } from '../domain/delivery';
import { add, and, col, compare, now, type Query } from '../../query';

interface MailRow extends Record<string, unknown> {
  id: string;
  kind: string | null;
  recipient: string;
  sealed_content: string | null;
  metadata: unknown;
  attempts: number | string;
  expires_at: unknown;
}

interface SummaryRow extends Record<string, unknown> {
  id: string;
  kind: string | null;
  status: MailStatus;
  recipient: string;
  attempts: number | string;
  created_at: unknown;
  next_attempt_at: unknown;
  finished_at: unknown;
  error_code: string | null;
  error: string | null;
  response_status: number | string | null;
}

const metadataOf = (value: unknown): Record<string, string> =>
  ((typeof value === 'string' ? JSON.parse(value) : value) ?? {}) as Record<string, string>;

export class SqlMailMessageRepository implements MailMessageRepository {
  constructor(private readonly query: Query) {}

  private table() {
    return this.query.table<MailRow>('mail_messages', { scope: 'none' });
  }

  async add(messages: readonly NewMailMessage[]): Promise<void> {
    await this.table().insert(
      messages.map((message) => ({
        id: message.id,
        handle: message.id,
        kind: message.kind,
        recipient: message.recipient,
        sealed_content: message.sealedContent,
        metadata: JSON.stringify(message.metadata),
        status: 'pending',
        attempts: 0,
        next_attempt_at: message.at,
        expires_at: message.expiresAt,
        version: 1,
      })),
    );
  }

  /** The longest-waiting message nobody has, or null. */
  async claim(token: string, at: Date, until: Date): Promise<QueuedMail | null> {
    for (;;) {
      const due = await this.table()
        .select('id')
        .where('status', 'pending')
        .where('next_attempt_at', '<=', at)
        .orderBy('next_attempt_at', 'ASC')
        .limit(10)
        .get();
      if (due.length === 0) return null;

      for (const { id } of due) {
        const won = await this.table()
          .where('id', id)
          .where('status', 'pending')
          .where('next_attempt_at', '<=', at)
          .update({
            status: 'sending',
            claim_token: token,
            claimed_until: until,
            body_started_at: null,
            attempts: add(col('attempts'), 1),
            updated_at: now(),
          });
        if (won === 1) return this.read(id);
      }
      // Others took all ten. Look again: each lost claim is one less waiting.
    }
  }

  private async read(id: string): Promise<QueuedMail | null> {
    const row = await this.table().where('id', id).first();
    return row
      ? {
          id: row.id,
          kind: row.kind ?? 'email',
          recipient: row.recipient,
          sealedContent: row.sealed_content,
          metadata: metadataOf(row.metadata),
          attempts: Number(row.attempts),
          expiresAt: row.expires_at ? new Date(row.expires_at as string) : null,
        }
      : null;
  }

  private claimed(id: string, token: string) {
    return this.table().where('id', id).where('claim_token', token).where('status', 'sending');
  }

  async markBodyStarted(id: string, token: string, at: Date): Promise<boolean> {
    return (await this.claimed(id, token).update({ body_started_at: at })) === 1;
  }

  async markSent(id: string, token: string, at: Date): Promise<void> {
    await this.claimed(id, token).update({
      status: 'sent',
      sealed_content: null,
      claim_token: null,
      claimed_until: null,
      next_attempt_at: null,
      error_code: null,
      error: null,
      response_status: null,
      finished_at: at,
      updated_at: now(),
    });
  }

  async markRetry(id: string, token: string, error: MailSendError, next: Date): Promise<void> {
    await this.claimed(id, token).update({
      status: 'pending',
      claim_token: null,
      claimed_until: null,
      body_started_at: null,
      next_attempt_at: next,
      error_code: error.code,
      error: error.message,
      response_status: error.responseCode,
      updated_at: now(),
    });
  }

  async markFailed(id: string, token: string, error: MailSendError, at: Date): Promise<boolean> {
    const changed = await this.claimed(id, token).update({
      status: 'failed',
      sealed_content: null,
      claim_token: null,
      claimed_until: null,
      next_attempt_at: null,
      error_code: error.code,
      error: error.message,
      response_status: error.responseCode,
      finished_at: at,
      updated_at: now(),
    });
    return changed === 1;
  }

  /** Messages whose process stopped before it said how they ended. */
  async abandoned(
    at: Date,
  ): Promise<readonly { mail: QueuedMail; token: string; bodyStarted: boolean }[]> {
    const rows = await this.table()
      .select('id', 'claim_token', 'body_started_at')
      .whereCondition(and(compare(col('status'), '=', 'sending'), compare(col('claimed_until'), '<', at)))
      .limit(50)
      .get();
    const found = [];
    for (const row of rows) {
      const mail = await this.read(row.id);
      if (mail) {
        found.push({ mail, token: String(row.claim_token), bodyStarted: Boolean(row.body_started_at) });
      }
    }
    return found;
  }

  /**
   * The newest messages, for an operator.
   *
   * Columns are named one by one, so the content and the claim are never read
   * here, and the address leaves this method already masked.
   */
  async recent(filter: { status?: MailStatus; limit: number }): Promise<readonly MailMessageSummary[]> {
    const rows = this.query
      .table<SummaryRow>('mail_messages', { scope: 'none' })
      .select(
        'id', 'kind', 'status', 'recipient', 'attempts', 'created_at', 'next_attempt_at', 'finished_at',
        'error_code', 'error', 'response_status',
      )
      .orderBy('created_at', 'DESC')
      .orderBy('id', 'DESC')
      .limit(filter.limit);
    if (filter.status) rows.where('status', filter.status);

    const time = (value: unknown) => (value ? new Date(value as string).toISOString() : null);
    return (await rows.get()).map((row) => ({
      id: row.id,
      kind: row.kind ?? 'email',
      status: row.status,
      recipient: maskedAddress(row.recipient),
      attempts: Number(row.attempts),
      createdAt: time(row.created_at)!,
      nextAttemptAt: time(row.next_attempt_at),
      finishedAt: time(row.finished_at),
      failure: row.error_code
        ? {
            code: row.error_code,
            detail: row.error ?? '',
            responseCode: row.response_status === null ? null : Number(row.response_status),
          }
        : null,
    }));
  }

  async remove(id: string): Promise<void> {
    await this.table().where('id', id).delete();
  }

  /** Recipients are personal data, so a finished message is not kept for ever. */
  async removeFinishedBefore(at: Date): Promise<number> {
    return this.table().where('finished_at', '<', at).delete();
  }
}

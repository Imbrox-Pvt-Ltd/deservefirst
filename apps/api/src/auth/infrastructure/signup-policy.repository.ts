/**
 * Auth · infrastructure/signup-policy.repository.ts
 * Where the operator's choice of who may sign up is kept.
 *
 * One row of `platform_settings`, not a declared setting: those can be
 * overridden by a store or an environment variable, and this is neither's to
 * decide. Read on every sign-up and never cached, so closing takes effect at
 * once in every process.
 *
 * Scope: platform.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { Query } from '../../core/query';
import { signupPolicyFrom, type SignupPolicy, type SignupPolicyRecord } from '../domain/signup-policy';

const KEY = 'auth.signup';

type Row = Record<string, unknown>;

export class SqlSignupPolicyRepository implements SignupPolicyRecord {
  constructor(private readonly query: Query) {}

  private from(table: string, query: Query = this.query) {
    return query.table<Row>(table, { scope: 'none' });
  }

  async read(): Promise<SignupPolicy> {
    return this.current(this.query);
  }

  /** The choice and who made it, or neither. */
  write(change: { policy: SignupPolicy; actorId: string; at: Date }): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      const from = await this.current(tx);
      if (from === change.policy) return false;
      const value = JSON.stringify({ v: change.policy });
      const updated = await this.from('platform_settings', tx)
        .where('handle', KEY)
        .update({ value, updated_at: change.at });
      if (updated === 0) {
        await this.from('platform_settings', tx).insert([
          { id: randomUUID(), handle: KEY, setting_key: KEY, value, version: 1 },
        ]);
      }
      await this.from('operator_actions', tx).insert([
        {
          id: randomUUID(),
          actor_id: change.actorId,
          action: 'platform.signup_changed',
          subject_type: 'platform',
          subject_id: KEY,
          reason: '',
          from_status: from,
          to_status: change.policy,
          created_at: change.at,
          version: 1,
        },
      ]);
      return true;
    });
  }

  private async current(query: Query): Promise<SignupPolicy> {
    const row = await this.from('platform_settings', query).select('value').where('handle', KEY).first();
    if (!row) return signupPolicyFrom(null);
    // Some drivers hand JSON back parsed.
    const stored: unknown = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
    return signupPolicyFrom((stored as { v?: unknown } | null)?.v ?? '');
  }
}

/**
 * Apps · infrastructure/app.repository.ts
 * Storage for apps, installs, codes and tokens.
 *
 * All four tables are platform-scoped. That is not an oversight: an app exists
 * above any store, and the install and token rows are precisely the records
 * that decide which store a caller may touch. Putting them behind the store
 * guard would be circular — the row that grants access cannot itself sit behind
 * that access.
 * Layer: infrastructure.
 */

import { createHash } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import type { App, AppInstallation, AppToken, AuthorizationCode } from '../domain/app';
import type { AppVersion } from '../domain/version';
import type { AutomationToken } from '../domain/automation-token';

/**
 * Secrets and tokens are stored as a SHA-256 digest.
 *
 * Not a password hash: these are 256 bits of randomness we generated, so there
 * is nothing to brute-force and a slow KDF would only add latency to every API
 * call. What matters is that the stored form is not usable if it leaks, and a
 * digest achieves that.
 */
export function digestOf(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

interface AppRow extends Record<string, unknown> {
  id: string;
  partner_id: string;
  name: string;
  handle: string;
  status: string;
  distribution: string;
  app_url: string | null;
  redirect_uris: unknown;
  requested_scopes: unknown;
  client_id: string;
  client_secret_hash: string;
  webhook_url: string | null;
  webhook_secret: string | null;
  suspended_reason: string | null;
  version: number;
}

interface InstallationRow extends Record<string, unknown> {
  id: string;
  app_id: string;
  store_id: string;
  status: string;
  granted_scopes: unknown;
  version_id: string | null;
  installed_at: Date;
  uninstalled_at: Date | null;
}

interface CodeRow extends Record<string, unknown> {
  code: string;
  app_id: string;
  store_id: string;
  user_id: string;
  redirect_uri: string;
  scopes: unknown;
  token_type: string;
  state: string | null;
  code_challenge: string | null;
  code_challenge_method: string | null;
  expires_at: Date;
  used_at: Date | null;
}

interface TokenRow extends Record<string, unknown> {
  id: string;
  app_id: string;
  store_id: string;
  token_type: string;
  user_id: string | null;
  token_hash: string;
  scopes: unknown;
  expires_at: Date | null;
  revoked_at: Date | null;
}

/** JSON columns come back parsed on one driver and as text on another. */
function toList(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value as string[];
  if (typeof value === 'string' && value.length > 0) {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toApp(row: AppRow): App {
  return {
    id: row.id,
    partnerId: row.partner_id,
    name: row.name,
    handle: row.handle,
    status: row.status as App['status'],
    distribution: row.distribution as App['distribution'],
    appUrl: row.app_url,
    redirectUris: toList(row.redirect_uris),
    requestedScopes: toList(row.requested_scopes),
    clientId: row.client_id,
    clientSecretHash: row.client_secret_hash,
    webhookUrl: row.webhook_url,
    webhookSecret: row.webhook_secret,
    suspendedReason: row.suspended_reason,
    version: Number(row.version),
  };
}

function toInstallation(row: InstallationRow): AppInstallation {
  return {
    id: row.id,
    appId: row.app_id,
    storeId: row.store_id as StoreId,
    status: row.status as AppInstallation['status'],
    grantedScopes: toList(row.granted_scopes),
    versionId: row.version_id,
    installedAt: row.installed_at,
    uninstalledAt: row.uninstalled_at,
  };
}

function toCode(row: CodeRow): AuthorizationCode {
  return {
    code: row.code,
    appId: row.app_id,
    storeId: row.store_id as StoreId,
    userId: row.user_id,
    redirectUri: row.redirect_uri,
    scopes: toList(row.scopes),
    tokenType: row.token_type as AuthorizationCode['tokenType'],
    state: row.state,
    codeChallenge: row.code_challenge,
    codeChallengeMethod: row.code_challenge_method as 'S256' | null,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
  };
}

function toToken(row: TokenRow): AppToken {
  return {
    id: row.id,
    appId: row.app_id,
    storeId: row.store_id as StoreId,
    tokenType: row.token_type as AppToken['tokenType'],
    userId: row.user_id,
    tokenHash: row.token_hash,
    scopes: toList(row.scopes),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

export class SqlAppRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private p(index: number): string {
    return this.dialect.placeholder(index);
  }

  private async runWrite(sql: string, parameters: readonly unknown[]): Promise<number> {
    if (this.dialect.name === 'postgres') {
      const rows = await this.executor.query<{ id: string }>(`${sql} RETURNING 1 AS ${this.q('id')}`, parameters);
      return rows.length;
    }
    const writable = this.executor as unknown as {
      execute?: (sql: string, parameters: readonly unknown[]) => Promise<{ affectedRows: number }>;
    };
    if (typeof writable.execute !== 'function') {
      throw new Error('This executor cannot report affected rows.');
    }
    return (await writable.execute(sql, parameters)).affectedRows;
  }

  // --- apps ------------------------------------------------------------------

  async findApp(id: string): Promise<App | null> {
    const rows = await this.executor.query<AppRow>(
      `SELECT * FROM ${this.q('apps')} WHERE ${this.q('id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL LIMIT 1`,
      [id],
    );
    return rows[0] ? toApp(rows[0]) : null;
  }

  async findAppByClientId(clientId: string): Promise<App | null> {
    const rows = await this.executor.query<AppRow>(
      `SELECT * FROM ${this.q('apps')} WHERE ${this.q('client_id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL LIMIT 1`,
      [clientId],
    );
    return rows[0] ? toApp(rows[0]) : null;
  }

  async appsForPartner(partnerId: string): Promise<readonly App[]> {
    const rows = await this.executor.query<AppRow>(
      `SELECT * FROM ${this.q('apps')}
        WHERE ${this.q('partner_id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`,
      [partnerId],
    );
    return rows.map(toApp);
  }

  async insertApp(app: App): Promise<void> {
    const columns = [
      'id', 'partner_id', 'name', 'handle', 'status', 'distribution', 'app_url',
      'redirect_uris', 'requested_scopes', 'client_id', 'client_secret_hash',
      'webhook_url', 'webhook_secret', 'suspended_reason', 'version',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('apps')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        app.id, app.partnerId, app.name, app.handle, app.status, app.distribution, app.appUrl,
        JSON.stringify(app.redirectUris), JSON.stringify(app.requestedScopes),
        app.clientId, app.clientSecretHash, app.webhookUrl, app.webhookSecret,
        app.suspendedReason, app.version,
      ],
    );
  }

  async updateApp(app: App): Promise<boolean> {
    const affected = await this.runWrite(
      `UPDATE ${this.q('apps')} SET
         ${this.q('name')} = ${this.p(1)},
         ${this.q('status')} = ${this.p(2)},
         ${this.q('distribution')} = ${this.p(3)},
         ${this.q('app_url')} = ${this.p(4)},
         ${this.q('redirect_uris')} = ${this.p(5)},
         ${this.q('requested_scopes')} = ${this.p(6)},
         ${this.q('webhook_url')} = ${this.p(7)},
         ${this.q('suspended_reason')} = ${this.p(8)},
         ${this.q('version')} = ${this.q('version')} + 1
       WHERE ${this.q('id')} = ${this.p(9)} AND ${this.q('version')} = ${this.p(10)}`,
      [
        app.name, app.status, app.distribution, app.appUrl,
        JSON.stringify(app.redirectUris), JSON.stringify(app.requestedScopes),
        app.webhookUrl, app.suspendedReason,
        app.id, app.version,
      ],
    );
    return affected > 0;
  }

  // --- installations ---------------------------------------------------------

  async findInstallation(appId: string, storeId: StoreId): Promise<AppInstallation | null> {
    const rows = await this.executor.query<InstallationRow>(
      `SELECT * FROM ${this.q('app_installations')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('store_id')} = ${this.p(2)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`,
      [appId, storeId],
    );
    return rows[0] ? toInstallation(rows[0]) : null;
  }

  /**
   * The stores one app is installed on.
   *
   * Needed because a partner-facing screen asks about an app ACROSS installs,
   * and every other table it then reads is store-scoped — the platform refuses
   * a query with no store predicate, which is exactly right. Naming the stores
   * first turns "everything for this app" into "these stores, for this app".
   */
  async storesWithApp(appId: string): Promise<readonly string[]> {
    const rows = await this.executor.query<{ store_id: string }>(
      `SELECT DISTINCT ${this.q('store_id')} FROM ${this.q('app_installations')}
        WHERE ${this.q('app_id')} = ${this.p(1)}
          AND ${this.q('deleted_at')} IS NULL`,
      [appId],
    );
    return rows.map((row) => String(row.store_id));
  }

  /** Everything installed on one store, with each app's name for the screen. */
  async installationsForStore(
    storeId: StoreId,
  ): Promise<
    readonly {
      installation: AppInstallation;
      appName: string;
      appHandle: string;
      appStatus: string;
      suspendedReason: string | null;
    }[]
  > {
    const rows = await this.executor.query<
      InstallationRow & {
        app_name: string;
        app_handle: string;
        app_status: string;
        suspended_reason: string | null;
      }
    >(
      `SELECT i.*, a.${this.q('name')} AS app_name, a.${this.q('handle')} AS app_handle,
              a.${this.q('status')} AS app_status, a.${this.q('suspended_reason')} AS suspended_reason
         FROM ${this.q('app_installations')} i
         JOIN ${this.q('apps')} a ON a.${this.q('id')} = i.${this.q('app_id')}
        WHERE i.${this.q('store_id')} = ${this.p(1)} AND i.${this.q('deleted_at')} IS NULL
        ORDER BY i.${this.q('installed_at')} DESC`,
      [storeId],
    );
    return rows.map((row) => ({
      installation: toInstallation(row),
      appName: row.app_name,
      appHandle: row.app_handle,
      appStatus: row.app_status,
      suspendedReason: row.suspended_reason,
    }));
  }

  async insertInstallation(installation: AppInstallation): Promise<void> {
    const columns = [
      'id', 'app_id', 'store_id', 'status', 'granted_scopes', 'version_id',
      'installed_at', 'uninstalled_at',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('app_installations')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        installation.id, installation.appId, installation.storeId, installation.status,
        JSON.stringify(installation.grantedScopes), installation.versionId,
        installation.installedAt, installation.uninstalledAt,
      ],
    );
  }

  async saveInstallation(installation: AppInstallation): Promise<void> {
    await this.runWrite(
      `UPDATE ${this.q('app_installations')} SET
         ${this.q('status')} = ${this.p(1)},
         ${this.q('granted_scopes')} = ${this.p(2)},
         ${this.q('version_id')} = ${this.p(3)},
         ${this.q('installed_at')} = ${this.p(4)},
         ${this.q('uninstalled_at')} = ${this.p(5)}
       WHERE ${this.q('id')} = ${this.p(6)}`,
      [
        installation.status,
        JSON.stringify(installation.grantedScopes),
        installation.versionId,
        installation.installedAt,
        installation.uninstalledAt,
        installation.id,
      ],
    );
  }

  // --- authorization codes ---------------------------------------------------

  async insertCode(code: AuthorizationCode): Promise<void> {
    const columns = [
      'id', 'code', 'app_id', 'store_id', 'user_id', 'redirect_uri', 'scopes',
      'token_type', 'state', 'code_challenge', 'code_challenge_method',
      'expires_at', 'used_at',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('app_authorization_codes')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        // The code doubles as the row id: it is unique, unguessable, and this
        // removes a second identifier that would have to be kept in step.
        code.code, code.code, code.appId, code.storeId, code.userId, code.redirectUri,
        JSON.stringify(code.scopes), code.tokenType,
        code.state, code.codeChallenge, code.codeChallengeMethod,
        code.expiresAt, code.usedAt,
      ],
    );
  }

  async findCode(code: string): Promise<AuthorizationCode | null> {
    const rows = await this.executor.query<CodeRow>(
      `SELECT * FROM ${this.q('app_authorization_codes')} WHERE ${this.q('code')} = ${this.p(1)} LIMIT 1`,
      [code],
    );
    return rows[0] ? toCode(rows[0]) : null;
  }

  /**
   * Marks a code used, and reports whether THIS caller was the one who did it.
   *
   * The `used_at IS NULL` predicate is the single-use guarantee, not the check
   * in the domain: two exchanges arriving together would both pass a read-then-
   * write check, and exactly one can win this UPDATE.
   */
  async claimCode(code: string, at: Date): Promise<boolean> {
    const affected = await this.runWrite(
      `UPDATE ${this.q('app_authorization_codes')} SET ${this.q('used_at')} = ${this.p(1)}
        WHERE ${this.q('code')} = ${this.p(2)} AND ${this.q('used_at')} IS NULL`,
      [at, code],
    );
    return affected > 0;
  }

  // --- tokens ----------------------------------------------------------------

  async insertToken(token: AppToken): Promise<void> {
    const columns = [
      'id', 'app_id', 'store_id', 'token_type', 'user_id', 'token_hash', 'scopes',
      'expires_at', 'revoked_at',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('app_tokens')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        token.id, token.appId, token.storeId, token.tokenType, token.userId,
        token.tokenHash, JSON.stringify(token.scopes), token.expiresAt, token.revokedAt,
      ],
    );
  }

  async findTokenByHash(hash: string): Promise<AppToken | null> {
    const rows = await this.executor.query<TokenRow>(
      `SELECT * FROM ${this.q('app_tokens')} WHERE ${this.q('token_hash')} = ${this.p(1)} LIMIT 1`,
      [hash],
    );
    return rows[0] ? toToken(rows[0]) : null;
  }

  // --- automation tokens -----------------------------------------------------

  async insertAutomationToken(token: AutomationToken): Promise<void> {
    const columns = [
      'id', 'handle', 'app_id', 'partner_id', 'name', 'token_hash',
      'capabilities', 'last_used_at', 'expires_at', 'revoked_at',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('app_automation_tokens')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        token.id, token.id, token.appId, token.partnerId, token.name, token.tokenHash,
        JSON.stringify(token.capabilities), token.lastUsedAt, token.expiresAt, token.revokedAt,
      ],
    );
  }

  async findAutomationTokenByHash(hash: string): Promise<AutomationToken | null> {
    const rows = await this.executor.query<Record<string, unknown>>(
      `SELECT * FROM ${this.q('app_automation_tokens')}
        WHERE ${this.q('token_hash')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL LIMIT 1`,
      [hash],
    );
    return rows[0] ? this.toAutomationToken(rows[0]) : null;
  }

  async automationTokensFor(appId: string): Promise<readonly AutomationToken[]> {
    const rows = await this.executor.query<Record<string, unknown>>(
      `SELECT * FROM ${this.q('app_automation_tokens')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`,
      [appId],
    );
    return rows.map((row) => this.toAutomationToken(row));
  }

  async revokeAutomationToken(id: string, at: Date): Promise<void> {
    await this.runWrite(
      `UPDATE ${this.q('app_automation_tokens')} SET ${this.q('revoked_at')} = ${this.p(1)}
        WHERE ${this.q('id')} = ${this.p(2)}`,
      [at, id],
    );
  }

  /** Recorded so a leaked token that is being used shows up as being used. */
  async touchAutomationToken(id: string, at: Date): Promise<void> {
    await this.runWrite(
      `UPDATE ${this.q('app_automation_tokens')} SET ${this.q('last_used_at')} = ${this.p(1)}
        WHERE ${this.q('id')} = ${this.p(2)}`,
      [at, id],
    );
  }

  private toAutomationToken(row: Record<string, unknown>): AutomationToken {
    return {
      id: String(row.id),
      appId: String(row.app_id),
      partnerId: String(row.partner_id),
      name: String(row.name),
      tokenHash: String(row.token_hash),
      capabilities: toList(row.capabilities) as AutomationToken['capabilities'],
      lastUsedAt: (row.last_used_at as Date | null) ?? null,
      expiresAt: (row.expires_at as Date | null) ?? null,
      revokedAt: (row.revoked_at as Date | null) ?? null,
    };
  }

  // --- versions --------------------------------------------------------------

  async versionsFor(appId: string): Promise<readonly AppVersion[]> {
    const rows = await this.executor.query<Record<string, unknown>>(
      `SELECT * FROM ${this.q('app_versions')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`,
      [appId],
    );
    return rows.map((row) => this.toVersion(row));
  }

  async findVersion(id: string): Promise<AppVersion | null> {
    const rows = await this.executor.query<Record<string, unknown>>(
      `SELECT * FROM ${this.q('app_versions')} WHERE ${this.q('id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL LIMIT 1`,
      [id],
    );
    return rows[0] ? this.toVersion(rows[0]) : null;
  }

  private toVersion(row: Record<string, unknown>): AppVersion {
    return {
      id: String(row.id),
      appId: String(row.app_id),
      name: String(row.name),
      message: (row.message as string | null) ?? null,
      status: String(row.status) as AppVersion['status'],
      scopes: toList(row.scopes),
      redirectUris: toList(row.redirect_uris),
      appUrl: (row.app_url as string | null) ?? null,
      webhookApiVersion: String(row.webhook_api_version),
      createdAt: row.created_at as Date,
      releasedAt: (row.released_at as Date | null) ?? null,
    };
  }

  async insertVersion(version: AppVersion): Promise<void> {
    const columns = [
      'id', 'handle', 'app_id', 'name', 'message', 'status', 'scopes',
      'redirect_uris', 'app_url', 'webhook_api_version', 'released_at',
    ];
    await this.executor.query(
      `INSERT INTO ${this.q('app_versions')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        version.id, version.id, version.appId, version.name, version.message, version.status,
        JSON.stringify(version.scopes), JSON.stringify(version.redirectUris),
        version.appUrl, version.webhookApiVersion, version.releasedAt,
      ],
    );
  }

  async saveVersion(version: AppVersion): Promise<void> {
    await this.runWrite(
      `UPDATE ${this.q('app_versions')} SET
         ${this.q('name')} = ${this.p(1)},
         ${this.q('message')} = ${this.p(2)},
         ${this.q('status')} = ${this.p(3)},
         ${this.q('scopes')} = ${this.p(4)},
         ${this.q('redirect_uris')} = ${this.p(5)},
         ${this.q('app_url')} = ${this.p(6)},
         ${this.q('webhook_api_version')} = ${this.p(7)},
         ${this.q('released_at')} = ${this.p(8)}
       WHERE ${this.q('id')} = ${this.p(9)}`,
      [
        version.name, version.message, version.status,
        JSON.stringify(version.scopes), JSON.stringify(version.redirectUris),
        version.appUrl, version.webhookApiVersion, version.releasedAt, version.id,
      ],
    );
  }

  // --- request logs ----------------------------------------------------------

  /** Batched insert: one statement per flush, not one per request. */
  async writeLogs(logs: readonly import('../domain/monitoring').AppRequestLog[]): Promise<void> {
    if (logs.length === 0) return;

    const columns = [
      'id', 'app_id', 'store_id', 'type', 'method', 'path', 'status',
      'duration_ms', 'api_version', 'deprecation', 'at',
    ];
    const rowSql = `(${columns.map(() => '?').join(', ')})`;
    const parameters = logs.flatMap((log) => [
      log.id, log.appId, log.storeId, log.type, log.method, log.path, log.status,
      log.durationMs, log.apiVersion, log.deprecation, log.at,
    ]);

    await this.executor.query(
      `INSERT INTO ${this.q('app_request_logs')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES ${logs.map(() => rowSql).join(', ')}`,
      parameters,
    );
  }

  /** One app's calls in a window, for its health page. */
  async logsFor(appId: string, since: Date, limit = 5000) {
    const rows = await this.executor.query<Record<string, unknown>>(
      `SELECT * FROM ${this.q('app_request_logs')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('at')} >= ${this.p(2)}
        ORDER BY ${this.q('at')} DESC
        LIMIT ${this.p(3)}`,
      [appId, since, limit],
    );
    return rows.map((row) => ({
      id: String(row.id),
      appId: String(row.app_id),
      storeId: String(row.store_id),
      type: String(row.type) as import('../domain/monitoring').LogType,
      method: String(row.method),
      path: String(row.path),
      status: Number(row.status),
      durationMs: Number(row.duration_ms),
      apiVersion: String(row.api_version),
      deprecation: (row.deprecation as string | null) ?? null,
      at: row.at as Date,
    }));
  }

  // --- scope approvals -------------------------------------------------------

  /** The scopes an operator has approved for this app. */
  async approvedScopesFor(appId: string): Promise<readonly string[]> {
    const rows = await this.executor.query<{ scope: string }>(
      `SELECT ${this.q('scope')} FROM ${this.q('app_scope_approvals')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('status')} = 'approved'
          AND ${this.q('deleted_at')} IS NULL`,
      [appId],
    );
    return rows.map((row) => row.scope);
  }

  /** Every decision on this app, approved and denied, for the review screen. */
  async decisionsFor(appId: string) {
    const rows = await this.executor.query<{
      id: string; scope: string; status: string; reason: string | null; decided_at: Date | null;
    }>(
      `SELECT * FROM ${this.q('app_scope_approvals')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('decided_at')} DESC`,
      [appId],
    );
    return rows.map((row) => ({
      id: row.id,
      scope: row.scope,
      status: row.status as 'approved' | 'denied',
      reason: row.reason,
      decidedAt: row.decided_at,
    }));
  }

  /**
   * Records a decision, replacing any earlier one for the same scope.
   *
   * Replaced rather than appended because the question "may this app have this
   * scope" has one current answer, and a screen that has to reduce a history to
   * find it will eventually reduce it differently from the check that enforces
   * it. The timeline keeps the history.
   */
  async recordDecision(input: {
    id: string;
    appId: string;
    scope: string;
    status: 'approved' | 'denied';
    decidedBy: string;
    reason: string | null;
    decidedAt: Date;
  }): Promise<void> {
    await this.runWrite(
      `DELETE FROM ${this.q('app_scope_approvals')}
        WHERE ${this.q('app_id')} = ${this.p(1)} AND ${this.q('scope')} = ${this.p(2)}`,
      [input.appId, input.scope],
    );

    const columns = ['id', 'handle', 'app_id', 'scope', 'status', 'decided_by', 'reason', 'decided_at'];
    await this.executor.query(
      `INSERT INTO ${this.q('app_scope_approvals')} (${columns.map((c) => this.q(c)).join(', ')})
       VALUES (${columns.map((_, index) => this.p(index + 1)).join(', ')})`,
      [
        input.id, input.id, input.appId, input.scope, input.status,
        input.decidedBy, input.reason, input.decidedAt,
      ],
    );
  }

  /**
   * Every app on the platform, with how many stores currently run it.
   *
   * The install count is what makes suspension a decision rather than a guess:
   * stopping an app installed on four hundred stores is a different act from
   * stopping one installed on none, and an operator should see which before
   * they click.
   */
  async allApps(): Promise<readonly (App & { installCount: number })[]> {
    const rows = await this.executor.query<AppRow & { install_count: number }>(
      `SELECT a.*, (
                SELECT COUNT(*) FROM ${this.q('app_installations')} i
                 WHERE i.${this.q('app_id')} = a.${this.q('id')}
                   AND i.${this.q('status')} = 'installed'
                   AND i.${this.q('deleted_at')} IS NULL
              ) AS install_count
         FROM ${this.q('apps')} a
        WHERE a.${this.q('deleted_at')} IS NULL
        ORDER BY a.${this.q('created_at')} DESC`,
      [],
    );
    return rows.map((row) => ({ ...toApp(row), installCount: Number(row.install_count ?? 0) }));
  }

  /** Apps with at least one restricted scope and no decision yet. */
  async awaitingReview(restricted: readonly string[]): Promise<readonly App[]> {
    if (restricted.length === 0) return [];
    const rows = await this.executor.query<AppRow>(
      `SELECT * FROM ${this.q('apps')} WHERE ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`,
      [],
    );
    const wanted = new Set(restricted);
    const pending: App[] = [];
    for (const row of rows) {
      const app = toApp(row);
      if (!app.requestedScopes.some((scope) => wanted.has(scope))) continue;
      const decided = new Set(await this.approvedScopesFor(app.id));
      if (app.requestedScopes.some((scope) => wanted.has(scope) && !decided.has(scope))) {
        pending.push(app);
      }
    }
    return pending;
  }

  /** Kills every token an app holds for one store. Used by uninstall. */
  async revokeTokensFor(appId: string, storeId: StoreId, at: Date): Promise<number> {
    return this.runWrite(
      `UPDATE ${this.q('app_tokens')} SET ${this.q('revoked_at')} = ${this.p(1)}
        WHERE ${this.q('app_id')} = ${this.p(2)} AND ${this.q('store_id')} = ${this.p(3)}
          AND ${this.q('revoked_at')} IS NULL`,
      [at, appId, storeId],
    );
  }
}

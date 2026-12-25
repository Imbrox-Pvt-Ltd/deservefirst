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

import { createHash, randomUUID } from 'node:crypto';

import type { AppHistoryKind, StoreId } from '@deservefirst/contracts';

import type { Allowed } from '../../core/lasting-access';
import type { QueryExecutor } from '../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import { keysetPage, type KeysetPage, type KeysetRequest } from '../../core/list-engine/keyset-page';
import { inWindow, type MergeWindow } from '../../core/list-engine/merged-page';
import { Query, add, and, as, col, compare, contains, count, escapeLikeTerm, inList, isNotNull, now, or, scalar, star } from '../../core/query';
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
  client_secret_at: Date | null;
  distribution_chosen_at: Date | null;
  webhook_url: string | null;
  webhook_secret: string | null;
  suspended_reason: string | null;
  navigation_icon: string | null;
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

/** The columns an insert and an update both write for a version. */
function versionColumns(version: AppVersion): Record<string, string | Date | null> {
  return {
    name: version.name,
    message: version.message,
    status: version.status,
    scopes: JSON.stringify(version.scopes),
    redirect_uris: JSON.stringify(version.redirectUris),
    app_url: version.appUrl,
    webhook_api_version: version.webhookApiVersion,
    released_at: version.releasedAt,
    app_name: version.appName ?? null,
    created_by: version.createdBy ?? null,
    released_by: version.releasedBy ?? null,
  };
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
    clientSecretAt: row.client_secret_at ?? null,
    distributionChosenAt: row.distribution_chosen_at ?? null,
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

/** One line of an app's history. */
export interface AppHappening {
  readonly appId: string;
  /** Null for what happened to the app itself. */
  readonly storeId: string | null;
  readonly kind: AppHistoryKind;
  readonly detail: string | null;
  readonly at: Date;
}

async function recordOn(query: Query, { appId, storeId, kind, detail, at }: AppHappening): Promise<void> {
  await query.table('app_history', { scope: 'none' }).insert([
    { id: randomUUID(), app_id: appId, store_id: storeId, kind, detail, created_at: at },
  ]);
}

const decisionOn = (row: Record<string, unknown>) => ({
  id: String(row.id),
  at: new Date(row.at as Date),
  kind: String(row.kind),
  detail: row.detail === null ? null : String(row.detail),
  appId: String(row.app_id),
  appName: String(row.app_name),
});

export class SqlAppRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Nothing declared scoped, and every read below says `scope: 'none'`.
     *
     * All eight tables are platform-scoped — see the file header. `apps` is the
     * clear case (an app exists above any store), and `app_installations` and
     * `app_tokens` are the sharp one: they carry a `store_id` and are still not
     * store-scoped, because they are the rows that DECIDE which store a caller
     * may touch. Putting them behind the store guard would be circular.
     *
     * Since Batch 32 the adapter refuses a table it has never heard of, so this
     * is stated at each site rather than arrived at by leaving a list short —
     * which is the whole point of B32-002. A `store_id` column that does not
     * mean "scoped by store" is exactly the case that used to look identical to
     * a forgotten declaration.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  /** See the constructor: the apps tables are platform-scoped, deliberately. */
  private table<TRow extends Record<string, unknown> = Record<string, unknown>>(
    name: string,
    alias?: string,
  ) {
    return this.query.table<TRow>(name, { scope: 'none', ...(alias ? { alias } : {}) });
  }

  // --- apps ------------------------------------------------------------------

  async findApp(id: string): Promise<App | null> {
    const row = await this.table<AppRow>('apps').where('id', id).whereNull('deleted_at').first();
    return row ? toApp(row) : null;
  }

  async findAppByClientId(clientId: string): Promise<App | null> {
    const row = await this.table<AppRow>('apps')
      .where('client_id', clientId)
      .whereNull('deleted_at')
      .first();
    return row ? toApp(row) : null;
  }

  async appsForPartner(partnerId: string): Promise<readonly App[]> {
    const rows = await this.table<AppRow>('apps')
      .where('partner_id', partnerId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map(toApp);
  }

  async insertApp(app: App): Promise<void> {
    await this.table('apps').insert([
      {
        id: app.id,
        partner_id: app.partnerId,
        name: app.name,
        handle: app.handle,
        status: app.status,
        distribution: app.distribution,
        app_url: app.appUrl,
        redirect_uris: JSON.stringify(app.redirectUris),
        requested_scopes: JSON.stringify(app.requestedScopes),
        client_id: app.clientId,
        client_secret_hash: app.clientSecretHash,
        client_secret_at: app.clientSecretAt ?? null,
        distribution_chosen_at: app.distributionChosenAt ?? null,
        webhook_url: app.webhookUrl,
        webhook_secret: app.webhookSecret,
        suspended_reason: app.suspendedReason,
        version: app.version,
      },
    ]);
  }

  /**
   * The version is the optimistic lock, in the WHERE — a stale write touches
   * nothing and `false` says so.
   */
  async updateApp(app: App, happened?: Pick<AppHappening, 'kind' | 'detail'>): Promise<boolean> {
    if (!happened) return this.writeApp(this.query, app);
    return this.query.transaction(async (tx) => {
      if (!(await this.writeApp(tx, app))) return false;
      await recordOn(tx, { ...happened, appId: app.id, storeId: null, at: new Date() });
      return true;
    });
  }

  /**
   * A release: the version is frozen and the app takes its name and addresses,
   * both or neither. Says which of the two somebody else was quicker with.
   */
  async release(app: App, version: AppVersion): Promise<'done' | 'app' | 'version'> {
    const lost = { app: new Error('app'), version: new Error('version') };
    try {
      await this.query.transaction(async (tx) => {
        if (!(await this.writeApp(tx, app))) throw lost.app;
        if (!(await this.writeUnreleased(tx, version))) throw lost.version;
      });
      return 'done';
    } catch (error) {
      if (error === lost.app) return 'app';
      if (error === lost.version) return 'version';
      throw error;
    }
  }

  /** A new secret in place of the old one, which stops at once. False when the app changed meanwhile. */
  async replaceSecret(id: string, version: number, hash: string, at: Date): Promise<boolean> {
    const changed = await this.table('apps')
      .where('id', id).where('version', version).whereNull('deleted_at')
      .update({ client_secret_hash: hash, client_secret_at: at, version: add(col('version'), 1) });
    return changed > 0;
  }

  private async writeApp(query: Query, app: App): Promise<boolean> {
    const affected = await query.table('apps', { scope: 'none' })
      .where('id', app.id)
      .where('version', app.version)
      .update({
        name: app.name,
        status: app.status,
        distribution: app.distribution,
        distribution_chosen_at: app.distributionChosenAt ?? null,
        app_url: app.appUrl,
        redirect_uris: JSON.stringify(app.redirectUris),
        requested_scopes: JSON.stringify(app.requestedScopes),
        webhook_url: app.webhookUrl,
        suspended_reason: app.suspendedReason,
        version: add(col('version'), 1),
      });
    return affected > 0;
  }

  // --- installations ---------------------------------------------------------

  async findInstallation(
    appId: string,
    storeId: StoreId,
    allowed?: Allowed,
  ): Promise<AppInstallation | null> {
    const row = await (allowed?.tx ?? this.query)
      .table<InstallationRow>('app_installations', { scope: 'none' })
      .where('app_id', appId)
      // Named explicitly, because this table is NOT store-scoped — the install
      // row is what decides store access, so it cannot sit behind that access.
      .where('store_id', storeId)
      .whereNull('deleted_at')
      .first();
    return row ? toInstallation(row) : null;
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
    const rows = await this.table<{ store_id: string }>('app_installations')
      .distinct()
      .select('store_id')
      .where('app_id', appId)
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => String(row.store_id));
  }

  /** Which apps one store has. */
  async appsInstalledOn(storeId: StoreId): Promise<readonly string[]> {
    const rows = await this.table<{ app_id: string }>('app_installations')
      .distinct().select('app_id').where('store_id', storeId).whereNull('deleted_at').get();
    return rows.map((row) => String(row.app_id));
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
      navigationIcon: string | null;
    }[]
  > {
    const rows = await this.table<
      InstallationRow & {
        app_name: string;
        app_handle: string;
        app_status: string;
        suspended_reason: string | null;
        navigation_icon: string | null;
      }
    >('app_installations', 'i')
      .select(
        star('i'),
        as(col('a.name'), 'app_name'),
        as(col('a.handle'), 'app_handle'),
        as(col('a.status'), 'app_status'),
        as(col('a.suspended_reason'), 'suspended_reason'),
        as(col('a.navigation_icon'), 'navigation_icon'),
      )
      .join('apps', compare(col('a.id'), '=', col('i.app_id')), 'a')
      .where('i.store_id', storeId)
      .whereNull('i.deleted_at')
      .orderBy('i.installed_at', 'DESC')
      .get();
    return rows.map((row) => ({
      installation: toInstallation(row),
      appName: row.app_name,
      appHandle: row.app_handle,
      appStatus: row.app_status,
      suspendedReason: row.suspended_reason,
      navigationIcon: row.navigation_icon,
    }));
  }

  async insertInstallation({ tx }: Allowed, installation: AppInstallation): Promise<void> {
    await tx.table('app_installations', { scope: 'none' }).insert([
      {
        id: installation.id,
        app_id: installation.appId,
        store_id: installation.storeId,
        status: installation.status,
        granted_scopes: JSON.stringify(installation.grantedScopes),
        version_id: installation.versionId,
        installed_at: installation.installedAt,
        uninstalled_at: installation.uninstalledAt,
      },
    ]);
  }

  /** Installed again, or with other scopes. False when it is not in the state `from` any more. */
  async reinstall(
    { tx }: Allowed,
    installation: AppInstallation,
    from: AppInstallation['status'],
  ): Promise<boolean> {
    const changed = await tx.table('app_installations', { scope: 'none' })
      .where('id', installation.id)
      .where('status', from)
      .update({
        status: 'installed',
        granted_scopes: JSON.stringify(installation.grantedScopes),
        version_id: installation.versionId,
        installed_at: installation.installedAt,
        uninstalled_at: null,
      });
    return changed > 0;
  }

  /** Ends it, whether it was installed or paused. False when somebody already did. */
  async endInstallation({ id, appId, storeId }: AppInstallation, at: Date): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      const changed = await tx.table('app_installations', { scope: 'none' })
        .where('id', id)
        .where('status', '<>', 'uninstalled')
        .update({ status: 'uninstalled', uninstalled_at: at });
      if (changed === 0) return false;
      await recordOn(tx, { appId, storeId, kind: 'uninstalled', detail: null, at });
      return true;
    });
  }

  // --- history ---------------------------------------------------------------

  /** Inside the consent it belongs to, so that neither is kept without the other. */
  recordHappening({ tx }: Allowed, happening: AppHappening): Promise<void> {
    return recordOn(tx, happening);
  }

  /**
   * What happened to one app, newest first.
   *
   * The caller has already found this app to be the asker's: nothing here
   * knows whose it is. A store is named by what anybody can see of it, and not
   * by who owns it.
   */
  async historyOf(
    appId: string,
    request: KeysetRequest & { readonly text: string; readonly kind: AppHistoryKind | null },
  ): Promise<KeysetPage<AppHappening & { id: string; storeName: string | null; storeHandle: string | null }>> {
    const statement = this.table('app_history', 'h')
      .select(star('h'), as(col('s.name'), 'store_name'), as(col('s.handle'), 'store_handle'))
      .leftJoin('stores', compare(col('s.id'), '=', col('h.store_id')), 's')
      .where('h.app_id', appId);
    if (request.kind) statement.where('h.kind', request.kind);
    if (request.text) {
      const term = escapeLikeTerm(request.text);
      const byDomain = await this.storesOnDomain(await this.storesWithApp(appId), request.text);
      statement.whereCondition(or(
        contains('s.name', term),
        contains('s.handle', term),
        ...(byDomain.length > 0 ? [inList(col('h.store_id'), byDomain)] : []),
      ));
    }
    const page = await keysetPage(statement, 'h', 'created_at', request);
    return {
      ...page,
      nodes: page.nodes.map((row) => ({
        id: String(row.id),
        appId: String(row.app_id),
        storeId: row.store_id ? String(row.store_id) : null,
        kind: String(row.kind) as AppHistoryKind,
        detail: row.detail === null ? null : String(row.detail),
        at: new Date(row.created_at as Date),
        storeName: row.store_name === null ? null : String(row.store_name),
        storeHandle: row.store_handle === null ? null : String(row.store_handle),
      })),
    };
  }

  /** Of these stores, the ones whose own domain has this in it. The stores are named, as every read of theirs is. */
  private async storesOnDomain(stores: readonly string[], text: string): Promise<readonly string[]> {
    if (stores.length === 0) return [];
    const rows = await this.table<{ store_id: string }>('store_domains')
      .distinct()
      .select('store_id')
      .whereIn('store_id', stores)
      .whereContains('host', escapeLikeTerm(text))
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => String(row.store_id));
  }

  /** The decisions somebody else made about this partner's apps, for their notifications. */
  async stopsFor(partnerId: string, window: MergeWindow) {
    const rows = await inWindow(
      this.table('app_history', 'h')
        .select(as(col('h.id'), 'id'), as(col('h.created_at'), 'at'), as(col('h.kind'), 'kind'), as(col('h.detail'), 'detail'), as(col('a.id'), 'app_id'), as(col('a.name'), 'app_name'))
        .join('apps', compare(col('a.id'), '=', col('h.app_id')), 'a')
        .where('a.partner_id', partnerId)
        .whereNull('a.deleted_at')
        .whereIn('h.kind', ['suspended', 'reactivated']),
      'h.created_at', 'h.id', window,
    ).get();
    return rows.map(decisionOn);
  }

  async scopeAnswersFor(partnerId: string, window: MergeWindow) {
    const rows = await inWindow(
      this.table('app_scope_approvals', 'd')
        .select(as(col('d.id'), 'id'), as(col('d.decided_at'), 'at'), as(col('d.status'), 'kind'), as(col('d.reason'), 'detail'), as(col('d.scope'), 'scope'), as(col('a.id'), 'app_id'), as(col('a.name'), 'app_name'))
        .join('apps', compare(col('a.id'), '=', col('d.app_id')), 'a')
        .where('a.partner_id', partnerId)
        .whereNull('a.deleted_at')
        .whereNull('d.deleted_at')
        .whereNotNull('d.decided_at'),
      'd.decided_at', 'd.id', window,
    ).get();
    return rows.map((row) => ({ ...decisionOn(row), scope: String(row.scope) }));
  }

  // --- the icon ---------------------------------------------------------------

  async iconOf(appId: string): Promise<string | null> {
    const row = await this.table<{ navigation_icon: string | null }>('apps')
      .select('navigation_icon').where('id', appId).whereNull('deleted_at').first();
    return row?.navigation_icon ?? null;
  }

  /** The partner stands in the WHERE: an app is changed by its own organization or not at all. */
  async saveIcon(appId: string, partnerId: string, icon: string | null): Promise<boolean> {
    const own = () => this.table('apps').where('id', appId).where('partner_id', partnerId).whereNull('deleted_at');
    await own().update({ navigation_icon: icon });
    // The same icon again changes no row and is not a refusal.
    return (await own().select('id').first()) !== null;
  }

  // --- authorization codes ---------------------------------------------------

  async insertCode({ tx }: Allowed, code: AuthorizationCode): Promise<void> {
    await tx.table('app_authorization_codes', { scope: 'none' }).insert([
      {
        // The code doubles as the row id: it is unique, unguessable, and this
        // removes a second identifier that would have to be kept in step.
        id: code.code,
        code: code.code,
        app_id: code.appId,
        store_id: code.storeId,
        user_id: code.userId,
        redirect_uri: code.redirectUri,
        scopes: JSON.stringify(code.scopes),
        token_type: code.tokenType,
        state: code.state,
        code_challenge: code.codeChallenge,
        code_challenge_method: code.codeChallengeMethod,
        expires_at: code.expiresAt,
        used_at: code.usedAt,
      },
    ]);
  }

  async findCode(code: string): Promise<AuthorizationCode | null> {
    const row = await this.table<CodeRow>('app_authorization_codes').where('code', code).first();
    return row ? toCode(row) : null;
  }

  /**
   * Marks a code used, and reports whether THIS caller was the one who did it.
   *
   * The `used_at IS NULL` predicate is the single-use guarantee, not the check
   * in the domain: two exchanges arriving together would both pass a read-then-
   * write check, and exactly one can win this UPDATE.
   */
  async claimCode({ tx }: Allowed, code: string, at: Date): Promise<boolean> {
    const affected = await tx.table('app_authorization_codes', { scope: 'none' })
      .where('code', code)
      // The single-use guarantee, in the WHERE. Two exchanges arriving together
      // would both pass a read-then-write check; exactly one wins this UPDATE.
      .whereNull('used_at')
      .update({ used_at: at });
    return affected > 0;
  }

  // --- tokens ----------------------------------------------------------------

  async insertToken({ tx }: Allowed, token: AppToken): Promise<void> {
    await tx.table('app_tokens', { scope: 'none' }).insert([
      {
        id: token.id,
        app_id: token.appId,
        store_id: token.storeId,
        token_type: token.tokenType,
        user_id: token.userId,
        token_hash: token.tokenHash,
        scopes: JSON.stringify(token.scopes),
        expires_at: token.expiresAt,
        revoked_at: token.revokedAt,
      },
    ]);
  }

  async findTokenByHash(hash: string): Promise<AppToken | null> {
    const row = await this.table<TokenRow>('app_tokens').where('token_hash', hash).first();
    return row ? toToken(row) : null;
  }

  // --- automation tokens -----------------------------------------------------

  async insertAutomationToken({ tx }: Allowed, token: AutomationToken): Promise<void> {
    await tx.table('app_automation_tokens', { scope: 'none' }).insert([
      {
        id: token.id,
        handle: token.id,
        app_id: token.appId,
        partner_id: token.partnerId,
        name: token.name,
        token_hash: token.tokenHash,
        capabilities: JSON.stringify(token.capabilities),
        last_used_at: token.lastUsedAt,
        expires_at: token.expiresAt,
        revoked_at: token.revokedAt,
      },
    ]);
  }

  async findAutomationTokenByHash(hash: string): Promise<AutomationToken | null> {
    const row = await this.table('app_automation_tokens')
      .where('token_hash', hash)
      .whereNull('deleted_at')
      .first();
    return row ? this.toAutomationToken(row) : null;
  }

  async automationTokensFor(appId: string): Promise<readonly AutomationToken[]> {
    const rows = await this.table('app_automation_tokens')
      .where('app_id', appId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toAutomationToken(row));
  }

  async revokeAutomationToken(id: string, at: Date): Promise<void> {
    await this.table('app_automation_tokens').where('id', id).update({ revoked_at: at });
  }

  /** Recorded so a leaked token that is being used shows up as being used. */
  async touchAutomationToken(id: string, at: Date): Promise<void> {
    await this.table('app_automation_tokens').where('id', id).update({ last_used_at: at });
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
    const rows = await this.table('app_versions')
      .where('app_id', appId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toVersion(row));
  }

  async findVersion(id: string): Promise<AppVersion | null> {
    const row = await this.table('app_versions').where('id', id).whereNull('deleted_at').first();
    return row ? this.toVersion(row) : null;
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
      appName: (row.app_name as string | null) ?? null,
      createdBy: (row.created_by as string | null) ?? null,
      releasedBy: (row.released_by as string | null) ?? null,
    };
  }

  /** False when this many wait for a release already. The app's row is held first, so two are counted in turn. */
  async insertVersion(version: AppVersion, mostUnreleased: number): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      await tx.table('apps', { scope: 'none' }).where('id', version.appId).update({ updated_at: now() });
      const versions = () => tx.table<Record<string, unknown>>('app_versions', { scope: 'none' })
        .where('app_id', version.appId).whereNull('deleted_at');
      const last = await versions().select('released_at').whereNotNull('released_at').orderBy('released_at', 'DESC').first();
      const waiting = versions().where('status', '<>', 'released');
      if (last) waiting.where('created_at', '>', last.released_at as Date);
      if ((await waiting.count()) >= mostUnreleased) return false;
      await tx.table('app_versions', { scope: 'none' }).insert([
        { id: version.id, handle: version.id, app_id: version.appId, ...versionColumns(version) },
      ]);
      return true;
    });
  }

  /** Whether this partner made the store and it is still in the partner's own organization. */
  async madeByPartner(partnerId: string, storeId: StoreId): Promise<boolean> {
    const row = await this.table('partner_store_links', 'l')
      .select('l.id')
      .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
      .join('stores', and(
        compare(col('s.id'), '=', col('l.store_id')),
        compare(col('s.organization_id'), '=', col('p.organization_id')),
      ), 's')
      .where('l.partner_id', partnerId)
      .where('l.store_id', storeId)
      .whereCondition(or(compare(col('l.created_by_partner'), '=', true), isNotNull(col('l.transferred_at'))))
      .whereNull('l.deleted_at').whereNull('s.deleted_at').whereNull('p.deleted_at')
      .first();
    return row !== null;
  }

  /** Not a released one: a version released meanwhile is what merchants consented to, and stays. */
  async saveUnreleased(version: AppVersion): Promise<boolean> {
    return this.query.transaction((tx) => this.writeUnreleased(tx, version));
  }

  /** Inside a transaction: a release and the line about it in the app's history are one write. */
  private async writeUnreleased(tx: Query, version: AppVersion): Promise<boolean> {
    const changed = await tx.table('app_versions', { scope: 'none' })
      .where('id', version.id)
      .where('status', '<>', 'released')
      .update(versionColumns(version));
    if (changed > 0 && version.status === 'released') {
      await recordOn(tx, {
        appId: version.appId, storeId: null, kind: 'version-released', detail: version.name,
        at: version.releasedAt ?? new Date(),
      });
    }
    return changed > 0;
  }

  // --- request logs ----------------------------------------------------------

  /** Batched insert: one statement per flush, not one per request. */
  async writeLogs(logs: readonly import('../domain/monitoring').AppRequestLog[]): Promise<void> {
    if (logs.length === 0) return;

    /**
     * Still one statement per flush. It was hand-assembled — a row template
     * repeated and a flat parameter list built beside it, which is the shape
     * that has to stay in step by hand. The adapter takes the rows.
     *
     * Note the `?` in that template: it was a MySQL placeholder written
     * directly, so this statement could never have run on Postgres at all.
     */
    await this.table('app_request_logs').insert(
      logs.map((log) => ({
        id: log.id,
        app_id: log.appId,
        store_id: log.storeId,
        type: log.type,
        method: log.method,
        path: log.path,
        status: log.status,
        duration_ms: log.durationMs,
        api_version: log.apiVersion,
        deprecation: log.deprecation,
        at: log.at,
      })),
    );
  }

  /** One app's calls in a window, for its health page. */
  async logsFor(appId: string, since: Date, limit = 5000) {
    const rows = await this.table('app_request_logs')
      .where('app_id', appId)
      .where('at', '>=', since)
      .orderBy('at', 'DESC')
      .limit(limit)
      .get();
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
    const rows = await this.table<{ scope: string }>('app_scope_approvals')
      .select('scope')
      .where('app_id', appId)
      .where('status', 'approved')
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => String(row.scope));
  }

  /** Every decision on this app, approved and denied, for the review screen. */
  async decisionsFor(appId: string) {
    const rows = await this.table<{
      id: string; scope: string; status: string; reason: string | null; decided_at: Date | null;
    }>('app_scope_approvals')
      .where('app_id', appId)
      .whereNull('deleted_at')
      .orderBy('decided_at', 'DESC')
      .get();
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
    await this.table('app_scope_approvals')
      .where('app_id', input.appId)
      .where('scope', input.scope)
      .delete();

    await this.table('app_scope_approvals').insert([
      {
        id: input.id,
        handle: input.id,
        app_id: input.appId,
        scope: input.scope,
        status: input.status,
        decided_by: input.decidedBy,
        reason: input.reason,
        decided_at: input.decidedAt,
      },
    ]);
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
    /**
     * The install count is a correlated subquery compiled into THIS statement's
     * binder, so its `installed` binds in the order the SELECT list reaches it
     * — ahead of anything in the outer WHERE. That ordering is why `scalar`
     * takes a builder rather than a string.
     */
    const installCount = scalar(
      this.table('app_installations', 'i')
        .select(count())
        .whereCondition(compare(col('i.app_id'), '=', col('a.id')))
        .where('i.status', 'installed')
        .whereNull('i.deleted_at'),
    );

    const rows = await this.table<AppRow & { install_count: number }>('apps', 'a')
      .select(star('a'), as(installCount, 'install_count'))
      .whereNull('a.deleted_at')
      .orderBy('a.created_at', 'DESC')
      .get();
    return rows.map((row) => ({ ...toApp(row), installCount: Number(row.install_count ?? 0) }));
  }

  /** Apps with at least one restricted scope and no decision yet. */
  async awaitingReview(restricted: readonly string[]): Promise<readonly App[]> {
    if (restricted.length === 0) return [];
    const rows = await this.table<AppRow>('apps')
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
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
    return this.table('app_tokens')
      .where('app_id', appId)
      .where('store_id', storeId)
      // Already-revoked tokens are left alone, so the count is what THIS call
      // killed rather than everything the app ever held here.
      .whereNull('revoked_at')
      .update({ revoked_at: at });
  }
}

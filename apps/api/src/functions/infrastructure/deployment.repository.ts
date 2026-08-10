/**
 * Functions · infrastructure/deployment.repository.ts
 * Storage for deployed functions.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import { Query } from '../../core/query';
import type { FunctionDeployment } from '../application/registry';

interface DeploymentRow extends Record<string, unknown> {
  id: string;
  app_id: string;
  point: string;
  name: string;
  wasm_base64: string;
  timeout_ms: number;
  memory_pages: number;
  status: string;
  disabled_reason: string | null;
}

export class SqlDeploymentRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Nothing declared scoped, and the read below says so.
     *
     * `function_deployments` is platform-scoped: a deployment belongs to an
     * APP, and an app exists above any store — the same reasoning as the apps
     * tables next door. `forPoint` in particular is a platform-wide question,
     * because an extension point has to gather every function attached to it
     * before it can decide which apply.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  private deployments() {
    return this.query.table<DeploymentRow>('function_deployments', { scope: 'none' });
  }

  private toDomain(row: DeploymentRow): FunctionDeployment {
    return {
      id: row.id,
      appId: row.app_id,
      point: row.point,
      name: row.name,
      wasmBase64: row.wasm_base64,
      timeoutMs: Number(row.timeout_ms),
      memoryPages: Number(row.memory_pages),
      status: row.status as FunctionDeployment['status'],
      disabledReason: row.disabled_reason,
    };
  }

  async forPoint(point: string): Promise<readonly FunctionDeployment[]> {
    const rows = await this.deployments()
      .where('point', point)
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async forApp(appId: string): Promise<readonly FunctionDeployment[]> {
    const rows = await this.deployments()
      .where('app_id', appId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async insert(deployment: FunctionDeployment): Promise<void> {
    await this.deployments().insert([
      {
        id: deployment.id,
        handle: deployment.id,
        app_id: deployment.appId,
        point: deployment.point,
        name: deployment.name,
        wasm_base64: deployment.wasmBase64,
        timeout_ms: deployment.timeoutMs,
        memory_pages: deployment.memoryPages,
        status: deployment.status,
        disabled_reason: deployment.disabledReason,
      },
    ]);
  }

  /**
   * This branched on the dialect to decide whether to go through `query` or
   * `execute` — and the Postgres arm used `query`, which reports rows rather
   * than an affected count, so the write could not have told anybody it
   * changed nothing. The adapter picks the writer and reports what it touched.
   */
  async save(deployment: FunctionDeployment): Promise<void> {
    await this.deployments().where('id', deployment.id).update({
      status: deployment.status,
      disabled_reason: deployment.disabledReason,
    });
  }
}

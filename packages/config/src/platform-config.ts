/**
 * Config · platform-config.ts
 * Platform-wide runtime configuration schema and loader. Every adapter choice
 * (§5.5) and scale lever (§7) is selected here, so swapping an implementation is
 * configuration rather than a call-site change.
 * Layer: config (no framework; reads process.env only).
 */

export type DatabaseDriver = 'postgres';

export interface PlatformConfig {
  readonly env: 'development' | 'test' | 'production';
  readonly database: {
    /**
     * Postgres only in production (decision D7). Row-level security is the
     * isolation guarantee; a driver without RLS would be a hole, not a fallback.
     */
    readonly driver: DatabaseDriver;
    readonly url: string;
    /** Shard directory is resolved at runtime; a single shard is Stage 1 (§11.3). */
    readonly shardCount: number;
  };
  readonly redis: {
    readonly url: string;
  };
  readonly adapters: {
    readonly storage: 'local' | 's3';
    readonly email: 'log' | 'smtp' | 'ses';
    readonly queue: 'memory' | 'bullmq';
    readonly search: 'postgres' | 'opensearch';
    readonly auth: 'internal' | 'managed';
  };
  readonly observability: {
    readonly serviceName: string;
    readonly otlpEndpoint?: string;
  };
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function integer(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`Environment variable ${name} must be an integer, got "${raw}"`);
  }
  return parsed;
}

/**
 * The environment, or a refusal to guess it.
 *
 * Every safeguard is relaxed by the word `development`, never by a missing
 * one: a server where nobody set this is a server, and has to be safe. `prod`
 * or `staging` is a word somebody meant something by, so it stops the start.
 */
export function platformEnv(value: string | undefined): PlatformConfig['env'] {
  const env = value?.trim() || 'production';
  if (env === 'development' || env === 'test' || env === 'production') return env;
  throw new Error(
    `NODE_ENV is "${env}". Use production for anything other people can reach, or development or test.`,
  );
}

/**
 * The address to listen on: this machine, unless `HOST` names another.
 *
 * A development process hands out password-reset links to anybody who can
 * reach it, so it does not leave this machine. What other people can reach
 * runs with NODE_ENV=production.
 */
export function listenHost(env: Readonly<Record<string, string | undefined>>): string {
  const host = env.HOST?.trim() || '127.0.0.1';
  const local = host === 'localhost' || host === '::1' || /^127(\.\d+){3}$/.test(host);
  if (!local && platformEnv(env.NODE_ENV) !== 'production') {
    throw new Error(
      `HOST is ${host}, which other machines can reach, and NODE_ENV is not production. ` +
        'Set NODE_ENV=production, or remove HOST.',
    );
  }
  return host;
}

export function loadPlatformConfig(): PlatformConfig {
  const env = platformEnv(process.env.NODE_ENV);

  return {
    env,
    database: {
      driver: 'postgres',
      url: required('DATABASE_URL', 'postgres://localhost:5432/deservefirst'),
      shardCount: integer('DATABASE_SHARD_COUNT', 1),
    },
    redis: {
      url: required('REDIS_URL', 'redis://localhost:6379'),
    },
    adapters: {
      storage: (process.env.STORAGE_ADAPTER ?? 'local') as PlatformConfig['adapters']['storage'],
      email: (process.env.EMAIL_ADAPTER ?? 'log') as PlatformConfig['adapters']['email'],
      queue: (process.env.QUEUE_ADAPTER ?? 'memory') as PlatformConfig['adapters']['queue'],
      search: (process.env.SEARCH_ADAPTER ?? 'postgres') as PlatformConfig['adapters']['search'],
      auth: (process.env.AUTH_ADAPTER ?? 'internal') as PlatformConfig['adapters']['auth'],
    },
    observability: {
      serviceName: process.env.OTEL_SERVICE_NAME ?? 'deservefirst-api',
      otlpEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
    },
  };
}

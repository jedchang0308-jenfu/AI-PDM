import type { SqliteDatabase } from "@/lib/db-provider";
import { getDb } from "@/lib/db";
import { PDM_RUNTIME_POOL_MAX, resolveCloudSqlRuntimeConfig } from "@/lib/cloud-sql-contract";
import type { CloudSqlStartupTarget } from "@/lib/cloud-sql-contract";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { createHash } from "node:crypto";
import { recordPdmDiagnosticDatabaseQuery } from "@/lib/pdm-short-lived-permission-diagnostic";
import { aiNativeDatabase } from "@/lib/ai-native-context";

export type AsyncDatabaseProviderKind = "sqlite" | "postgres";
type RuntimeAsyncDatabaseProviderKind = AsyncDatabaseProviderKind | "cloud_sql_postgres";
export type AsyncDatabaseQueryParams = readonly unknown[] | Record<string, unknown>;
export type AsyncDatabaseTransactionOptions = {
  /** External adapters can require explicit operation readback before retries. */
  retrySerialization?: boolean;
  serializable?: boolean;
  isolationLevel?: "read_committed" | "repeatable_read" | "serializable";
  readOnly?: boolean;
};

export function resolvePdmAsyncDatabaseSearchPath(
  environment: Readonly<Record<string, string | undefined>> = process.env
) {
  const localPrincipalSandbox = environment.NODE_ENV === "development" &&
    environment.PDM_LOCAL_PRINCIPAL_SANDBOX === "1";
  return environment.DEV010_N2_DATABASE_BOUNDARY === "required" || localPrincipalSandbox
    ? "ai_pdm_core,pg_catalog"
    : undefined;
}

function isRetryablePostgresTransactionError(error: unknown) {
  const candidate = error as { code?: unknown } | null;
  return candidate?.code === "40001" || candidate?.code === "40P01";
}

export interface AsyncDatabaseClient {
  readonly kind: AsyncDatabaseProviderKind;
  /** Present only on a pinned PostgreSQL transaction client. */
  readonly transactionScope?: "postgres";
  query<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T[]>;
  queryOne<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T | null>;
  execute(sql: string, params?: AsyncDatabaseQueryParams): Promise<void>;
  transaction<T>(
    fn: (client: AsyncDatabaseClient) => T | Promise<T>,
    options?: AsyncDatabaseTransactionOptions
  ): Promise<T>;
  close(): Promise<void>;
}

export type CreateAsyncDatabaseClientInput =
  | {
      kind: "sqlite";
      database: SqliteDatabase;
    }
  | {
      kind: "postgres";
      connectionString?: string;
      poolerMode?: string;
      maxConnections?: number;
      connectionTimeoutMillis?: number;
      idleTimeoutMillis?: number;
      statementTimeoutMillis?: number;
      queryTimeoutMillis?: number;
      applicationName?: string;
      searchPath?: string;
    }
  | {
      kind: "cloud_sql_postgres";
      host: "127.0.0.1";
      port: number;
      database: string;
      user: string;
      maxConnections: number;
      connectionTimeoutMillis: number;
      idleTimeoutMillis: number;
      statementTimeoutMillis: number;
      queryTimeoutMillis: number;
      applicationName?: string;
      searchPath?: string;
      startupTarget?: CloudSqlStartupTarget;
    };

function normalizeSqliteQuery(sql: string) {
  return sql.replace(/\bai_pdm_core\./gu, "");
}

function bindAll<T>(database: SqliteDatabase, sql: string, params: AsyncDatabaseQueryParams | undefined): T[] {
  const statement = database.prepare(normalizeSqliteQuery(sql));
  if (!params) {
    return statement.all() as T[];
  }
  if (Array.isArray(params)) {
    return statement.all(...params) as T[];
  }
  return statement.all(params) as T[];
}

function bindGet<T>(database: SqliteDatabase, sql: string, params: AsyncDatabaseQueryParams | undefined): T | null {
  const statement = database.prepare(normalizeSqliteQuery(sql));
  const row = !params ? statement.get() : Array.isArray(params) ? statement.get(...params) : statement.get(params);
  return (row ?? null) as T | null;
}

function bindRun(database: SqliteDatabase, sql: string, params: AsyncDatabaseQueryParams | undefined): void {
  const statement = database.prepare(normalizeSqliteQuery(sql));
  if (!params) {
    statement.run();
    return;
  }
  if (Array.isArray(params)) {
    statement.run(...params);
    return;
  }
  statement.run(params);
}

function normalizePostgresQuery(sql: string, params: AsyncDatabaseQueryParams | undefined) {
  if (!params) {
    return { text: sql, values: [] };
  }
  if (Array.isArray(params)) {
    return { text: sql, values: [...params] };
  }

  const namedParams = params as Record<string, unknown>;
  const indexes = new Map<string, number>();
  const values: unknown[] = [];
  const text = sql.replace(/(?<!:)([:@])([A-Za-z_][A-Za-z0-9_]*)/gu, (_match, _prefix: string, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(namedParams, name)) {
      throw new Error(`POSTGRES_NAMED_PARAMETER_MISSING: ${name}`);
    }

    const existing = indexes.get(name);
    if (existing) {
      return `$${existing}`;
    }

    values.push(namedParams[name]);
    const index = values.length;
    indexes.set(name, index);
    return `$${index}`;
  });

  return { text, values };
}

async function runPostgresQuery<T extends QueryResultRow>(
  queryable: Pick<Pool | PoolClient, "query">,
  sql: string,
  params: AsyncDatabaseQueryParams | undefined
): Promise<T[]> {
  const query = normalizePostgresQuery(sql, params);
  recordPdmDiagnosticDatabaseQuery(sql);
  const result = await queryable.query<T>(query.text, query.values);
  return result.rows;
}

class SQLiteTransactionClient implements AsyncDatabaseClient {
  readonly kind = "sqlite";

  constructor(private readonly database: SqliteDatabase) {}

  async query<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T[]> {
    return bindAll<T>(this.database, sql, params);
  }

  async queryOne<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T | null> {
    return bindGet<T>(this.database, sql, params);
  }

  async execute(sql: string, params?: AsyncDatabaseQueryParams): Promise<void> {
    bindRun(this.database, sql, params);
  }

  async transaction<T>(
    fn: (client: AsyncDatabaseClient) => T | Promise<T>,
    _options?: AsyncDatabaseTransactionOptions
  ): Promise<T> {
    // A transaction client is already inside the outer transaction.  Keeping
    // this passthrough preserves callers that compose repository transactions
    // without opening a second SQLite transaction.
    return await fn(this);
  }

  async close(): Promise<void> {
    return;
  }
}

export class SQLiteAsyncDatabaseClient implements AsyncDatabaseClient {
  readonly kind = "sqlite";
  private transactionTail: Promise<void> = Promise.resolve();

  constructor(private readonly database: SqliteDatabase) {}

  async query<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T[]> {
    return bindAll<T>(this.database, sql, params);
  }

  async queryOne<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T | null> {
    return bindGet<T>(this.database, sql, params);
  }

  async execute(sql: string, params?: AsyncDatabaseQueryParams): Promise<void> {
    bindRun(this.database, sql, params);
  }

  async transaction<T>(
    fn: (client: AsyncDatabaseClient) => T | Promise<T>,
    _options?: AsyncDatabaseTransactionOptions
  ): Promise<T> {
    // better-sqlite3 exposes one connection to the Next runtime.  Awaited
    // repository work can otherwise interleave two BEGIN IMMEDIATE scopes on
    // that connection, causing a generic 400 (or partial state) under two-tab
    // races.  Queue top-level transactions and expose a separate nested client
    // so only the outer scope owns BEGIN/COMMIT/ROLLBACK.
    const previous = this.transactionTail;
    let release!: () => void;
    this.transactionTail = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const result = await fn(new SQLiteTransactionClient(this.database));
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    return;
  }
}

class PostgresTransactionClient implements AsyncDatabaseClient {
  readonly kind = "postgres";
  readonly transactionScope = "postgres";

  constructor(private readonly client: PoolClient) {}

  async query<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T[]> {
    return runPostgresQuery<T & QueryResultRow>(this.client, sql, params) as Promise<T[]>;
  }

  async queryOne<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params?: AsyncDatabaseQueryParams): Promise<void> {
    await runPostgresQuery<QueryResultRow>(this.client, sql, params);
  }

  async transaction<T>(
    fn: (client: AsyncDatabaseClient) => T | Promise<T>,
    _options?: AsyncDatabaseTransactionOptions
  ): Promise<T> {
    return await fn(this);
  }

  async close(): Promise<void> {
    return;
  }
}

export class PostgresAsyncDatabaseClient implements AsyncDatabaseClient {
  readonly kind = "postgres";
  private readonly pool: Pool;
  private readonly startupTarget: CloudSqlStartupTarget | undefined;
  private startupReadback: Promise<void> | null = null;

  constructor(input: Extract<CreateAsyncDatabaseClientInput, { kind: "postgres" | "cloud_sql_postgres" }>) {
    if (input.kind === "postgres") {
      this.startupTarget = undefined;
      const connectionString = input.connectionString?.trim();
      if (!connectionString) throw new Error("POSTGRES_CONNECTION_STRING_REQUIRED");
      this.pool = new Pool({
        application_name: input.applicationName ?? "ai-pdm-postgres-runtime",
        connectionString,
        max: input.maxConnections ?? PDM_RUNTIME_POOL_MAX,
        connectionTimeoutMillis: input.connectionTimeoutMillis ?? 10_000,
        idleTimeoutMillis: input.idleTimeoutMillis ?? 600_000,
        options: input.searchPath ? `-c search_path=${input.searchPath}` : undefined,
        statement_timeout: input.statementTimeoutMillis ?? 30_000,
        query_timeout: input.queryTimeoutMillis ?? 35_000
      });
      return;
    }

    if (input.host !== "127.0.0.1") throw new Error("CLOUD_SQL_PROXY_LOCALHOST_REQUIRED");
    if (!Number.isInteger(input.maxConnections) || input.maxConnections < 1 || input.maxConnections > PDM_RUNTIME_POOL_MAX) {
      throw new Error("CLOUD_SQL_POOL_MAX_INVALID");
    }
    this.startupTarget = input.startupTarget;
    this.pool = new Pool({
      host: input.host,
      port: input.port,
      database: input.database,
      user: input.user,
      password: undefined,
      ssl: false,
      max: input.maxConnections,
      connectionTimeoutMillis: input.connectionTimeoutMillis,
      idleTimeoutMillis: input.idleTimeoutMillis,
      statement_timeout: input.statementTimeoutMillis,
      query_timeout: input.queryTimeoutMillis,
      application_name: input.applicationName ?? "ai-pdm-cloud-run",
      options: input.searchPath ? `-c search_path=${input.searchPath}` : undefined
    });
  }

  private async assertStartupReady(): Promise<void> {
    const target = this.startupTarget;
    if (!target) return;
    this.startupReadback ??= (async () => {
      const result = await this.pool.query<{
        database: string;
        environment_marker: string | null;
        postgres_major: number;
        schema_ready: boolean;
        user: string;
      }>(`SELECT
        current_database() AS database,
        current_user AS user,
        current_setting('server_version_num')::integer / 10000 AS postgres_major,
        to_regnamespace($1) IS NOT NULL AS schema_ready,
        pg_catalog.shobj_description(database.oid, 'pg_database') AS environment_marker
      FROM pg_catalog.pg_database AS database
      WHERE database.datname = current_database()`, [target.schema]);
      const row = result.rows[0];
      if (
        !row ||
        row.database !== target.database ||
        row.user !== target.user ||
        Number(row.postgres_major) !== target.postgresMajor ||
        row.schema_ready !== true ||
        row.environment_marker !== target.environmentMarker
      ) throw new Error("DEV010_N1C_AI_PDM_DATABASE_READBACK_MISMATCH");
    })();
    await this.startupReadback;
  }

  async query<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T[]> {
    await this.assertStartupReady();
    return runPostgresQuery<T & QueryResultRow>(this.pool, sql, params) as Promise<T[]>;
  }

  async queryOne<T>(sql: string, params?: AsyncDatabaseQueryParams): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params?: AsyncDatabaseQueryParams): Promise<void> {
    await this.assertStartupReady();
    await runPostgresQuery<QueryResultRow>(this.pool, sql, params);
  }

  async transaction<T>(
    fn: (client: AsyncDatabaseClient) => T | Promise<T>,
    options?: AsyncDatabaseTransactionOptions
  ): Promise<T> {
    await this.assertStartupReady();
    const client = await this.pool.connect();
    const isolationLevel = options?.serializable ? "SERIALIZABLE" : options?.isolationLevel === "repeatable_read" ? "REPEATABLE READ" : options?.isolationLevel === "serializable" ? "SERIALIZABLE" : options?.isolationLevel === "read_committed" ? "READ COMMITTED" : null;
    const retrySerializable = isolationLevel === "SERIALIZABLE" && !options?.readOnly && options?.retrySerialization !== false;
    const maxAttempts = retrySerializable ? 3 : 1;
    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const begin = isolationLevel ? `BEGIN ISOLATION LEVEL ${isolationLevel}` : "BEGIN";
          await client.query(options?.readOnly ? `${begin} READ ONLY` : begin);
          const transactionClient = new PostgresTransactionClient(client);
          const result = await fn(transactionClient);
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          if (attempt < maxAttempts && retrySerializable && isRetryablePostgresTransactionError(error)) continue;
          throw error;
        }
      }
      throw new Error("POSTGRES_TRANSACTION_RETRY_EXHAUSTED");
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createAsyncDatabaseClient(input: CreateAsyncDatabaseClientInput): AsyncDatabaseClient {
  if (input.kind === "sqlite") {
    return new SQLiteAsyncDatabaseClient(input.database);
  }

  return new PostgresAsyncDatabaseClient(input);
}

let runtimeClient: AsyncDatabaseClient | null = null;
let runtimeClientSignature = "";

// Next route bundles and development reloads can evaluate this module more
// than once in one process. Share connections, never authorization snapshots.
const postgresRuntimeClientsKey = Symbol.for("jenfu.ai-pdm.postgres-runtime-clients.v1");
const postgresRuntimeDrainKey = Symbol.for("jenfu.ai-pdm.postgres-runtime-drain.v1");
type PostgresRuntimeGlobal = typeof globalThis & {
  [postgresRuntimeClientsKey]?: Map<string, AsyncDatabaseClient>;
  [postgresRuntimeDrainKey]?: Promise<void>;
};

function postgresRuntimeClients() {
  const runtime = globalThis as PostgresRuntimeGlobal;
  return runtime[postgresRuntimeClientsKey] ??= new Map<string, AsyncDatabaseClient>();
}

function normalizeRuntimeProviderKind(provider: string | undefined): RuntimeAsyncDatabaseProviderKind {
  const normalized = (provider ?? "sqlite").trim().toLowerCase();
  if (normalized === "sqlite" || normalized === "postgres" || normalized === "cloud_sql_postgres") return normalized;
  throw new Error(`UNSUPPORTED_ASYNC_DB_PROVIDER: ${normalized}`);
}

function parseMaxConnections(value: string | undefined): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!/^[1-9]\d*$/u.test(trimmed) || parsed > PDM_RUNTIME_POOL_MAX) {
    throw new Error(`INVALID_PDM_POSTGRES_MAX_CONNECTIONS: ${value}`);
  }
  return parsed;
}

function getRuntimeClientSignature(kind: RuntimeAsyncDatabaseProviderKind) {
  if (kind === "sqlite") return "sqlite";
  return [
    "postgres",
    process.env.PDM_POSTGRES_URL?.trim() ?? "",
    process.env.PDM_POSTGRES_POOLER_MODE?.trim() ?? "",
    process.env.PDM_POSTGRES_MAX_CONNECTIONS?.trim() ?? "",
    process.env.DEV010_N2_DATABASE_BOUNDARY?.trim() ?? "",
    process.env.NODE_ENV?.trim() ?? "",
    process.env.PDM_LOCAL_PRINCIPAL_SANDBOX?.trim() ?? "",
    process.env.DEV010_N2_RUN_ID?.trim() ?? ""
  ].join("|");
}

export function getAsyncDatabaseClient(): AsyncDatabaseClient {
  const pinned = aiNativeDatabase();
  if (pinned) return pinned;
  const kind = normalizeRuntimeProviderKind(process.env.PDM_DB_PROVIDER);
  // Validate the complete Cloud SQL profile even when a client is cached.
  const cloudSqlConfig = kind === "cloud_sql_postgres" ? resolveCloudSqlRuntimeConfig() : null;
  const signature = cloudSqlConfig ? JSON.stringify(cloudSqlConfig) : getRuntimeClientSignature(kind);
  const postgresClients = kind === "sqlite" ? null : postgresRuntimeClients();
  const clientKey = postgresClients ? createHash("sha256").update(signature).digest("hex") : signature;
  const existing = postgresClients?.get(clientKey);
  if (existing) return existing;
  // Independently evaluated routes must not overlap pools on a serving instance.
  if (process.env.K_SERVICE === "ai-pdm-prod" && postgresClients &&
      (postgresClients.size || (globalThis as PostgresRuntimeGlobal)[postgresRuntimeDrainKey])) {
    throw new Error("PDM_SERVING_POOL_CHANGE_REQUIRES_RESTART");
  }
  if (kind === "sqlite" && runtimeClient && runtimeClientSignature === signature) return runtimeClient;

  let client: AsyncDatabaseClient;
  if (kind === "sqlite") {
    client = createAsyncDatabaseClient({ kind, database: getDb() });
  } else if (kind === "cloud_sql_postgres") {
    client = createAsyncDatabaseClient(cloudSqlConfig!);
  } else {
    client = createAsyncDatabaseClient({
      kind,
      connectionString: process.env.PDM_POSTGRES_URL,
      poolerMode: process.env.PDM_POSTGRES_POOLER_MODE,
      maxConnections: parseMaxConnections(process.env.PDM_POSTGRES_MAX_CONNECTIONS) ?? PDM_RUNTIME_POOL_MAX,
      applicationName: process.env.DEV010_N2_RUN_ID?.trim()
        ? `dev010-n2-ai-pdm-${process.env.DEV010_N2_RUN_ID.trim().replace(/[^A-Za-z0-9_-]/gu, "-").slice(0, 80)}`
        : "ai-pdm-postgres-runtime",
      searchPath: resolvePdmAsyncDatabaseSearchPath()
    });
  }
  if (postgresClients) postgresClients.set(clientKey, client);
  else {
    runtimeClient = client;
    runtimeClientSignature = signature;
  }
  return client;
}

export async function verifyAsyncDatabaseReadiness(): Promise<void> {
  const client = getAsyncDatabaseClient();
  if (client.kind !== "postgres") throw new Error("DEV010_N1C_AI_PDM_POSTGRES_REQUIRED");
  await client.queryOne<{ ready: number }>("SELECT 1 AS ready");
}

export async function closeAsyncDatabaseClient(): Promise<void> {
  const runtime = globalThis as PostgresRuntimeGlobal;
  const postgresClients = postgresRuntimeClients();
  const clients = new Set(postgresClients.values());
  postgresClients.clear();
  if (runtimeClient) clients.add(runtimeClient);
  runtimeClient = null;
  runtimeClientSignature = "";
  const previousDrain = runtime[postgresRuntimeDrainKey];
  const drain = Promise.allSettled([
    ...(previousDrain ? [previousDrain] : []),
    ...[...clients].map(client => client.close()),
  ]).then(results => {
    const failure = results.find(result => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  });
  runtime[postgresRuntimeDrainKey] = drain;
  try { await drain; }
  finally {
    if (runtime[postgresRuntimeDrainKey] === drain) delete runtime[postgresRuntimeDrainKey];
  }
}

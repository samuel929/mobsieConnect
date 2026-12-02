import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { AppError } from "./errors";

declare global {
  var __mobsiePool: Pool | undefined;
}

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new AppError(503, "DATABASE_NOT_CONFIGURED", "The database is not configured.");
  }
  const pool = new Pool({
    connectionString,
    // Keep the per-instance pool deliberately small. Vercel can run several
    // instances at once and a pool of ten on every instance can exhaust the
    // Neon pooler, leaving even lightweight auth checks waiting for a slot.
    max: Number(process.env.DB_POOL_MAX ?? 3),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS ?? 6_000),
    // Fail a pathological query before it can monopolise a pooled connection.
    // These remain configurable for migrations and long-running admin reports.
    statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 15_000),
    query_timeout: Number(process.env.DB_QUERY_TIMEOUT_MS ?? 20_000),
    idle_in_transaction_session_timeout: Number(
      process.env.DB_IDLE_TRANSACTION_TIMEOUT_MS ?? 10_000,
    ),
    keepAlive: true,
    allowExitOnIdle: true,
    ssl: { rejectUnauthorized: false },
    application_name: "mobsie-admin",
  });
  pool.on("error", (error: Error & { code?: string }) => {
    // pg has already discarded the failed idle client.
    console.warn("Idle database connection closed", error.code ?? error.name);
  });
  return pool;
}

function isConnectionError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return Boolean(code && /^(08[A-Z0-9]{3}|57P0[123]|53300|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH)$/.test(code))
    || /connection terminated|timeout exceeded when trying to connect/i.test(error.message);
}

function databaseUnavailable(error: unknown) {
  if (!isConnectionError(error)) return error;
  return new AppError(503, "DATABASE_UNAVAILABLE", "The database is temporarily unavailable. Please try again shortly.");
}

export function getPool() {
  if (!global.__mobsiePool) global.__mobsiePool = createPool();
  return global.__mobsiePool;
}

async function acquireClient() {
  const pool = getPool();
  try {
    return await pool.connect();
  } catch (error) {
    if (!isConnectionError(error)) throw error;
    // Retrying a full pool adds more waiters and cannot recover a connection.
    if (error instanceof Error && error.message === "timeout exceeded when trying to connect") {
      throw databaseUnavailable(error);
    }
    try {
      return await pool.connect();
    } catch (retryError) {
      throw databaseUnavailable(retryError);
    }
  }
}

export async function query<T extends QueryResultRow>(
  text: string,
  values: readonly unknown[] = [],
) {
  const client = await acquireClient();
  let discard = false;
  const onDisconnect = () => { discard = true; };
  client.on("error", onDisconnect);
  try {
    return await client.query<T>(text, [...values]);
  } catch (error) {
    discard = true;
    // A statement may already have committed when the connection drops.
    // Never replay a statement after submitting it to PostgreSQL.
    throw databaseUnavailable(error);
  } finally {
    client.removeListener("error", onDisconnect);
    client.release(discard);
  }
}

export async function withTransaction<T>(
  operation: (client: PoolClient) => Promise<T>,
) {
  const client = await acquireClient();
  let discard = false;
  const onDisconnect = () => { discard = true; };
  client.on("error", onDisconnect);
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    discard ||= isConnectionError(error);
    if (!discard) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
    }
    throw databaseUnavailable(error);
  } finally {
    client.removeListener("error", onDisconnect);
    client.release(discard);
  }
}

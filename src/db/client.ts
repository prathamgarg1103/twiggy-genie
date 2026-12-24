import { PGlite, type Transaction } from "@electric-sql/pglite";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";

/** The only database surface the services see. Same SQL on Neon, locally and in tests. */
export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs fn atomically. Inside fn, use only the Db passed to it. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  /** Runs several statements with no parameters (used for the schema). */
  script(sql: string): Promise<void>;
  close(): Promise<void>;
}

function nested(): never {
  throw new Error("Nested transactions are not supported");
}

export function pgliteDb(lite: PGlite): Db {
  const inside = (t: Transaction): Db => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await t.query<T>(sql, params)).rows,
    script: async (sql) => void (await t.exec(sql)),
    tx: nested,
    close: nested,
  });
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await lite.query<T>(sql, params)).rows,
    script: async (sql) => void (await lite.exec(sql)),
    tx: <T>(fn: (db: Db) => Promise<T>) => lite.transaction((t) => fn(inside(t))) as Promise<T>,
    close: () => lite.close(),
  };
}

export function postgresDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    // When all five are busy, fail with an error instead of waiting forever.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 5_000,
  });
  // An idle connection dropped by the server must not crash the process.
  pool.on("error", (error) => console.error("Idle Postgres connection failed:", error.message));
  // Vercel pauses an instance between requests. This keeps it awake until idle connections are closed,
  // so the next request does not get a dead one. Anywhere else it does nothing.
  attachDatabasePool(pool);
  return poolDb(pool);
}

export function poolDb(pool: pg.Pool): Db {
  const inside = (client: pg.PoolClient): Db => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[],
    script: async (sql) => void (await client.query(sql)),
    tx: nested,
    close: nested,
  });
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[],
    script: async (sql) => void (await pool.query(sql)),
    tx: async <T>(fn: (db: Db) => Promise<T>) => {
      const client = await pool.connect();
      let broken: Error | undefined;
      // Without a listener, losing the connection here would crash the whole process.
      const onError = (error: Error) => void (broken = error);
      client.on("error", onError);
      try {
        // A row someone else has locked is worth a short wait, not one of the five connections for good.
        await client.query("BEGIN; SET LOCAL lock_timeout = '5s'");
        const result = await fn(inside(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        // The caller needs the first error, so a failed rollback only marks the connection as broken.
        if (!broken) await client.query("ROLLBACK").catch(onError);
        throw error;
      } finally {
        client.off("error", onError);
        // Given an error, the pool throws this connection away instead of handing it out again.
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

export function openDb(): Db {
  const url = process.env.DATABASE_URL;
  if (url) return postgresDb(url);
  if (process.env.VERCEL) throw new Error("DATABASE_URL must be set in production");
  return pgliteDb(new PGlite(".pglite"));
}

// Next.js reloads modules in development; keep one connection across reloads.
const store = globalThis as typeof globalThis & { twiggyDb?: Db };

export function getDb(): Db {
  return (store.twiggyDb ??= openDb());
}

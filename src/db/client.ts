import { PGlite, type Transaction } from "@electric-sql/pglite";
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
  const pool = new pg.Pool({ connectionString, max: 5 });
  // An idle connection dropped by the server must not crash the process.
  pool.on("error", (error) => console.error("Idle Postgres connection failed:", error.message));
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
      try {
        await client.query("BEGIN");
        const result = await fn(inside(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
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

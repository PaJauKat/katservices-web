import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";

type Database = NodePgDatabase<typeof schema>;

interface GlobalDbState {
  pool?: Pool;
  db?: Database;
}

const globalForDb = globalThis as unknown as { __katDb?: GlobalDbState };

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Run `neon env pull` or add it to your environment."
    );
  }
  return url;
}

export function getDb(): Database {
  const state = (globalForDb.__katDb ??= {});
  if (!state.db || !state.pool) {
    const pool = new Pool({
      connectionString: connectionString(),
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    // Keeps connections warm between invocations on Vercel Fluid Compute and
    // releases idle clients cleanly in local development.
    attachDatabasePool(pool);
    state.pool = pool;
    state.db = drizzle(pool, { schema });
  }
  return state.db;
}

export function getPool(): Pool {
  getDb();
  return globalForDb.__katDb!.pool!;
}

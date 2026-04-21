import { readdir, readFile } from "fs/promises";
import path from "path";
import type { Pool } from "pg";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "migrations");

export async function runMigrations(pool: Pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  let files: string[] = [];
  try {
    const all = await readdir(MIGRATIONS_DIR);
    files = all.filter((file) => file.endsWith(".sql")).sort();
  } catch {
    return;
  }

  for (const file of files) {
    const migrationId = file;
    const exists = await pool.query<{ id: string }>(
      "SELECT id FROM _schema_migrations WHERE id = $1",
      [migrationId],
    );

    if (exists.rowCount && exists.rowCount > 0) continue;

    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO _schema_migrations (id) VALUES ($1)", [migrationId]);
      await client.query("COMMIT");
      console.log(`[migrations] applied ${migrationId}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

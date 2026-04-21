import "dotenv/config";
import pg from "pg";
import { runMigrations } from "../server/migrations";

const { Pool } = pg;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required for migrations");
  }

  const pool = new Pool({ connectionString: url });
  try {
    await runMigrations(pool);
    console.log("[migrations] done");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

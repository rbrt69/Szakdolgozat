import pool, { isSqlServer } from "./db";

let archiveColumnReady;

export function ensureArchiveColumn() {
  if (isSqlServer) return Promise.resolve();
  if (!archiveColumnReady) {
    archiveColumnReady = pool.execute("SHOW COLUMNS FROM devices LIKE 'archived_at'").then(async ([columns]) => {
      if (columns.length === 0) await pool.execute("ALTER TABLE devices ADD COLUMN archived_at TIMESTAMP NULL AFTER updated_at");
    });
  }
  return archiveColumnReady;
}

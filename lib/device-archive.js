import pool, { isSqlServer } from "./db";

let archiveColumnReady;

export function ensureArchiveColumn() {
  // SQL Serverben a törlési oszlopot a telepítési séma hozza létre, nem a webalkalmazás.
  if (isSqlServer) return Promise.resolve();
  if (!archiveColumnReady) {
    archiveColumnReady = pool.execute("SHOW COLUMNS FROM devices LIKE 'archived_at'").then(async ([columns]) => {
      // Logikai törléshez dátumot tárolunk, így az adat és az előzmények később is megmaradnak.
      if (columns.length === 0) await pool.execute("ALTER TABLE devices ADD COLUMN archived_at TIMESTAMP NULL AFTER updated_at");
    });
  }
  return archiveColumnReady;
}

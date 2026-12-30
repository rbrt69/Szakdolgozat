import pool, { isSqlServer } from "./db";

// A Promise megakadályozza, hogy több egyidejű kérés ismételten megpróbálja létrehozni az oszlopot.
let assigneeColumnReady;

export function ensureAssigneeColumn() {
  // Éles SQL Server-adatbázisban ez az oszlop már a schema.mssql.sql része.
  if (isSqlServer) return Promise.resolve();
  if (!assigneeColumnReady) {
    // Régebbi adatbázisnál automatikusan pótoljuk a később bevezetett assigned_to oszlopot.
    assigneeColumnReady = pool.execute("SHOW COLUMNS FROM devices LIKE 'assigned_to'")
      .then(async ([columns]) => {
        if (columns.length === 0) {
          await pool.execute("ALTER TABLE devices ADD COLUMN assigned_to VARCHAR(100) NULL AFTER external_number");
        }
      });
  }

  return assigneeColumnReady;
}

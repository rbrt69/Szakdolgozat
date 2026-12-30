import pool, { isSqlServer } from "./db";

let assigneeColumnReady;

export function ensureAssigneeColumn() {
  if (isSqlServer) return Promise.resolve();
  if (!assigneeColumnReady) {
    assigneeColumnReady = pool.execute("SHOW COLUMNS FROM devices LIKE 'assigned_to'")
      .then(async ([columns]) => {
        if (columns.length === 0) {
          await pool.execute("ALTER TABLE devices ADD COLUMN assigned_to VARCHAR(100) NULL AFTER external_number");
        }
      });
  }

  return assigneeColumnReady;
}

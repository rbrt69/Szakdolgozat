import pool, { isSqlServer } from "./db";

// A második státuszhoz a meglévő előzménytábla tárolja az utolsó beállítást.
// Az azonosító nélküli esemény a második státusz eltávolítását jelenti.
export const secondaryStatusAction = "Második státusz beállítása";

const secondaryStatusValue = isSqlServer
  ? "TRY_CAST(secondaryStatusEvent.details AS int)"
  : "CAST(secondaryStatusEvent.details AS UNSIGNED)";

export const secondaryStatusJoin = `
  LEFT JOIN device_history AS secondaryStatusEvent ON secondaryStatusEvent.id = (
    SELECT MAX(previousStatusEvent.id)
    FROM device_history AS previousStatusEvent
    WHERE previousStatusEvent.device_id = devices.id AND previousStatusEvent.action = ?
  )
  LEFT JOIN status AS secondaryStatus
    ON secondaryStatus.id = ${secondaryStatusValue}
    AND secondaryStatus.id <> devices.status_id
`;

export function addSecondaryStatusEvent(connection, deviceId, statusId, actorUserId) {
  return addDeviceHistory(connection, deviceId, secondaryStatusAction, statusId == null ? null : String(statusId), actorUserId);
}

// A Promise jelzi, hogy az előzménytábla már létezik vagy épp létrehozás alatt áll.
let historyTableReady;

export function ensureDeviceHistoryTable() {
  // SQL Server éles környezetben a naplótábla telepítéskor, jogosultságkezelt módon készül el.
  if (isSqlServer) return Promise.resolve();
  if (!historyTableReady) {
    // Az előzménytábla minden eseményt az adott devices rekord ID-jához kapcsol.
    historyTableReady = pool.execute(`
      CREATE TABLE IF NOT EXISTS device_history (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        device_id INT UNSIGNED NOT NULL,
        actor_user_id INT UNSIGNED NULL,
        action VARCHAR(120) NOT NULL,
        details TEXT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_device_history_device
          FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
        CONSTRAINT fk_device_history_actor_user
          FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `).then(async () => {
      const [columns] = await pool.execute("SHOW COLUMNS FROM device_history LIKE 'actor_user_id'");
      if (columns.length === 0) {
        await pool.execute("ALTER TABLE device_history ADD COLUMN actor_user_id INT UNSIGNED NULL AFTER device_id");
        await pool.execute("ALTER TABLE device_history ADD CONSTRAINT fk_device_history_actor_user FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL");
      }
    });
  }

  return historyTableReady;
}

export async function addDeviceHistory(connection, deviceId, action, details = null, actorUserId = null) {
  // Az eseményt ugyanazzal a kapcsolattal írjuk, mint az eredeti módosítást; ez tranzakcióban is biztonságos.
  await connection.execute(
    "INSERT INTO device_history (device_id, actor_user_id, action, details) VALUES (?, ?, ?, ?)",
    [deviceId, actorUserId, action, details],
  );
}

/*
 * Az SN és az IPEI egyedi azonosító. Ez a segédfüggvény a mentés ELŐTT megkeresi,
 * hogy valamelyik azonosító szerepel-e már. Így nem csak az adatbázis technikai
 * hibáját adjuk vissza, hanem emberileg is érthető információt tudunk mutatni.
 */
export async function findDeviceDuplicates(connection, { serialNumber, ipei }, excludedDeviceId = null) {
  const normalizedSerialNumber = String(serialNumber || "").trim();
  const normalizedIpei = String(ipei || "").trim();
  // Ha egyik azonosító sem ismert, nincs mit duplikációként ellenőrizni.
  if (!normalizedSerialNumber && !normalizedIpei) return [];

  const identifierConditions = [];
  const identifierValues = [];
  if (normalizedSerialNumber) {
    identifierConditions.push("devices.serial_number = ?");
    identifierValues.push(normalizedSerialNumber);
  }
  if (normalizedIpei) {
    identifierConditions.push("devices.ipei = ?");
    identifierValues.push(normalizedIpei);
  }
  const [records] = await connection.execute(
    `SELECT devices.id, devices.name, devices.serial_number AS serialNumber, devices.ipei, devices.comment,
            devices.asset_type AS assetType, devices.brand, devices.model, devices.location,
            devices.archived_at AS archivedAt, status.name AS statusName
     FROM devices
     INNER JOIN status ON status.id = devices.status_id
     WHERE (${identifierConditions.join(" OR ")})
       AND (? IS NULL OR devices.id <> ?)
     /* A CASE mind MySQL-ben, mind SQL Serverben használható. Az aktív rekordot
        előre rendezi, utána jelennek meg az törölt találatok. */
     ORDER BY CASE WHEN devices.archived_at IS NULL THEN 0 ELSE 1 END ASC, devices.id ASC`,
    [...identifierValues, excludedDeviceId, excludedDeviceId],
  );

  /* A találathoz külön jelző kerül arról, hogy az SN, az IPEI, vagy mindkettő egyezik.
     Ez később közvetlenül kiírható a felhasználónak, ezért nem kell találgatnia az okot. */
  return records.map((record) => ({
    ...record,
    sameSerialNumber: Boolean(normalizedSerialNumber) && record.serialNumber === normalizedSerialNumber,
    sameIpei: Boolean(normalizedIpei) && record.ipei === normalizedIpei,
  }));
}

export function duplicateDeviceMessage(duplicates) {
  const hasSerialNumberMatch = duplicates.some((device) => device.sameSerialNumber);
  const hasIpeiMatch = duplicates.some((device) => device.sameIpei);
  if (hasSerialNumberMatch && hasIpeiMatch) return "A megadott gyári szám és/vagy IPEI azonosító már egy korábbi készülékhez tartozik.";
  if (hasSerialNumberMatch) return "A megadott gyári szám (SN) már egy korábbi készülékhez tartozik.";
  return "A megadott IPEI azonosító már egy korábbi készülékhez tartozik.";
}

export async function findDeviceDuplicates(connection, { serialNumber, ipei }, excludedDeviceId = null) {
  const normalizedSerialNumber = String(serialNumber || "").trim();
  const normalizedIpei = String(ipei || "").trim();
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
     ORDER BY CASE WHEN devices.archived_at IS NULL THEN 0 ELSE 1 END ASC, devices.id ASC`,
    [...identifierValues, excludedDeviceId, excludedDeviceId],
  );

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

import { NextResponse } from "next/server";
import pool, { isSqlServer } from "../../../../lib/db";
import { validateDeviceInput } from "../../../../lib/validation";
import { addDeviceHistory, addSecondaryStatusEvent, ensureDeviceHistoryTable, secondaryStatusAction, secondaryStatusJoin } from "../../../../lib/device-history";
import { ensureAssigneeColumn } from "../../../../lib/device-assignee";
import { getCurrentUser } from "../../../../lib/auth";
import { ensureArchiveColumn } from "../../../../lib/device-archive";
import { duplicateDeviceMessage, findDeviceDuplicates } from "../../../../lib/device-duplicates";
import { storeAssetMetadata, readAssetMetadata, normalizeDeviceName } from "../../../../lib/device-metadata";
import { ensureAssetColumns } from "../../../../lib/device-assets";

async function getDeviceId(params) {
  /* Az URL-ben minden érték szövegként érkezik, például /api/devices/12 esetén "12".
   * A Number átalakítja számmá, a Number.isInteger pedig kizárja a hibás értékeket,
   * például a betűket, negatív számokat és tizedeseket. */
  const { id } = await params;
  const deviceId = Number(id);
  return Number.isInteger(deviceId) && deviceId > 0 ? deviceId : null;
}

function changeDetails(before, body, nextStatusName) {
  const after = {
    name: normalizeDeviceName(body.name, body.assetType),
    serialNumber: String(body.serialNumber || "").trim(),
    ipei: String(body.ipei || "").trim(),
    assetType: body.assetType,
    brand: String(body.brand || "").trim(),
    model: String(body.model || "").trim(),
    location: String(body.location || "").trim(),
    internalNumber: String(body.internalNumber || "").trim(),
    externalNumber: String(body.externalNumber || "").trim(),
    assignedTo: String(body.assignedTo || "").trim(),
    comment: String(body.comment || "").trim(),
  };
  const show = (value) => value || "—";
  const labels = {
    name: "Eszköz neve", serialNumber: "Gyári szám (SN)", ipei: "IPEI azonosító",
    assetType: "Eszköz típusa", brand: "Márka", model: "Modell",
    location: "Terület / Helyszín / Pozíció", internalNumber: "Belső szám",
    externalNumber: "Külső szám", assignedTo: "Kiosztott személy", comment: "Megjegyzés",
  };
  const typeNames = { phone: "Telefon", laptop: "Laptop" };
  const changes = Object.keys(labels).flatMap((field) => {
    const oldValue = field === "assetType" ? typeNames[before[field]] : before[field];
    const newValue = field === "assetType" ? typeNames[after[field]] : after[field];
    return String(oldValue || "") === String(newValue || "") ? [] : [`${labels[field]}: „${show(oldValue)}” → „${show(newValue)}”`];
  });
  const previousStatusName = [before.statusName, before.secondaryStatusName].filter(Boolean).join(", ");
  if (previousStatusName !== nextStatusName) changes.unshift(`Státusz: „${show(previousStatusName)}” → „${show(nextStatusName)}”`);
  return changes;
}

export async function GET(_request, { params }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "Az adatlap megtekintéséhez be kell lépni." }, { status: 401 });
    const deviceId = await getDeviceId(params);
    if (!deviceId) return NextResponse.json({ message: "Érvénytelen eszközazonosító." }, { status: 400 });

    await ensureDeviceHistoryTable();
    await ensureAssigneeColumn();
    await ensureArchiveColumn();
    await ensureAssetColumns();
    /* A részletes adatlaphoz összekapcsoljuk a devices és status táblát INNER JOIN-nal.
     * Emiatt egyetlen lekérdezés válaszában megkapjuk a készülék adatait, valamint a
     * hozzá tartozó státusz nevét és színét is. */
    // A három, egymástól független olvasás párhuzamosan fut, ezért az adatlap nem három
    // egymás utáni adatbázis-válaszra vár.
    const [deviceQuery, historyQuery, statusQuery] = await Promise.all([
      pool.execute(
        `SELECT devices.id, devices.name, devices.serial_number AS serialNumber, devices.ipei,
                devices.asset_type AS assetType,
                devices.brand, devices.model, devices.location,
                devices.internal_number AS internalNumber, devices.external_number AS externalNumber,
                devices.assigned_to AS assignedTo,
                devices.comment, devices.status_id AS statusId, devices.created_at AS createdAt, devices.updated_at AS updatedAt,
                status.name AS statusName, status.color AS statusColor,
                secondaryStatus.id AS secondaryStatusId,
                secondaryStatus.name AS secondaryStatusName, secondaryStatus.color AS secondaryStatusColor
         FROM devices INNER JOIN status ON status.id = devices.status_id
         ${secondaryStatusJoin}
         WHERE devices.id = ? AND devices.archived_at IS NULL`,
        [secondaryStatusAction, deviceId],
      ),
      pool.execute(
        `SELECT device_history.id, device_history.action, device_history.details, device_history.created_at AS createdAt,
                users.full_name AS actorName, users.username AS actorUsername
         FROM device_history
         LEFT JOIN users ON users.id = device_history.actor_user_id
         WHERE device_history.device_id = ? AND device_history.action <> ?
         ORDER BY device_history.created_at DESC, device_history.id DESC`,
        [deviceId, secondaryStatusAction],
      ),
      user.role === "admin"
        ? pool.execute("SELECT id, name, color FROM status ORDER BY name ASC")
        : Promise.resolve([[]]),
    ]);
    const [devices] = deviceQuery;
    if (devices.length === 0) return NextResponse.json({ message: "Az eszköz nem található." }, { status: 404 });

    const [history] = historyQuery;

    const device = readAssetMetadata(devices[0]);
    if (user.role !== "admin" && device.device.assignedTo !== user.fullName) {
      return NextResponse.json({ message: "Nincs jogosultságod ehhez a készülékhez." }, { status: 403 });
    }
    const hasCreationEntry = history.some((entry) => entry.action === "Készülék rögzítése");
    /* Régi adatokhoz nem mindig készült előzmény, mert az előzményfunkció később került be.
     * Ilyenkor nem módosítjuk utólag az adatbázist, hanem a válaszban hozunk létre egy kezdeti,
     * megjelenítéshez használt "Készülék rögzítése" eseményt a meglévő created_at dátumból. */
    const completeHistory = hasCreationEntry
      ? history
      : [...history, {
        id: "created-with-device",
        action: "Készülék rögzítése",
        details: "Az eszköz felvétele a nyilvántartásba.",
        createdAt: device.createdAt,
      }].sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt));

    const [statuses] = statusQuery;

    return NextResponse.json({ device, history: completeHistory, statuses, isAdmin: user.role === "admin" });
  } catch (error) {
    console.error("Eszközadatlap lekérési hiba:", error);
    return NextResponse.json({ message: "Az eszköz adatlapja nem tölthető be." }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  let connection;
  let transactionOpen = false;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "A módosításhoz be kell lépni." }, { status: 401 });
    if (user.role !== "admin") return NextResponse.json({ message: "Készülékadatot csak adminisztrátor módosíthat." }, { status: 403 });
    const deviceId = await getDeviceId(params);
    if (!deviceId) return NextResponse.json({ message: "Érvénytelen eszközazonosító." }, { status: 400 });
    await ensureDeviceHistoryTable();
    await ensureAssigneeColumn();
    await ensureAssetColumns();
    const body = await request.json();
    const validation = validateDeviceInput(body);
    if (!validation.valid) return NextResponse.json({ message: "Hibás adatbevitel.", errors: validation.errors }, { status: 400 });
    const duplicates = await findDeviceDuplicates(pool, body, deviceId);
    if (duplicates.length > 0) return NextResponse.json({ message: duplicateDeviceMessage(duplicates), duplicates }, { status: 409 });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [currentRecords] = await connection.execute(
      `SELECT devices.name, devices.serial_number AS serialNumber, devices.ipei,
              devices.asset_type AS assetType,
              devices.brand, devices.model, devices.location,
              devices.internal_number AS internalNumber, devices.external_number AS externalNumber,
              devices.assigned_to AS assignedTo, devices.comment, status.name AS statusName,
              secondaryStatus.id AS secondaryStatusId, secondaryStatus.name AS secondaryStatusName
       FROM devices${isSqlServer ? " WITH (UPDLOCK, ROWLOCK)" : ""}
       INNER JOIN status ON status.id = devices.status_id
       ${secondaryStatusJoin}
       WHERE devices.id = ?${isSqlServer ? "" : " FOR UPDATE"}`,
      [secondaryStatusAction, deviceId],
    );
    if (!currentRecords.length) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json({ message: "Az eszköz nem található." }, { status: 404 });
    }
    const before = readAssetMetadata(currentRecords[0]);
    const statusId = Number(body.statusId);
    const assetType = String(body.assetType || "phone").trim();
    // Korábbi kliensek a második státuszt nem küldik el.
    const requestedSecondary = Object.hasOwn(body, "secondaryStatusId")
      ? Number(body.secondaryStatusId) || null
      : before.secondaryStatusId;
    const secondaryStatusId = requestedSecondary !== statusId ? requestedSecondary : null;
    const [targetStatuses] = await connection.execute(
      "SELECT id, name FROM status WHERE id IN (?, ?)",
      [statusId, secondaryStatusId],
    );
    const primaryStatus = targetStatuses.find((status) => status.id === statusId);
    const secondaryStatus = targetStatuses.find((status) => status.id === secondaryStatusId);
    if (!primaryStatus || (secondaryStatusId !== null && !secondaryStatus)) {
      await connection.rollback();
      transactionOpen = false;
      const field = primaryStatus ? "secondaryStatusId" : "statusId";
      return NextResponse.json({
        message: "Hibás adatbevitel.",
        errors: { [field]: "A kiválasztott státusz nem létezik." },
      }, { status: 400 });
    }
    const nextStatusName = [primaryStatus.name, secondaryStatus?.name].filter(Boolean).join(", ");
    const changes = changeDetails(before, body, nextStatusName);
    /* PATCH kérés: a kiválasztott ID-jú eszköz összes szerkeszthető mezőjét frissítjük.
     * Az UPDATE ... WHERE id = ? rész különösen fontos: a WHERE feltétel nélkül minden
     * készülék módosulna. Az affectedRows megmondja, hogy talált-e az adatbázis ilyen ID-t. */
    const [result] = await connection.execute(
      `UPDATE devices SET name = ?, serial_number = ?, ipei = ?, asset_type = ?, brand = ?, model = ?, location = ?, status_id = ?, internal_number = ?, external_number = ?, assigned_to = ?, comment = ? WHERE id = ?`,
      [normalizeDeviceName(body.name, body.assetType), String(body.serialNumber || "").trim() || null, String(body.ipei || "").trim() || null, assetType, String(body.brand || "").trim() || null, String(body.model || "").trim() || null, String(body.location || "").trim() || null, statusId, String(body.internalNumber || "").trim() || null, String(body.externalNumber || "").trim() || null, String(body.assignedTo || "").trim() || null, storeAssetMetadata(body) || null, deviceId]
    );
    if (result.affectedRows === 0) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json({ message: "Az eszköz nem található." }, { status: 404 });
    }
    if (secondaryStatusId !== before.secondaryStatusId) {
      await addSecondaryStatusEvent(connection, deviceId, secondaryStatusId, user.id);
    }
    if (changes.length) await addDeviceHistory(connection, deviceId, "Készülékadatok módosítása", changes.join("; "), user.id);
    await connection.commit();
    transactionOpen = false;
    return NextResponse.json({ message: "Az eszköz módosítva." });
  } catch (error) {
    if (transactionOpen) await connection?.rollback();
    if (error.code === "ER_DUP_ENTRY" || error.number === 2601 || error.number === 2627) return NextResponse.json({ message: "Az IPEI azonosító vagy a gyári szám már szerepel a rendszerben. Próbáld újra, és ellenőrizd az azonosítókat." }, { status: 409 });
    console.error("Eszköz módosítási hiba:", error);
    return NextResponse.json({ message: "Az eszköz módosítása sikertelen." }, { status: 500 });
  }
  finally {
    connection?.release();
  }
}

export async function DELETE(_request, { params }) {
  let connection;
  let transactionOpen = false;
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "admin") return NextResponse.json({ message: "Törléshez adminisztrátori jogosultság szükséges." }, { status: 403 });
    const deviceId = await getDeviceId(params);
    if (!deviceId) return NextResponse.json({ message: "Érvénytelen eszközazonosító." }, { status: 400 });
    await ensureArchiveColumn();
    // A CURRENT_TIMESTAMP mindkét támogatott adatbázis-motorban az aktuális időt adja vissza.
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const [result] = await connection.execute("UPDATE devices SET archived_at = CURRENT_TIMESTAMP WHERE id = ? AND archived_at IS NULL", [deviceId]);
    if (result.affectedRows === 0) {
      await connection.rollback();
      transactionOpen = false;
      return NextResponse.json({ message: "Az eszköz nem található vagy már törölve van." }, { status: 404 });
    }
    await addDeviceHistory(connection, deviceId, "Készülék törlése", "Az eszköz kikerült az aktív nyilvántartásból, de az adatai megmaradtak.", user.id);
    await connection.commit();
    transactionOpen = false;
    return NextResponse.json({ message: "Az eszköz törölve." });
  } catch (error) {
    if (transactionOpen) await connection?.rollback();
    console.error("Törlési hiba:", error);
    return NextResponse.json({ message: "Az eszköz törlése sikertelen." }, { status: 500 });
  }
  finally {
    connection?.release();
  }
}

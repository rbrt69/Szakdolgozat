import { NextResponse } from "next/server";
import pool, { isSqlServer } from "../../../../../lib/db";
import { validateDeviceInput } from "../../../../../lib/validation";
import { addDeviceHistory, addSecondaryStatusEvent, ensureDeviceHistoryTable, secondaryStatusAction, secondaryStatusJoin } from "../../../../../lib/device-history";
import { ensureAssigneeColumn } from "../../../../../lib/device-assignee";
import { getCurrentUser } from "../../../../../lib/auth";
import { duplicateDeviceMessage, findDeviceDuplicates } from "../../../../../lib/device-duplicates";
import { ensureArchiveColumn } from "../../../../../lib/device-archive";

async function lockDevice(connection, id, inStock = false) {
  const lockHint = isSqlServer ? " WITH (UPDLOCK, ROWLOCK)" : "";
  const stockCondition = inStock ? " AND devices.archived_at IS NULL" : "";
  const lockSuffix = isSqlServer ? "" : " FOR UPDATE";
  const [rows] = await connection.execute(
    `SELECT devices.id, devices.status_id AS statusId, secondaryStatus.id AS secondaryStatusId
     FROM devices${lockHint}
     ${secondaryStatusJoin}
     WHERE devices.id = ?${stockCondition}${lockSuffix}`,
    [secondaryStatusAction, id],
  );
  return rows[0];
}

export async function POST(request, { params }) {
  /* Készülékcsere kétféleképpen történhet: új készülék felvételekor új rekord készül,
   * raktári telefon kiválasztásakor pedig a már létező rekord kerül használatba.
   * Mindkét esetet egy tranzakcióban kezeljük, így félbemaradt csere nem maradhat. */
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "A készülékcseréhez be kell lépni." }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ message: "Készülékcserét csak adminisztrátor végezhet." }, { status: 403 });
  const { id } = await params;
  const deviceId = Number(id);
  if (!Number.isInteger(deviceId) || deviceId < 1) {
    return NextResponse.json(
      { message: "Érvénytelen eszközazonosító." },
      { status: 400 },
    );
  }

  const body = await request.json();
  const usesExistingStockPhone = body.existingDeviceId !== undefined && body.existingDeviceId !== null && body.existingDeviceId !== "";
  const existingStockPhoneId = Number(body.existingDeviceId);
  if (usesExistingStockPhone && (!Number.isInteger(existingStockPhoneId) || existingStockPhoneId < 1)) {
    return NextResponse.json({ message: "Érvénytelen raktári cserekészülék." }, { status: 400 });
  }
  const validation = validateDeviceInput(body);
  if (!validation.valid) {
    return NextResponse.json(
      { message: "Hibás adatbevitel.", errors: validation.errors },
      { status: 400 },
    );
  }

  let connection;

  try {
    await ensureDeviceHistoryTable();
    await ensureAssigneeColumn();
    await ensureArchiveColumn();
    connection = await pool.getConnection();
    /* A beginTransaction indítja a tranzakciót. Ha a try blokk bármelyik művelete hibát dob,
     * a catch ágban lévő rollback visszavonja az addig létrejött beszúrást és módosítást.
     * Így az adatbázis konzisztens, azaz belsőleg következetes marad. */
    await connection.beginTransaction();

    /* Csak ténylegesen új telefon felvételekor keresünk azonos SN/IPEI értéket.
     * Raktári telefon választásánál az azonosítók már szándékosan egy létező rekordhoz tartoznak. */
    if (!usesExistingStockPhone) {
      const duplicates = await findDeviceDuplicates(connection, body);
      if (duplicates.length > 0) {
        await connection.rollback();
        return NextResponse.json({ message: duplicateDeviceMessage(duplicates), duplicates }, { status: 409 });
      }
    }

    /* A lekérdezés a használt adatbázis motorának megfelelő zárolást kér a régi
     * készülékre a tranzakció végéig. Ez többfelhasználós helyzetben megakadályozza,
     * hogy két ember egyszerre próbálja ugyanazt a készüléket lecserélni. */
    const oldDevice = await lockDevice(connection, deviceId);
    if (!oldDevice) {
      throw new Error("DEVICE_NOT_FOUND");
    }

    // A státusz neve egyedi, ezért LIMIT/TOP nélkül is legfeljebb egy rekord érkezik.
    const [scrapStatus] = await connection.execute("SELECT id FROM status WHERE name = 'Selejt'");
    if (scrapStatus.length === 0) {
      throw new Error("SCRAP_STATUS_NOT_FOUND");
    }

    const requestedSecondary = Number(body.secondaryStatusId) || null;
    if (requestedSecondary !== null) {
      const [statuses] = await connection.execute("SELECT id FROM status WHERE id = ?", [requestedSecondary]);
      if (!statuses.length) {
        await connection.rollback();
        return NextResponse.json({message: "Hibás adatbevitel.", errors: {secondaryStatusId: "A kiválasztott második státusz nem létezik."}}, {status: 400});
      }
    }

    if (usesExistingStockPhone) {
      if (existingStockPhoneId === deviceId) {
        await connection.rollback();
        return NextResponse.json({ message: "A cserekészülék nem lehet azonos a lecserélendő készülékkel." }, { status: 400 });
      }

      const [stockStatus] = await connection.execute("SELECT id FROM status WHERE name = 'Raktáron'");
      if (stockStatus.length === 0) throw new Error("STOCK_STATUS_NOT_FOUND");

      const stockDevice = await lockDevice(connection, existingStockPhoneId, true);
      if (!stockDevice) throw new Error("STOCK_DEVICE_NOT_FOUND");
      if (Number(stockDevice.statusId) !== Number(stockStatus[0].id)) {
        await connection.rollback();
        return NextResponse.json({ message: "Csak Raktáron státuszú telefon választható cserekészülékként." }, { status: 409 });
      }

      /* A raktári készülék saját SN- és IPEI-azonosítója változatlan marad.
       * Csak a használathoz kapcsolódó adatok kerülnek át rá a korábbi telefonról. */
      await connection.execute(
        `UPDATE devices
         SET name = ?, status_id = ?, internal_number = ?, external_number = ?, assigned_to = ?, comment = ?
         WHERE id = ?`,
        [
          body.name.trim(),
          Number(body.statusId),
          String(body.internalNumber || "").trim() || null,
          String(body.externalNumber || "").trim() || null,
          String(body.assignedTo || "").trim() || null,
          String(body.comment || "").trim() || null,
          existingStockPhoneId,
        ],
      );
      await connection.execute(
        "UPDATE devices SET status_id = ?, assigned_to = NULL WHERE id = ?",
        [scrapStatus[0].id, deviceId],
      );
      const previousSecondary = stockDevice.secondaryStatusId;
      const nextSecondary = Object.hasOwn(body, "secondaryStatusId") ? requestedSecondary : previousSecondary;
      const savedSecondary = nextSecondary === Number(body.statusId) ? null : nextSecondary;
      if (savedSecondary !== previousSecondary) {
        await addSecondaryStatusEvent(connection, existingStockPhoneId, savedSecondary, user.id);
      }
      if (oldDevice.secondaryStatusId === scrapStatus[0].id) {
        await addSecondaryStatusEvent(connection, deviceId, null, user.id);
      }
      await addDeviceHistory(connection, existingStockPhoneId, "Készülékcsere", "A raktáron lévő telefon egy selejt készülék helyére került használatba.", user.id);
      await addDeviceHistory(connection, deviceId, "Készülékcsere", "A készülék Selejt státuszban maradt; a használati adatai raktári telefonra kerültek át.", user.id);
      await connection.commit();

      return NextResponse.json(
        { id: existingStockPhoneId, message: "A raktári telefon használatba került." },
      );
    }

    /* Az új telefon külön, új készülékrekordként jön létre. Nem írjuk felül a régit,
     * mert így megmarad a selejtezett készülék története és később is visszakereshető. */
    const [newDevice] = await connection.execute(
      `INSERT INTO devices
       (name, serial_number, ipei, status_id, internal_number, external_number, assigned_to, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        body.name.trim(),
        body.serialNumber.trim(),
        body.ipei.trim(),
        Number(body.statusId),
        String(body.internalNumber || "").trim() || null,
        String(body.externalNumber || "").trim() || null,
        String(body.assignedTo || "").trim() || null,
        String(body.comment || "").trim() || null,
      ],
    );

    /* A régi telefon Selejt státuszt kap, és már nincs kiosztott személye, mert az új telefon
     * veszi át a használatot. Ezzel elkerüljük, hogy ugyanaz a személy egyszerre két aktív
     * készülék tulajdonosaként jelenjen meg a nyilvántartásban. */
    await connection.execute(
      "UPDATE devices SET status_id = ?, assigned_to = NULL WHERE id = ?",
      [scrapStatus[0].id, deviceId],
    );
    if (requestedSecondary !== null) {
      await addSecondaryStatusEvent(connection, newDevice.insertId, requestedSecondary, user.id);
    }
    if (oldDevice.secondaryStatusId === scrapStatus[0].id) {
      await addSecondaryStatusEvent(connection, deviceId, null, user.id);
    }
    await addDeviceHistory(connection, newDevice.insertId, "Készülékcsere", "A készülék egy korábbi telefon cseréjeként került rögzítésre.", user.id);
    await addDeviceHistory(connection, deviceId, "Készülékcsere", "A készülék lecserélés miatt Selejt státuszba került.", user.id);
    // Csak az összes sikeres művelet után rögzítjük végleg a tranzakciót.
    await connection.commit();

    return NextResponse.json(
      { id: newDevice.insertId, message: "A telefoncsere sikeres." },
      { status: 201 },
    );
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === "ER_DUP_ENTRY" || error.number === 2601 || error.number === 2627) {
      return NextResponse.json(
        { message: "Az IPEI azonosító vagy a gyári szám már szerepel a rendszerben." },
        { status: 409 },
      );
    }
    if (error.message === "DEVICE_NOT_FOUND") {
      return NextResponse.json(
        { message: "A régi készülék nem található." },
        { status: 404 },
      );
    }
    console.error("Telefoncsere hiba:", error);
    return NextResponse.json(
      { message: "A telefoncsere sikertelen." },
      { status: 500 },
    );
  } finally {
    connection?.release();
  }
}

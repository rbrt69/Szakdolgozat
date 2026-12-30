import { NextResponse } from "next/server";
import pool from "../../../lib/db";
import { validateDeviceInput } from "../../../lib/validation";
import { addDeviceHistory, addSecondaryStatusEvent, ensureDeviceHistoryTable, secondaryStatusAction, secondaryStatusJoin } from "../../../lib/device-history";
import { ensureAssigneeColumn } from "../../../lib/device-assignee";
import { getCurrentUser } from "../../../lib/auth";
import { ensureArchiveColumn } from "../../../lib/device-archive";
import { duplicateDeviceMessage, findDeviceDuplicates } from "../../../lib/device-duplicates";
import { storeAssetMetadata, readAssetMetadata, normalizeDeviceName } from "../../../lib/device-metadata";
import { ensureAssetColumns } from "../../../lib/device-assets";

export async function GET(request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "A készüléklista megtekintéséhez be kell lépni." }, { status: 401 });
    await ensureAssigneeColumn();
    await ensureArchiveColumn();
    await ensureDeviceHistoryTable();
    await ensureAssetColumns();
    const searchText = request.nextUrl.searchParams.get("q")?.trim() || "";
    const searchPattern = `%${searchText}%`;
    const [rawDevices] = await pool.execute(
      `
      SELECT
        devices.id,
        devices.name,
        devices.serial_number AS serialNumber,
        devices.ipei,
        devices.asset_type AS assetType,
        devices.brand,
        devices.model,
        devices.location,
        devices.status_id AS statusId,
        devices.internal_number AS internalNumber,
        devices.external_number AS externalNumber,
        devices.assigned_to AS assignedTo,
        devices.comment,
        devices.updated_at AS updatedAt,
        status.name AS statusName,
        status.color AS statusColor,
        secondaryStatus.id AS secondaryStatusId,
        secondaryStatus.name AS secondaryStatusName,
        secondaryStatus.color AS secondaryStatusColor
      FROM devices
      INNER JOIN status ON status.id = devices.status_id
      ${secondaryStatusJoin}
      WHERE devices.asset_type IN ('phone', 'laptop') AND devices.archived_at IS NULL AND (
        devices.name LIKE ?
        OR devices.serial_number LIKE ?
        OR devices.ipei LIKE ?
        OR devices.internal_number LIKE ?
        OR devices.external_number LIKE ?
        OR devices.assigned_to LIKE ?
        OR devices.comment LIKE ?
        OR REPLACE(devices.comment, '%20', ' ') LIKE ?
        OR status.name LIKE ?
        OR secondaryStatus.name LIKE ?
        OR EXISTS (
          SELECT 1
          FROM device_history
          WHERE device_history.device_id = devices.id
            AND device_history.action <> ?
            AND (device_history.action LIKE ? OR device_history.details LIKE ?)
        )
      )
      ORDER BY devices.name ASC
      `,
        [
          secondaryStatusAction,
          searchPattern, searchPattern, searchPattern, searchPattern, searchPattern,
          searchPattern, searchPattern, searchPattern, searchPattern, searchPattern,
          secondaryStatusAction, searchPattern, searchPattern,
        ]
      );
    const devices = rawDevices.map(readAssetMetadata);
    const [statuses] = await pool.execute(
      "SELECT id, name, color FROM status ORDER BY name ASC"
    );

    const visibleDevices = user.role === "admin"
      ? devices
      : devices.filter((device) => device.assignedTo === user.fullName);
    return NextResponse.json({ devices: visibleDevices, statuses, isAdmin: user.role === "admin" });
  } catch (error) {
    console.error("Eszközlista lekérési hiba:", error);
    const connectionFailed = ["ESOCKET", "ECONNREFUSED", "ETIMEDOUT"].includes(error.code);
    return NextResponse.json(
      { message: connectionFailed ? "Az SQL Server jelenleg nem érhető el; a telefon- és eszközadatok az adatbázisban megmaradtak." : "Az eszközlista lekérése sikertelen." },
      { status: connectionFailed ? 503 : 500 }
    );
  }
}

export async function POST(request) {
  let body;
  let connection;
  let transactionOpen = false;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "A rögzítéshez be kell lépni." }, { status: 401 });
    if (user.role !== "admin") return NextResponse.json({ message: "Új készüléket csak adminisztrátor rögzíthet." }, { status: 403 });
    await ensureDeviceHistoryTable();
    await ensureAssigneeColumn();
    await ensureArchiveColumn();
    await ensureAssetColumns();
    body = await request.json();
    const validation = validateDeviceInput(body);

    if (!validation.valid) {
      return NextResponse.json(
        { message: "Hibás adatbevitel.", errors: validation.errors },
        { status: 400 }
      );
    }

    const duplicates = await findDeviceDuplicates(pool, body);
    if (duplicates.length > 0) {
      return NextResponse.json({ message: duplicateDeviceMessage(duplicates), duplicates }, { status: 409 });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionOpen = true;
    const secondaryStatusId = Number(body.secondaryStatusId) || null;
    if (secondaryStatusId !== null) {
      const [statuses] = await connection.execute("SELECT id FROM status WHERE id = ?", [secondaryStatusId]);
      if (!statuses.length) {
        await connection.rollback();
        transactionOpen = false;
        return NextResponse.json({
          message: "Hibás adatbevitel.",
          errors: { secondaryStatusId: "A kiválasztott második státusz nem létezik." },
        }, { status: 400 });
      }
    }
    const [result] = await connection.execute(
      `INSERT INTO devices (name, serial_number, ipei, asset_type, brand, model, location, status_id, internal_number, external_number, assigned_to, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        normalizeDeviceName(body.name, body.assetType),
        String(body.serialNumber || "").trim() || null,
        String(body.ipei || "").trim() || null,
        String(body.assetType || "phone").trim(),
        String(body.brand || "").trim() || null,
        String(body.model || "").trim() || null,
        String(body.location || "").trim() || null,
        Number(body.statusId),
        String(body.internalNumber || "").trim() || null,
        String(body.externalNumber || "").trim() || null,
        String(body.assignedTo || "").trim() || null,
        storeAssetMetadata(body) || null,
      ]
    );

    await addDeviceHistory(connection, result.insertId, "Készülék rögzítése", "Az eszköz felvétele a nyilvántartásba.", user.id);
    if (secondaryStatusId !== null) {
      await addSecondaryStatusEvent(connection, result.insertId, secondaryStatusId, user.id);
    }
    await connection.commit();
    transactionOpen = false;

    return NextResponse.json({ id: result.insertId }, { status: 201 });
  } catch (error) {
    if (transactionOpen) await connection?.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      const duplicates = body ? await findDeviceDuplicates(pool, body) : [];
      return NextResponse.json(
        { message: duplicates.length ? duplicateDeviceMessage(duplicates) : "Az IPEI azonosító vagy a gyári szám már szerepel a rendszerben.", duplicates },
        { status: 409 }
      );
    }

    console.error("Eszköz rögzítési hiba:", error);
    return NextResponse.json(
      { message: "Az eszköz rögzítése sikertelen." },
      { status: 500 }
    );
  }
  finally {
    connection?.release();
  }
}

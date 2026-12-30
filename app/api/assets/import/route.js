import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import pool from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/auth";
import { addDeviceHistory, ensureDeviceHistoryTable } from "../../../../lib/device-history";
import { ensureAssigneeColumn } from "../../../../lib/device-assignee";
import { ensureArchiveColumn } from "../../../../lib/device-archive";
import { findDeviceDuplicates } from "../../../../lib/device-duplicates";
import { normalizeDeviceName, readAssetMetadata, storeAssetMetadata } from "../../../../lib/device-metadata";
import { ensureAssetColumns } from "../../../../lib/device-assets";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const importSheets = [["Laptops in WH Stock-Good", "laptop"], ["Laptops in USE", "laptop"], ["NOT GOOD Laptops", "laptop"], ["NOT Standard Laptops", "laptop"]];

function normalizedText(value) { return String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function text(value) { const result = String(value ?? "").trim(); return /^(?:-|n\/?a|no data)$/i.test(result) ? "" : result; }
function firstValue(row, headers, aliases) { const index = headers.findIndex((header) => aliases.includes(normalizedText(header))); return index < 0 ? "" : text(row[index]); }

function toIsoDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number") { const parts = XLSX.SSF.parse_date_code(value); if (parts) return `${parts.y}-${String(parts.m).padStart(2, "0")}-${String(parts.d).padStart(2, "0")}`; }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function historyDate(value) {
  const isoDate = toIsoDate(value);
  if (!isoDate) return text(value);
  const [year, month, day] = isoDate.split("-");
  return `${year}. ${month}. ${day}.`;
}

function resolvedStatus(rawStatus) {
  const key = normalizedText(rawStatus);
  if (!key || key === "ellenorizni") return { name: "Raktáron", note: rawStatus ? `Státusz: ${rawStatus}` : "Státusz nincs megadva" };
  if (key.includes("scrap") || key.includes("selejt")) return { name: "Selejt", note: `Státusz: ${rawStatus}` };
  if (key === "kiadva") return { name: "Használatban", note: "" };
  if (key.includes("raktarban") || key.includes("raktaron")) return { name: "Raktáron", note: key === "raktarban ok" || key === "raktaron ok" ? "" : `Státusz: ${rawStatus}` };
  return { name: "Raktáron", note: `Státusz: ${rawStatus}` };
}

function assignmentData(row, headers) {
  /* A többször ismétlődő átadási oszlopok nem vesznek el: mindegyikből előzmény
     lesz, az utolsó érvényes név pedig az eszköz jelenlegi kiosztott személye. */
  const entries = [];
  headers.forEach((header, index) => {
    if (normalizedText(header) !== "name issued to") return;
    const person = text(row[index]);
    if (!person) return;
    const location = text(row[index - 2]);
    entries.push({ person, location, details: [historyDate(row[index - 1]), person, location].filter(Boolean).join(" — ") });
  });
  return { assignedTo: entries.at(-1)?.person || "", location: entries.at(-1)?.location || "", history: entries };
}

function parseSheet(workbook, sheetName, assetType) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, cellDates: true });
  const headerIndex = rows.findIndex((row) => row.some((cell) => normalizedText(cell) === "product") && row.some((cell) => ["s n", "sn"].includes(normalizedText(cell))));
  if (headerIndex < 0) return [];
  const headers = rows[headerIndex];
  return rows.slice(headerIndex + 1).map((row, index) => {
    const product = firstValue(row, headers, ["product"]);
    const serialNumber = firstValue(row, headers, ["s n", "sn"]);
    const brand = firstValue(row, headers, ["brand"]);
    const model = firstValue(row, headers, ["model"]);
    if (!product && !serialNumber && !model) return null;
    const rawStatus = firstValue(row, headers, ["status"]);
    const excelComment = firstValue(row, headers, ["megjegyzes", "comments", "comment", "notes", "note"]);
    const status = resolvedStatus(rawStatus);
    const assignments = assignmentData(row, headers);
    return {
      row: headerIndex + index + 2,
      sheetName,
      data: {
        name: normalizeDeviceName([brand, model].filter(Boolean).join(" ") || `Laptop (${sheetName} ${headerIndex + index + 2}. sor)`, assetType),
        /* Csak a létrehozó űrlaphoz tartozó adatok kerülnek át. A beszerzési,
           garanciális és leltári oszlopokat nem tároljuk rejtett adatként. */
        assetType, serialNumber, ipei: "", brand, model,
        location: status.name === "Használatban" ? (assignments.location || firstValue(row, headers, ["location"])) : firstValue(row, headers, ["location"]),
        statusName: status.name,
        // Raktáron és Selejt esetben a korábbi átadások előzményként megmaradnak, de nincs aktuális használó.
        assignedTo: status.name === "Használatban" ? assignments.assignedTo : "",
        comment: [excelComment, status.note].filter(Boolean).join(" — "),
      }, assignmentHistory: assignments.history,
    };
  }).filter(Boolean);
}

export async function POST(request) {
  let connection;
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "admin") return NextResponse.json({ message: "Laptopot csak adminisztrátor importálhat." }, { status: 403 });
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return NextResponse.json({ message: "Válassz ki egy .xlsx Excel-fájlt." }, { status: 400 });
    if (!/\.xlsx$/i.test(file.name || "") || file.size === 0 || file.size > MAX_FILE_SIZE) return NextResponse.json({ message: "Érvényes, legfeljebb 8 MB-os .xlsx fájlt válassz." }, { status: 400 });

    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer", cellDates: true });
    const presentSheets = importSheets.filter(([name]) => workbook.Sheets[name]);
    if (!presentSheets.length) return NextResponse.json({ message: "A fájlban nem találhatók a laptoplapok." }, { status: 400 });
    const parsed = presentSheets.flatMap(([name, type]) => parseSheet(workbook, name, type));
    if (!parsed.length) return NextResponse.json({ message: "Nem található importálható laptop a fájlban." }, { status: 400 });

    await ensureDeviceHistoryTable(); await ensureAssigneeColumn(); await ensureArchiveColumn(); await ensureAssetColumns();
    const [statuses] = await pool.execute("SELECT id, name FROM status");
    const statusByName = new Map(statuses.map((status) => [status.name, status.id]));
    const serials = new Set(); const skipped = []; const commentUpdates = [];
    const candidates = parsed.filter((item) => {
      const serial = normalizedText(item.data.serialNumber);
      if (serial && serials.has(serial)) { skipped.push({ sheet: item.sheetName, row: item.row, message: "Az SN a fájlban már szerepel; a későbbi sor kimarad." }); return false; }
      if (serial) serials.add(serial); item.data.statusId = statusByName.get(item.data.statusName) || statusByName.get("Raktáron"); return true;
    });
    const importRows = [];
    for (const item of candidates) {
      const duplicates = await findDeviceDuplicates(pool, item.data);
      if (!duplicates.length) { importRows.push(item); continue; }
      // Új készülék nem jön létre ismétlődő SN-nel, de az Excelben szereplő friss
      // megjegyzést ugyanahhoz a már létező géphez biztonságosan hozzárendeljük.
      const existing = duplicates.find((device) => device.sameSerialNumber) || duplicates[0];
      if (item.data.comment) commentUpdates.push({ item, existing });
      else skipped.push({ sheet: item.sheetName, row: item.row, message: "Az SN már szerepel a nyilvántartásban." });
    }
    if (!importRows.length && !commentUpdates.length) return NextResponse.json({ imported: 0, updated: 0, skipped: skipped.length, message: "Nem volt új importálható eszköz vagy frissíthető megjegyzés.", skipped });

    connection = await pool.getConnection(); await connection.beginTransaction();
    for (const item of importRows) {
      const d = item.data;
      const [result] = await connection.execute(
        `INSERT INTO devices (name, serial_number, ipei, asset_type, brand, model, location, status_id, assigned_to, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [d.name, d.serialNumber || null, null, d.assetType, d.brand || null, d.model || null, d.location || null, d.statusId, d.assignedTo || null,
          storeAssetMetadata({ assetType: d.assetType, brand: d.brand, model: d.model, location: d.location, comment: d.comment })]
      );
      await addDeviceHistory(connection, result.insertId, "Excel importálás", `Az eszköz a „${file.name}” fájl ${item.sheetName} lapjáról került rögzítésre.`, user.id);
      for (const entry of item.assignmentHistory) await addDeviceHistory(connection, result.insertId, "Korábbi kiosztás", entry.details, user.id);
    }
    for (const { item, existing } of commentUpdates) {
      const current = readAssetMetadata(existing);
      const comments = [current.comment, item.data.comment].filter(Boolean);
      const comment = [...new Set(comments)].join(" — ");
      await connection.execute(
        "UPDATE devices SET asset_type = ?, brand = ?, model = ?, location = ?, comment = ? WHERE id = ?",
        [current.assetType, current.brand || null, current.model || null, current.location || null, storeAssetMetadata({ assetType: current.assetType, brand: current.brand, model: current.model, location: current.location, comment }), existing.id],
      );
      await addDeviceHistory(connection, existing.id, "Excel megjegyzés frissítése", `A „${file.name}” fájl megjegyzése bekerült az eszközhöz.`, user.id);
    }
    await connection.commit();
    const laptopCount = importRows.filter((item) => item.data.assetType === "laptop").length;
    const updateText = commentUpdates.length ? ` ${commentUpdates.length} meglévő eszköz megjegyzése frissítve.` : "";
    return NextResponse.json({ imported: importRows.length, updated: commentUpdates.length, skipped: skipped.length, message: `${laptopCount} laptop sikeresen importálva.${updateText}${skipped.length ? ` ${skipped.length} ismétlődő sor kimaradt.` : ""}`, skipped }, { status: 201 });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Laptop Excel importálási hiba:", error);
    const connectionFailed = ["ESOCKET", "ECONNREFUSED", "ETIMEDOUT"].includes(error.code);
    const schemaPermissionDenied = [229, 15151].includes(error.number);
    let message = connectionFailed
      ? "Az SQL Server jelenleg nem érhető el, ezért az import nem indult el."
      : schemaPermissionDenied
        ? "Az SQL-fiók nem módosíthatja az eszköztáblát. A rendszergazdai SQL-bővítést egyszer kell lefuttatni."
        : "A laptopimport sikertelen.";
    /* A technikai hibakód nem tartalmaz jelszót vagy üzleti adatot, mégis elég ahhoz,
       hogy a következő próbánál azonnal meg lehessen különböztetni a jogosultsági,
       az SQL-séma- és a hálózati hibát. */
    const errorCode = error.number || error.code || "ISMERETLEN";
    /* A 207 az SQL Server „ismeretlen oszlop” hibája. Az oszlopnév közlése nem
       érzékeny adat, és megszünteti a találgatást, ha a sémafuttatás hiányos. */
    const sqlMessages = [
      error.message,
      error.originalError?.message,
      error.originalError?.info?.message,
      ...(error.precedingErrors || []).flatMap((item) => [item?.message, item?.info?.message]),
    ].filter(Boolean).join(" ");
    const missingColumn = sqlMessages.match(/Invalid column name '([^']+)'/i)?.[1];
    if (missingColumn) message = `${message} Az adatbázisban hiányzó technikai mező: ${missingColumn}. Ez nem Excel-oszlop.`;
    return NextResponse.json({ message: `${message} Hibakód: ${errorCode}.` }, { status: connectionFailed ? 503 : 500 });
  } finally { connection?.release(); }
}

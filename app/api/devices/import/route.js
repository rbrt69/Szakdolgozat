import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import pool from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/auth";
import { validateDeviceInput } from "../../../../lib/validation";
import { addDeviceHistory, ensureDeviceHistoryTable } from "../../../../lib/device-history";
import { ensureAssigneeColumn } from "../../../../lib/device-assignee";
import { ensureArchiveColumn } from "../../../../lib/device-archive";
import { findDeviceDuplicates } from "../../../../lib/device-duplicates";
import { ensureAssetColumns } from "../../../../lib/device-assets";

export const runtime = "nodejs";

const MAX_ROWS = 1000;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function normalizedText(value) {
  return String(value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_\-/]+/g, " ")
    .replace(/\s+/g, " ");
}

const columnAliases = {
  name: ["keszulek neve", "nev", "megnevezes", "eszkoz neve", "device name", "name"],
  serialNumber: ["gyari szam", "gyari szam sn", "sn", "serial number", "serial"],
  ipei: ["ipei", "ipei id"],
  statusName: ["statusz", "status", "allapot"],
  internalNumber: ["belso szam", "belso telefonszam", "internal number", "extensionnumber", "extension number"],
  externalNumber: ["kulso szam", "telefonszam", "external number"],
  assignedTo: ["kiadott szemely", "kiosztott szemely", "felhasznalo", "hasznalo", "assigned to"],
  comment: ["megjegyzes", "comment", "megjegyzesek", "info"],
};

// A korábbi Excel „Kiadható” állapota ugyanazt jelenti, mint az alkalmazásbeli Raktáron.
const statusAliases = new Map([
  ["kiadhato", "raktaron"],
  ["rossz hangszoro", "selejt"],
  ["elhagytak", "selejt"],
  ["nincs meg", "selejt"],
  ["nemkapcsol be rossz mikrofon", "selejt"],
  ["mikrofonhiba", "selejt"],
  ["nem tolt", "selejt"],
  ["nem kezzelfoghato selejt", "selejt"],
  ["nincs", "selejt"],
]);

function resolvedStatusKey(statusName) {
  const key = normalizedText(statusName);
  // Ha az Excelben nem szerepel állapot, a készülék átmenetileg készleten marad.
  if (!key) return "raktaron";
  // A régi Excelben a „Raktáron - kiadható” ugyanúgy készleten levő készüléket jelent.
  if (key.startsWith("raktaron ")) return "raktaron";
  return statusAliases.get(key) || key;
}

function valueFromRow(row, aliases) {
  const matchingHeader = Object.keys(row).find((header) => aliases.includes(normalizedText(header)));
  return matchingHeader === undefined ? "" : String(row[matchingHeader] ?? "").trim();
}

function readableValidationErrors(errors) {
  return Object.values(errors).join(" ");
}

function optionalValueWithOverflowNote(value, maximumLength, label) {
  const text = String(value || "").trim();
  if (text.length <= maximumLength) return { value: text, note: "" };
  /* A régi Excelben a telefonszám-oszlopokban néha megjegyzés szerepel.
     A szöveget nem veszítjük el és nem csonkítjuk: átkerül a korlátlan megjegyzés mezőbe. */
  return { value: "", note: `${label}: ${text}` };
}

export async function POST(request) {
  let connection;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "Az importáláshoz be kell lépni." }, { status: 401 });
    if (user.role !== "admin") return NextResponse.json({ message: "Excelből csak adminisztrátor importálhat készülékeket." }, { status: 403 });

    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ message: "Válassz ki egy Excel-fájlt." }, { status: 400 });
    }
    if (!/\.xlsx$/i.test(file.name || "")) {
      return NextResponse.json({ message: "Csak .xlsx formátumú Excel-fájl importálható." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ message: "Az Excel-fájl üres vagy nagyobb 5 MB-nál." }, { status: 400 });
    }

    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return NextResponse.json({ message: "Az Excel-fájl nem tartalmaz munkalapot." }, { status: 400 });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName], { defval: "", raw: false });
    if (rows.length === 0) return NextResponse.json({ message: "Az Excel első munkalapja üres." }, { status: 400 });
    if (rows.length > MAX_ROWS) return NextResponse.json({ message: `Egyszerre legfeljebb ${MAX_ROWS} sor importálható.` }, { status: 400 });

    const presentHeaders = Object.keys(rows[0]).map(normalizedText);
    const requiredColumns = ["name", "serialNumber", "ipei", "statusName"];
    const missingColumns = requiredColumns.filter((field) => !columnAliases[field].some((alias) => presentHeaders.includes(alias)));
    if (missingColumns.length > 0) {
      return NextResponse.json({
        message: "Hiányzó kötelező oszlop az Excelben.",
        errors: missingColumns.map((field) => ({ row: 1, message: `Hiányzik: ${field === "name" ? "Készülék neve" : field === "serialNumber" ? "Gyári szám" : field === "ipei" ? "IPEI" : "Státusz"}.` })),
      }, { status: 400 });
    }

    await ensureDeviceHistoryTable();
    await ensureAssigneeColumn();
    await ensureArchiveColumn();
    // A telefonimport is ugyanazt az általános eszköztáblát használja.
    await ensureAssetColumns();
    const [statuses] = await pool.execute("SELECT id, name FROM status");
    const statusByName = new Map(statuses.map((status) => [normalizedText(status.name), status]));
    const parsedRows = rows.map((row, index) => {
      /* A régi nyilvántartásban az Állapot oszlop gyakran ilyen: „Kiadható, a raktárban”.
       * Ilyenkor a vessző előtti rész az adatbázis-státusz, a maradék pedig megjegyzésként megmarad. */
      const rawStatus = valueFromRow(row, columnAliases.statusName);
      const [statusName, ...statusCommentParts] = rawStatus.split(",");
      const statusKey = resolvedStatusKey(statusName);
      const status = statusByName.get(statusKey);
      const originalComment = valueFromRow(row, columnAliases.comment);
      const originalName = valueFromRow(row, columnAliases.name);
      const generatedName = originalName || `Ismeretlen készülék (${index + 2}. sor)`;
      const internalNumber = optionalValueWithOverflowNote(valueFromRow(row, columnAliases.internalNumber), 10, "Belső szám");
      const externalNumber = optionalValueWithOverflowNote(valueFromRow(row, columnAliases.externalNumber), 20, "Külső szám");
      const assignedTo = optionalValueWithOverflowNote(valueFromRow(row, columnAliases.assignedTo), 100, "Kiadott személy");
      const statusComment = statusCommentParts.join(",").trim();
      const statusWasConverted = normalizedText(statusName) !== statusKey;
      const convertedStatusComment = statusWasConverted
        ? (statusName ? statusName.trim() : "Állapot nincs megadva")
        : "";
      return {
        row: index + 2,
        data: {
          name: generatedName,
          serialNumber: valueFromRow(row, columnAliases.serialNumber),
          ipei: valueFromRow(row, columnAliases.ipei),
          statusId: status?.id ?? 0,
          internalNumber: internalNumber.value,
          externalNumber: externalNumber.value,
          assignedTo: assignedTo.value,
          comment: [originalComment, statusComment, convertedStatusComment, originalName ? "" : "Készüléknév nincs megadva", internalNumber.note, externalNumber.note, assignedTo.note].filter(Boolean).join(" — "),
        },
        statusName,
        statusKey,
      };
    });

    const errors = [];
    const skippedRows = [];
    const rowsForDatabase = [];
    const serialsInFile = new Map();
    const ipeisInFile = new Map();
    for (const item of parsedRows) {
      // Ismeretlen státusznál a saját, érthetőbb hibánkat mutatjuk; a második,
      // általános „Érvényes státuszt kell választani” üzenet ilyenkor felesleges lenne.
      const validation = validateDeviceInput({ ...item.data, statusId: item.data.statusId || 1 });
      if (!statusByName.has(item.statusKey)) {
        errors.push({ row: item.row, message: `Ismeretlen státusz: „${item.statusName || "üres"}”.` });
      }
      if (!validation.valid) errors.push({ row: item.row, message: readableValidationErrors(validation.errors) });
      const serialKey = normalizedText(item.data.serialNumber);
      const ipeiKey = normalizedText(item.data.ipei);
      const duplicateMessages = [];
      if (serialKey && serialsInFile.has(serialKey)) duplicateMessages.push(`a gyári szám az Excel ${serialsInFile.get(serialKey)}. sorában is szerepel`);
      if (ipeiKey && ipeisInFile.has(ipeiKey)) duplicateMessages.push(`az IPEI azonosító az Excel ${ipeisInFile.get(ipeiKey)}. sorában is szerepel`);
      if (duplicateMessages.length > 0) {
        // Az első előfordulás a hiteles rekord; a későbbi ismétlődést nem szúrjuk be újra.
        skippedRows.push({ row: item.row, message: duplicateMessages.join(" és ") });
        continue;
      }
      serialsInFile.set(serialKey, item.row);
      ipeisInFile.set(ipeiKey, item.row);
      rowsForDatabase.push(item);
    }
    if (errors.length > 0) return NextResponse.json({ message: "Az Excelben javítandó adatok vannak; semmi nem került importálásra.", errors }, { status: 400 });

    const importRows = [];
    for (const item of rowsForDatabase) {
      const duplicates = await findDeviceDuplicates(pool, item.data);
      if (duplicates.length > 0) {
        skippedRows.push({ row: item.row, message: "A gyári szám vagy az IPEI már szerepel a nyilvántartásban." });
      } else {
        importRows.push(item);
      }
    }
    if (importRows.length === 0) {
      return NextResponse.json({ imported: 0, skipped: skippedRows.length, message: "Nem volt új, importálható készülék; az ismétlődő sorok kimaradtak." });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    for (const item of importRows) {
      const device = item.data;
      const [result] = await connection.execute(
        `INSERT INTO devices (name, serial_number, ipei, status_id, internal_number, external_number, assigned_to, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [device.name, device.serialNumber || null, device.ipei || null, device.statusId, device.internalNumber || null, device.externalNumber || null, device.assignedTo || null, device.comment || null],
      );
      await addDeviceHistory(connection, result.insertId, "Excel importálás", `Az eszköz a „${file.name}” fájlból került rögzítésre.`, user.id);
    }
    await connection.commit();
    const skippedMessage = skippedRows.length ? ` ${skippedRows.length} ismétlődő sor kimaradt.` : "";
    return NextResponse.json({ imported: importRows.length, skipped: skippedRows.length, message: `${importRows.length} készülék sikeresen importálva.${skippedMessage}` }, { status: 201 });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ message: "Egy gyári szám vagy IPEI azonosító már létezik; semmi nem került importálásra." }, { status: 409 });
    }
    console.error("Excel importálási hiba:", error);
    return NextResponse.json({ message: "Az Excel importálása sikertelen." }, { status: 500 });
  } finally {
    connection?.release();
  }
}

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { validateDeviceInput } from "../lib/validation.js";

// A tesztek a kliens- és szerveroldalon közösen használt ellenőrző függvényt vizsgálják.
describe("Eszközadatok validációja", () => {
  // Kiinduló, minden kötelező feltételnek megfelelő készülékadat.
  const validDevice = {
    name: "DECT készülék",
    serialNumber: "SN-0001",
    ipei: "1234567890123",
    statusId: 1,
  };

  test("elfogadja a 12 számjegyű IPEI azonosítót", () => {
    assert.equal(validateDeviceInput({ ...validDevice, ipei: "123456789012" }).valid, true);
  });

  for (const ipei of ["12345678901234", "1234567890*12"]) {
    test("elutasítja a hibás IPEI-t: " + ipei, () => {
      assert.ok(validateDeviceInput({ ...validDevice, ipei }).errors.ipei);
    });
  }

  test("elfogadja a 13 számjegyű IPEI azonosítót", () => {
    assert.equal(validateDeviceInput(validDevice).valid, true);
  });

  test("elfogadja a csillaggal végződő IPEI azonosítót", () => {
    const result = validateDeviceInput({ ...validDevice, ipei: "123456789012*" });
    assert.equal(result.valid, true);
  });

  test("elutasítja a 11 számjegyű IPEI azonosítót", () => {
    const result = validateDeviceInput({ ...validDevice, ipei: "12345678901" });
    assert.equal(result.valid, false);
    assert.ok(result.errors.ipei);
  });

  test("elfogadja az IPEI nélküli laptoprekordot", () => {
    const result = validateDeviceInput({
      name: "Teszt laptop",
      assetType: "laptop",
      serialNumber: "TEST-LAPTOP-01",
      statusId: 1,
    });
    assert.equal(result.valid, true);
  });

  test("elutasítja az érvénytelen eszköztípust", () => {
    const result = validateDeviceInput({
      name: "Ismeretlen eszköz",
      assetType: "invalid-type",
      statusId: 1,
    });
    assert.equal(result.valid, false);
    assert.ok(result.errors.assetType);
  });
});

"use client";

import { useEffect, useState } from "react";
import { validateDeviceInput } from "../lib/validation";
import DeviceStatusFields from "./DeviceStatusFields";
import DuplicateDeviceNotice from "./DuplicateDeviceNotice";

function toForm(device) {
  /* A táblázatból kapott adat lehet null vagy szám típusú is, az inputmezők viszont
   * megbízhatóan szöveges értékkel működnek. Ez a segédfüggvény ezért üres szöveget ad,
   * ha egy választható adat hiányzik, a statusId-t pedig szöveggé alakítja a select miatt. */
  return {
    name: device.name || "",
    assetType: device.assetType || "phone",
    serialNumber: device.serialNumber || "",
    ipei: device.ipei || "",
    brand: device.brand || "",
    model: device.model || "",
    location: device.location || "",
    statusId: String(device.statusId || ""),
    secondaryStatusId: String(device.secondaryStatusId || ""),
    internalNumber: device.internalNumber || "",
    externalNumber: device.externalNumber || "",
    assignedTo: device.assignedTo || "",
    comment: device.comment || "",
  };
}

function toReplacementForm(form, statuses) {
  const activeStatus = statuses.find((status) => status.name === "Használatban");
  return { ...form, serialNumber: "", ipei: "", secondaryStatusId: "", statusId: String(activeStatus?.id || form.statusId) };
}

export default function DeviceEditor({ device, statuses, onSaved, onClose, onDeleted, showClose = true, showHeading = true, initialReplacement = false }) {
  /* Két külön űrlapállapot szerepel itt. A form az eredeti készülék szerkesztéséhez kell.
   * A replacementForm csak készülékcsere közben jön létre; így a régi telefon adatainak
   * módosítása és az új telefon adatainak felvétele nem keveredik össze. */
  const [form, setForm] = useState(() => toForm(device));
  const [replacementForm, setReplacementForm] = useState(() => initialReplacement ? toReplacementForm(toForm(device), statuses) : null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [saving, setSaving] = useState(false);
  const [duplicates, setDuplicates] = useState([]);
  const [stockPhones, setStockPhones] = useState([]);
  const [selectedStockPhoneId, setSelectedStockPhoneId] = useState("");

  useEffect(() => {
    if (!replacementForm) return undefined;

    let active = true;
    async function loadStockPhones() {
      try {
        const response = await fetch("/api/devices");
        const result = await response.json();
        if (!response.ok || !active) return;
        setStockPhones((result.devices || []).filter((item) => (
          item.assetType === "phone"
          && item.statusName === "Raktáron"
          && String(item.id) !== String(device.id)
        )));
      } catch {
        // A hagyományos, új készüléket rögzítő csere ilyenkor továbbra is használható.
      }
    }

    loadStockPhones();
    return () => { active = false; };
  }, [replacementForm, device.id]);

  function updateForm(event, replacement = false) {
    const { name, value } = event.target;
    const previous = replacement ? replacementForm : form;
    const next = { ...previous, [name]: value };
    if (replacement) setReplacementForm(next);
    else setForm(next);
    setDuplicates([]);
    setErrors(validateDeviceInput(next).errors);
  }

  async function saveChanges(event) {
    /* A PATCH HTTP-művelet már létező erőforrás részleges/frissítő módosítására való.
     * Az URL-ben lévő device.id alapján a szerver pontosan tudja, melyik adatbázissort
     * kell frissíteni. Sikernél az onSaved újratölti a háttérben lévő készüléklistát. */
    event.preventDefault();
    const validation = validateDeviceInput(form);
    setErrors(validation.errors);
    setMessage("");
    setMessageType("");
    if (!validation.valid) return;
    setSaving(true);
    const response = await fetch(`/api/devices/${device.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const result = await response.json();
    setSaving(false);
    if (!response.ok) {
      setErrors(result.errors || {});
      setMessage(result.message || "A módosítás sikertelen.");
      setMessageType("error");
      setDuplicates(result.duplicates || []);
      return;
    }
    setMessage("A módosítás sikeresen mentve.");
    setMessageType("success");
    onSaved();
  }

  function startReplacement() {
    /* Készülékcserénél a név, telefonszámok, kiosztott személy és megjegyzés átvihető,
     * mert ezek jellemzően ugyanahhoz a használóhoz tartoznak. Az SN és IPEI azonban
     * egyedi azonosító, ezért szándékosan kiürítjük, hogy az új telefon adatai legyenek megadva. */
    setReplacementForm(toReplacementForm(form, statuses));
    setErrors({});
    setMessage("");
    setMessageType("");
    setSelectedStockPhoneId("");
  }

  async function saveReplacement(event) {
    /* A készülékcsere nem sima szerkesztés: a szerver egy adatbázis-tranzakcióban hoz létre
     * új készüléket, majd a régi státuszát Selejtre állítja. Emiatt nem fordulhat elő,
     * hogy az egyik művelet sikeres, a másik pedig sikertelen legyen. */
    event.preventDefault();
    const validation = validateDeviceInput(replacementForm);
    setErrors(validation.errors);
    setMessage("");
    setMessageType("");
    if (!validation.valid) return;
    setSaving(true);
    const usesStockPhone = Boolean(selectedStockPhoneId);
    const response = await fetch(`/api/devices/${device.id}/replacement`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...replacementForm,
        ...(usesStockPhone ? { existingDeviceId: Number(selectedStockPhoneId), secondaryStatusId: undefined } : {}),
      }),
    });
    const result = await response.json();
    setSaving(false);
    if (!response.ok) {
      setErrors(result.errors || {});
      setMessage(result.message || "A telefoncsere sikertelen.");
      setMessageType("error");
      setDuplicates(result.duplicates || []);
      return;
    }
    setMessage(usesStockPhone
      ? "A raktári telefon használatba került, a korábbi készülék Selejt státuszban maradt."
      : "Az új telefon rögzítve, a régi készülék Selejt státuszba került.");
    setMessageType("success");
    setReplacementForm(null);
    onSaved();
  }

  async function archiveDevice() {
    // A törlés nem fizikai törlés: a rekord megmarad az adatbázisban, csak eltűnik az aktív listából.
    if (!window.confirm(`Biztosan törlöd ezt a készüléket: ${device.name}?`)) return;
    const response = await fetch(`/api/devices/${device.id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.message || "A törlés sikertelen.");
      setMessageType("error");
      return;
    }
    onDeleted?.();
  }

  function renderFields(currentForm, isReplacement) {
    // Ugyanazokat a mezőket használjuk szerkesztéshez és cseréhez, így nem duplikálunk kódot.
    return <>
      <label>Eszköz típusa<select name="assetType" value={currentForm.assetType} onChange={(event) => updateForm(event, isReplacement)} disabled={isReplacement}><option value="phone">Telefon</option><option value="laptop">Laptop</option></select></label>
      <label>Eszköz neve<input name="name" value={currentForm.name} onChange={(event) => updateForm(event, isReplacement)} /></label>
      {errors.name && <small className="field-error">{errors.name}</small>}
      {<><label>Gyári szám (SN)<input name="serialNumber" value={currentForm.serialNumber} onChange={(event) => updateForm(event, isReplacement)} /></label>{errors.serialNumber && <small className="field-error">{errors.serialNumber}</small>}</>}
      {currentForm.assetType === "phone" && <><label>IPEI azonosító<input name="ipei" value={currentForm.ipei} onChange={(event) => updateForm(event, isReplacement)} inputMode="text" maxLength="13" /></label>{errors.ipei && <small className="field-error">{errors.ipei}</small>}</>}
      {currentForm.assetType !== "phone" && <><label>Márka<input name="brand" value={currentForm.brand} onChange={(event) => updateForm(event, isReplacement)} /></label><label>Modell<input name="model" value={currentForm.model} onChange={(event) => updateForm(event, isReplacement)} /></label><label>Terület / Helyszín / Pozíció<input name="location" value={currentForm.location} onChange={(event) => updateForm(event, isReplacement)} /></label></>}
      <DeviceStatusFields form={currentForm} statuses={statuses} onChange={(event) => updateForm(event, isReplacement)} errors={errors} />
      {currentForm.assetType === "phone" && <><label>Belső szám<input name="internalNumber" value={currentForm.internalNumber} onChange={(event) => updateForm(event, isReplacement)} maxLength="10" /></label><label>Külső szám<input name="externalNumber" value={currentForm.externalNumber} onChange={(event) => updateForm(event, isReplacement)} maxLength="20" /></label></>}
      {<label>Kiosztott személy<input name="assignedTo" value={currentForm.assignedTo} onChange={(event) => updateForm(event, isReplacement)} maxLength="100" placeholder="Például: Kiss Anna" /></label>}
      <label>Megjegyzés<textarea name="comment" value={currentForm.comment} onChange={(event) => updateForm(event, isReplacement)} rows="3" /></label>
    </>;
  }

  const selectedStockPhone = stockPhones.find((item) => String(item.id) === selectedStockPhoneId);

  function selectStockPhone(event) {
    setSelectedStockPhoneId(event.target.value);
    setErrors({});
    setMessage("");
    setMessageType("");
    setDuplicates([]);
  }

  return (
    <section className="editor-panel">
      {showHeading && (showClose || replacementForm) && <div className="editor-heading"><h2>{replacementForm ? "Telefon cseréje" : "Eszköz szerkesztése"}</h2>{showClose && <button className="close-button" type="button" onClick={onClose}>Bezárás</button>}</div>}
      {replacementForm ? (
        <form className="device-form replacement-form" onSubmit={saveReplacement} noValidate>
          <div className="replacement-form-content">
            <p>Választhatsz már raktáron lévő telefont, vagy új telefont is rögzíthetsz.</p>
            <label>
              Raktáron lévő cserekészülék
              <select value={selectedStockPhoneId} onChange={selectStockPhone}>
                <option value="">Új telefon rögzítése</option>
                {stockPhones.map((stockPhone) => (
                  <option key={stockPhone.id} value={stockPhone.id}>
                    {stockPhone.name} — SN: {stockPhone.serialNumber || "nincs megadva"}
                  </option>
                ))}
              </select>
            </label>
            {selectedStockPhone ? (
              <p className="replacement-hint">
                A kiválasztott raktári telefon SN- és IPEI-azonosítója megmarad. A készülék Használatban státuszt kap, a korábbi Selejt készülék pedig a nyilvántartásban marad.
              </p>
            ) : <>
              <p>A mezők a régi készülék adataival vannak kitöltve. Az új telefonhoz adj meg új SN- és IPEI-azonosítót.</p>
              {renderFields(replacementForm, true)}
            </>}
            {message && <p className={messageType === "error" ? "form-message form-error-message" : "form-message"}>{message}</p>}
            <DuplicateDeviceNotice devices={duplicates} />
          </div>
          <div className="replacement-submit-actions">
            <button className="button" disabled={saving}>{saving ? "Mentés..." : selectedStockPhone ? "Raktári telefon használatba adása" : "Új telefon rögzítése és régi selejtezése"}</button>
          </div>
        </form>
      ) : (
        <form className="device-form" onSubmit={saveChanges} noValidate>
          {renderFields(form, false)}
          {message && <p className={messageType === "error" ? "form-message form-error-message" : "form-message"}>{message}</p>}
          <DuplicateDeviceNotice devices={duplicates} />
          <div className="editor-actions"><button className="button" disabled={saving}>{saving ? "Mentés..." : "Módosítások mentése"}</button>{form.assetType === "phone" && <button className="secondary-button" type="button" onClick={startReplacement}>Telefon cseréje</button>}<button className="archive-button" type="button" onClick={archiveDevice}>Törlés</button></div>
        </form>
      )}
    </section>
  );
}

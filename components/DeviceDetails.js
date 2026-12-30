"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { validateDeviceInput } from "../lib/validation";
import DeviceStatusFields from "./DeviceStatusFields";
import DeviceStatusBadges from "./DeviceStatusBadges";
import DuplicateDeviceNotice from "./DuplicateDeviceNotice";
import DeviceEditor from "./DeviceEditor";
import { takePrefetchedDeviceDetails } from "../lib/device-details-cache";

function formatDate(dateValue) {
  // Az adatbázis dátumát magyar formátumú, olvasható dátummá alakítjuk.
  return new Intl.DateTimeFormat("hu-HU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(dateValue));
}

function toEditForm(device) {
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

export default function DeviceDetails({ deviceId }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedAction = searchParams.get("action");
  // A részletes oldal a kapott ID alapján tölti be a készüléket és az előzményeit.
  const [data, setData] = useState({ device: null, history: [], statuses: [], isAdmin: false, loading: true, error: "" });
  const [reloadToken, setReloadToken] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [replacementOpen, setReplacementOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [duplicates, setDuplicates] = useState([]);
  const [saving, setSaving] = useState(false);
  const handledRequestedAction = useRef(null);

  useEffect(() => {
    async function loadDevice() {
      // A dinamikus URL-ben lévő ID-val kérjük le az adott rekordot.
      try {
        let result = await takePrefetchedDeviceDetails(deviceId);
        if (!result) {
          const response = await fetch(`/api/devices/${deviceId}`);
          result = await response.json();
          if (!response.ok) throw new Error(result.message);
        }
        setData({ device: result.device, history: result.history, statuses: result.statuses || [], isAdmin: result.isAdmin === true, loading: false, error: "" });
      } catch (error) {
        setData({ device: null, history: [], statuses: [], isAdmin: false, loading: false, error: error.message || "Az eszköz adatlapja nem tölthető be." });
      }
    }

    loadDevice();
  }, [deviceId, reloadToken]);

  useEffect(() => {
    if (!replacementOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [replacementOpen]);

  useEffect(() => {
    if (!requestedAction || handledRequestedAction.current === requestedAction || data.loading || !data.device) return;

    handledRequestedAction.current = requestedAction;
    const openRequestedAction = window.setTimeout(() => {
      if (!data.isAdmin) return;

      if (requestedAction === "edit") {
        setForm(toEditForm(data.device));
        setErrors({});
        setMessage("");
        setDuplicates([]);
        setEditorOpen(true);
      }
      if (requestedAction === "replace" && data.device.assetType === "phone") {
        setReplacementOpen(true);
      }
    }, 0);

    return () => window.clearTimeout(openRequestedAction);
  }, [data.device, data.isAdmin, data.loading, requestedAction]);

  if (data.loading) return <p>Eszközadatok betöltése…</p>;
  if (data.error) return <p className="error-message">{data.error}</p>;

  const { device, history } = data;
  const currentForm = form || toEditForm(device);

  function startEditing() {
    setForm(toEditForm(device));
    setErrors({});
    setMessage("");
    setDuplicates([]);
    setEditorOpen(true);
  }

  function cancelEditing() {
    setForm(null);
    setErrors({});
    setMessage("");
    setDuplicates([]);
    setEditorOpen(false);
  }

  function updateForm(event) {
    const { name, value } = event.target;
    const nextForm = { ...currentForm, [name]: value };
    setForm(nextForm);
    setErrors(validateDeviceInput(nextForm).errors);
    setDuplicates([]);
  }

  async function saveChanges() {
    const validation = validateDeviceInput(currentForm);
    setErrors(validation.errors);
    setMessage("");
    if (!validation.valid) return;

    setSaving(true);
    try {
      const response = await fetch(`/api/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(currentForm),
      });
      const result = await response.json();
      if (!response.ok) {
        setErrors(result.errors || {});
        setDuplicates(result.duplicates || []);
        setMessage(result.message || "A módosítás sikertelen.");
        return;
      }

      setForm(null);
      setEditorOpen(false);
      setReloadToken((current) => current + 1);
    } catch {
      setMessage("A módosítás sikertelen. Próbáld újra.");
    } finally {
      setSaving(false);
    }
  }

  // Az adatmezők tömbből készülnek, így egységes rácsban jelennek meg.
  const fields = [
    ["Eszköz neve", device.name],
    ...(device.assetType === "phone"
      ? [["Gyári szám (SN)", device.serialNumber], ["IPEI azonosító", device.ipei || "—"], ["Belső szám", device.internalNumber || "—"], ["Külső szám", device.externalNumber || "—"]]
        : [["Gyári szám (SN)", device.serialNumber || "—"], ["Márka", device.brand || "—"], ["Modell", device.model || "—"], ["Terület / Helyszín / Pozíció", device.location || "—"], ["Kiosztott személy", device.assignedTo || "—"]]),
    ["Rögzítés dátuma", formatDate(device.createdAt)],
    ["Utolsó módosítás", formatDate(device.updatedAt)],
  ];

  function isEditable(label) {
    return !["Rögzítés dátuma", "Utolsó módosítás"].includes(label);
  }

  function inputName(label) {
    return {
      "Eszköz neve": "name",
      "Gyári szám (SN)": "serialNumber",
      "IPEI azonosító": "ipei",
      "Belső szám": "internalNumber",
      "Külső szám": "externalNumber",
      Helyszín: "location",
      Márka: "brand",
      Modell: "model",
      "Terület / Helyszín / Pozíció": "location",
      "Kiosztott személy": "assignedTo",
    }[label];
  }

  function fieldInput(label) {
    const name = inputName(label);
    if (!name) return null;
    return (
      <>
        <input
          aria-label={label}
          name={name}
          value={currentForm[name]}
          onChange={updateForm}
          maxLength={name === "internalNumber" ? 10 : name === "externalNumber" ? 100 : undefined}
        />
        {errors[name] && <small className="field-error">{errors[name]}</small>}
      </>
    );
  }

  return (
    <section className="device-details">
      <div className="device-details-heading">
        <div>
          <h1>{device.name}</h1>
        </div>
        <div className="device-details-actions">
          {editorOpen ? (
            <div className="inline-edit-actions">
              <div className="inline-status-select">
                <DeviceStatusFields form={currentForm} statuses={data.statuses} onChange={updateForm} errors={errors} />
              </div>
              <button className="secondary-button details-edit-button" type="button" onClick={cancelEditing} disabled={saving}>Mégse</button>
              <button className="button details-save-button" type="button" onClick={saveChanges} disabled={saving}>{saving ? "Mentés…" : "Mentés"}</button>
            </div>
          ) : (
            <>
              <DeviceStatusBadges device={device} />
              {data.isAdmin && <button className="secondary-button details-edit-button" type="button" onClick={startEditing}>Szerkesztés</button>}
              {data.isAdmin && device.assetType === "phone" && <button className="secondary-button details-edit-button" type="button" onClick={() => setReplacementOpen(true)}>Telefon cseréje</button>}
            </>
          )}
        </div>
      </div>
      <div className="device-details-grid">
        {fields.map(([label, value]) => (
          <div className="device-detail-field" key={label}>
            <span>{label}</span>
            {editorOpen && isEditable(label) ? fieldInput(label) : <strong>{value}</strong>}
          </div>
        ))}
      </div>

      <section className="device-note">
        <h2>Megjegyzés</h2>
        {editorOpen ? (
          <>
            <textarea aria-label="Megjegyzés" name="comment" value={currentForm.comment} onChange={updateForm} rows="3" />
            {errors.comment && <small className="field-error">{errors.comment}</small>}
          </>
        ) : <p>{device.comment || "Nincs megjegyzés az eszközhöz."}</p>}
        {message && <p className="form-message form-error-message inline-edit-message">{message}</p>}
        <DuplicateDeviceNotice devices={duplicates} />
      </section>

      {/* Az idővonal az adatbázis device_history táblájának eseményeit listázza. */}
      <section className="device-history">
        <h2>Előzmények</h2>
        {history.length === 0 ? (
          <p>Még nincs rögzített esemény ehhez a készülékhez.</p>
        ) : (
          <ol>
            {history.map((entry) => (
              <li key={entry.id}>
                <span className="history-marker" aria-hidden="true" />
                <div>
                  <strong>{entry.action}</strong>
                  {entry.details && <p>{entry.details}</p>}
                  {(entry.actorName || entry.actorUsername) && <p className="history-actor">Módosította: {entry.actorName || entry.actorUsername}</p>}
                  <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <button className="secondary-button details-list-link" type="button" onClick={() => router.back()}>Vissza a készülékekhez</button>

      {replacementOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setReplacementOpen(false)}>
          <section className="device-modal editor-modal" aria-labelledby="replace-phone-title" aria-modal="true" role="dialog" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-heading">
              <div>
                <p className="modal-kicker">KÉSZÜLÉKCSERE</p>
                <h2 id="replace-phone-title">Telefon cseréje</h2>
              </div>
              <button className="modal-close" type="button" onClick={() => setReplacementOpen(false)} aria-label="Ablak bezárása">×</button>
            </div>
            <DeviceEditor
              device={device}
              statuses={data.statuses}
              initialReplacement
              showClose={false}
              showHeading={false}
              onSaved={() => {
                setReplacementOpen(false);
                setReloadToken((current) => current + 1);
              }}
            />
          </section>
        </div>
      )}
    </section>
  );
}

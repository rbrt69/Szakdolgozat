"use client";

import { useState } from "react";
import { validateDeviceInput } from "../lib/validation";
import DeviceStatusFields from "./DeviceStatusFields";
import DuplicateDeviceNotice from "./DuplicateDeviceNotice";
import { deviceCategoryLabel, deviceListAssetType, deviceNavigation, getDeviceCategory } from "../lib/device-categories";


function emptyForm(categoryType) { return { name: "", categoryType, serialNumber: "", ipei: "", brand: "", model: "", location: "", statusId: "", secondaryStatusId: "", internalNumber: "", externalNumber: "", assignedTo: "", comment: "" }; }

export default function DeviceForm({ statuses, onCreated, initialAssetType = "phone", initialCategory = "" }) {
  const initialType = getDeviceCategory(initialCategory)?.assetType === initialAssetType
    ? initialCategory
    : initialAssetType;
  const [form, setForm] = useState(() => emptyForm(initialType));
  const assetType = deviceListAssetType(form.categoryType);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [saving, setSaving] = useState(false);
  const [duplicates, setDuplicates] = useState([]);

  function updateField(event) {
    const { name, value } = event.target;
    const nextForm = { ...form, [name]: value };
    setForm(nextForm);
    setDuplicates([]);
    setErrors(validateDeviceInput({ ...nextForm, assetType: deviceListAssetType(nextForm.categoryType) }).errors);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const { categoryType, ...fields } = form;
    const deviceInput = { ...fields, assetType };
    const validation = validateDeviceInput(deviceInput);
    setErrors(validation.errors);
    setMessage("");
    setMessageType("");
    if (!validation.valid) return;

    setSaving(true);
    const comment = form.comment;
    const response = await fetch("/api/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...deviceInput, comment }),
    });
    const result = await response.json();
    setSaving(false);

    if (!response.ok) {
      setErrors(result.errors || {});
      setMessage(result.message || "A mentés sikertelen.");
      setMessageType("error");
      setDuplicates(result.duplicates || []);
      return;
    }

    setForm(emptyForm(initialType));
    setErrors({});
    setDuplicates([]);
    setMessage("Az eszköz rögzítése sikeres.");
    setMessageType("success");
    onCreated();
  }

  function moveToNextField(event) {
    if (event.key !== "Enter" || event.target.tagName !== "INPUT") return;
    const fields = Array.from(event.currentTarget.elements).filter((element) => (
      ["INPUT", "SELECT", "TEXTAREA"].includes(element.tagName)
      && !element.disabled
      && element.type !== "hidden"
    ));
    const currentIndex = fields.indexOf(event.target);
    const nextField = fields[currentIndex + 1];
    if (!nextField) return;
    event.preventDefault();
    nextField.focus();
  }

  return (
    <form className="device-form" onSubmit={handleSubmit} onKeyDown={moveToNextField} noValidate>
      <h2>Új eszköz rögzítése</h2>
      <div className="device-form-type-field">
        <label>
          Eszköz típusa
          <select name="categoryType" value={form.categoryType} onChange={updateField}>
            {deviceNavigation.map(({ type }) => (
              <option key={type} value={type}>{deviceCategoryLabel(type)}</option>
            ))}
          </select>
        </label>
        {errors.assetType && <small className="field-error">{errors.assetType}</small>}
      </div>
      <div className="device-form-main-fields">
        <div className="device-form-column">
          <div className="device-form-field"><label>Eszköz neve<input name="name" value={form.name} onChange={updateField} /></label>{errors.name && <small className="field-error">{errors.name}</small>}</div>
          {<div className="device-form-field"><label>Gyári szám (SN)<input name="serialNumber" value={form.serialNumber} onChange={updateField} /></label>{errors.serialNumber && <small className="field-error">{errors.serialNumber}</small>}</div>}
          {assetType === "phone" && <div className="device-form-field"><label>IPEI azonosító<input name="ipei" value={form.ipei} onChange={updateField} inputMode="text" maxLength="13" /></label>{errors.ipei && <small className="field-error">{errors.ipei}</small>}</div>}
          {assetType !== "phone" && <><div className="device-form-field"><label>Márka<input name="brand" value={form.brand} onChange={updateField} /></label></div><div className="device-form-field"><label>Modell<input name="model" value={form.model} onChange={updateField} /></label></div></>}
        </div>
        <div className="device-form-column">
          <DeviceStatusFields form={form} statuses={statuses} onChange={updateField} errors={errors} />
          {assetType === "phone" && <><div className="device-form-field"><label>Belső szám<input name="internalNumber" value={form.internalNumber} onChange={updateField} maxLength="10" /></label></div><div className="device-form-field"><label>Külső szám<input name="externalNumber" value={form.externalNumber} onChange={updateField} maxLength="20" /></label></div></>}
          {assetType !== "phone" && <div className="device-form-field"><label>{"Terület / Helyszín / Pozíció"}<input name="location" value={form.location} onChange={updateField} /></label></div>}
        </div>
      </div>
      <div className="device-form-full-fields">
        {<div className="device-form-field"><label>Kiosztott személy<input name="assignedTo" value={form.assignedTo} onChange={updateField} maxLength="100" placeholder="Például: Kiss Anna" /></label></div>}
        <div className="device-form-field"><label>Megjegyzés<textarea name="comment" value={form.comment} onChange={updateField} rows="3" /></label></div>
      </div>
      <div className="device-form-actions">
        {message && <p className={messageType === "error" ? "form-message form-error-message" : "form-message"}>{message}</p>}
        <DuplicateDeviceNotice devices={duplicates} />
        <button className="button" disabled={saving}>{saving ? "Mentés..." : "Eszköz rögzítése"}</button>
      </div>
    </form>
  );
}

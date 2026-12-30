"use client";

import { useState } from "react";

const importedSheets = ["Laptops in WH Stock-Good", "Laptops in USE", "NOT GOOD Laptops", "NOT Standard Laptops"];

export default function AssetImport() {
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file) { setMessage("Válaszd ki a laptopos Excel-fájlt."); setHasError(true); return; }
    setSubmitting(true); setMessage(""); setHasError(false);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/assets/import", { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) { setMessage(result.message || "Az importálás nem sikerült."); setHasError(true); return; }
      setMessage(result.message); setFile(null); event.currentTarget.reset();
    } catch { setMessage("Az importálás közben hálózati hiba történt."); setHasError(true); }
    finally { setSubmitting(false); }
  }

  return (
    <section className="device-form import-panel">
      <h2>Laptopok importálása</h2>
      <p className="import-intro">A fájl kijelölt laptopadatai kerülnek be. A telefonos importtól külön működik, a meglévő telefonadatokat nem módosítja.</p>
      <p className="import-intro"><strong>Beolvasott lapok:</strong> {importedSheets.join(", ")}.</p>
      <p className="import-intro">Az SN alapján ismétlődő sorok kimaradnak. A javítási, selejt- és egyéb állapotszövegek megjegyzésként megmaradnak, az átadási előzmények pedig az eszköz adatlapjára kerülnek.</p>
      <form onSubmit={submit} className="import-form">
        <label>Laptop Excel-fájl (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
        <button className="button" type="submit" disabled={submitting}>{submitting ? "Importálás folyamatban…" : "Laptopok importálása"}</button>
      </form>
      {message && <p className={`form-message ${hasError ? "form-error-message" : ""}`}>{message}</p>}
    </section>
  );
}

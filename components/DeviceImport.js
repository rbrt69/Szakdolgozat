"use client";

import { useState } from "react";

const columns = [
  ["Készülék neve", "kötelező"],
  ["Gyári szám", "kötelező"],
  ["IPEI", "kötelező, 12 vagy 13 karakter"],
  ["Státusz", "kötelező, pl. Raktáron"],
  ["Belső szám", "opcionális"],
  ["Külső szám", "opcionális"],
  ["Kiadott személy", "opcionális"],
  ["Megjegyzés", "opcionális"],
];

export default function DeviceImport() {
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState([]);
  const [hasError, setHasError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file) {
      setMessage("Válassz ki egy .xlsx Excel-fájlt.");
      setHasError(true);
      return;
    }
    setSubmitting(true);
    setMessage("");
    setErrors([]);
    setHasError(false);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/devices/import", { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "Az importálás nem sikerült.");
        setErrors(result.errors || []);
        setHasError(true);
        return;
      }
      setMessage(result.message);
      setFile(null);
      event.currentTarget.reset();
    } catch {
      setMessage("Az importálás közben hálózati hiba történt.");
      setHasError(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="device-form import-panel">
      <h2>Telefonok importálása</h2>
      <p className="import-intro">Csak telefonos Excelhez használd: az első munkalap adatai kerülnek be. Ha akár egy sor hibás, az import nem ír be semmit.</p>
      <div className="table-wrapper import-columns">
        <table>
          <thead><tr><th>Excel oszlop neve</th><th>Elvárás</th></tr></thead>
          <tbody>{columns.map(([name, requirement]) => <tr key={name}><td>{name}</td><td>{requirement}</td></tr>)}</tbody>
        </table>
      </div>
      <form onSubmit={submit} className="import-form">
        <label>Excel-fájl (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
        <button className="button" type="submit" disabled={submitting}>{submitting ? "Importálás folyamatban…" : "Importálás"}</button>
      </form>
      {message && <p className={`form-message ${hasError ? "form-error-message" : ""}`}>{message}</p>}
      {errors.length > 0 && (
        <ul className="import-errors">
          {errors.map((error, index) => <li key={`${error.row}-${index}`}><strong>{error.row}. sor:</strong> {error.message}</li>)}
        </ul>
      )}
    </section>
  );
}

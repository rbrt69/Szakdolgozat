"use client";

import { useCallback, useEffect, useState } from "react";
import DeviceForm from "./DeviceForm";

export default function DeviceManager({ initialAssetType = "phone", initialCategory = "" }) {
  // A státuszokat az adatbázisból kérjük le, hogy a legördülő lista mindig aktuális legyen.
  const [statuses, setStatuses] = useState([]);
  const [error, setError] = useState("");

  const loadStatuses = useCallback(async () => {
    setError("");
    try {
      // A készülék API a státuszlista adatait is visszaadja.
      const response = await fetch("/api/devices");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      setStatuses(result.statuses);
    } catch (loadError) {
      setError(loadError.message || "A státuszlista most nem tölthető be.");
    }
  }, []);

  useEffect(() => {
    // A komponens megjelenésekor elindítjuk a státuszok betöltését.
    const startLoad = setTimeout(loadStatuses, 0);
    return () => clearTimeout(startLoad);
  }, [loadStatuses]);

  return (
    <>
      {error && <p className="error-message">{error}</p>}
      <DeviceForm statuses={statuses} onCreated={loadStatuses} initialAssetType={initialAssetType} initialCategory={initialCategory} />
    </>
  );
}

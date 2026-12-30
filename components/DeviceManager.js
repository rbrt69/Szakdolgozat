"use client";

import { useCallback, useEffect, useState } from "react";
import DeviceForm from "./DeviceForm";

export default function DeviceManager({ initialAssetType = "phone", initialCategory = "" }) {
  const [statuses, setStatuses] = useState([]);
  const [error, setError] = useState("");

  const loadStatuses = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/devices");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      setStatuses(result.statuses);
    } catch (loadError) {
      setError(loadError.message || "A státuszlista most nem tölthető be.");
    }
  }, []);

  useEffect(() => {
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

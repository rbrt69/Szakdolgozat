"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import DeviceTable from "./DeviceTable";
import { deviceListAssetType, deviceListLabel, matchesDeviceList, getDeviceCategory } from "../lib/device-categories";

const nameCollator = new Intl.Collator("hu", { sensitivity: "base", numeric: true });
const standardLaptopGenerations = ["G5", "G6", "G7", "G8", "G9", "G10", "G11", "G2i"];

function modelGeneration(model) {
  const match = String(model || "").match(/\bG(\d+)(i)?\b/i);
  return match ? `G${match[1]}${match[2] ? "i" : ""}` : "";
}

function compareModelGenerations(first, second) {
  const firstMatch = /^G(\d+)(i)?$/i.exec(first);
  const secondMatch = /^G(\d+)(i)?$/i.exec(second);
  if (!firstMatch || !secondMatch) return first.localeCompare(second, "hu", { numeric: true });

  const firstIsNewNaming = Boolean(firstMatch[2]);
  const secondIsNewNaming = Boolean(secondMatch[2]);
  if (firstIsNewNaming !== secondIsNewNaming) return firstIsNewNaming ? 1 : -1;
  return Number(firstMatch[1]) - Number(secondMatch[1]);
}

function takeReturnState(initialType) {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.sessionStorage.getItem("device-list-return-state");
    if (!saved) return null;
    window.sessionStorage.removeItem("device-list-return-state");
    const state = JSON.parse(saved);
    return state?.type === initialType ? state : null;
  } catch { return null; }
}

export default function DeviceList({ initialStatus = "", initialType = "phone", initialQuery = "", initialReplacementMode = false }) {
  const [restoredState] = useState(() => takeReturnState(initialType));
  const pendingScrollY = useRef(restoredState ? Number(restoredState.scrollY) || 0 : null);
  const [replacementMode] = useState(initialReplacementMode);
  const [devices, setDevices] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [query, setQuery] = useState(() => restoredState?.query || initialQuery);
  const [selectedStatus, setSelectedStatus] = useState(() => restoredState?.status || initialStatus);
  const [selectedType, setSelectedType] = useState(() => restoredState?.type || initialType);
  const [selectedModelFilter, setSelectedModelFilter] = useState(() => restoredState?.modelFilter || restoredState?.modelGeneration || "");
  const [sortOrder, setSortOrder] = useState(() => restoredState?.sortOrder || "name-asc");
  const [listPage, setListPage] = useState(() => Number(restoredState?.page) || 1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDevices = useCallback(async (search = "") => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/devices?q=${encodeURIComponent(search)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      setDevices(result.devices);
      setStatuses(result.statuses);
      setIsAdmin(result.isAdmin === true);
    } catch (loadError) {
      setError(loadError.message || "Az eszközlista most nem tölthető be.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const searchDelay = setTimeout(() => loadDevices(query), 250);
    return () => clearTimeout(searchDelay);
  }, [query, loadDevices]);

  useEffect(() => {
    const state = takeReturnState(initialType);
    if (!state) return undefined;
    const timer = window.setTimeout(() => {
      setSelectedType(state.type || initialType);
      setSelectedStatus(state.status || "");
      setSelectedModelFilter(state.modelFilter || state.modelGeneration || "");
      setQuery(state.query || initialQuery);
      setSortOrder(state.sortOrder || "name-asc");
      setListPage(Number(state.page) || 1);
      pendingScrollY.current = Number(state.scrollY) || 0;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialType, initialQuery]);

  useEffect(() => {
    if (pendingScrollY.current === null || loading) return;
    const scrollY = pendingScrollY.current;
    pendingScrollY.current = null;
    const timer = window.setTimeout(() => window.scrollTo({ top: scrollY, behavior: "instant" }), 0);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const listedAssetType = deviceListAssetType(selectedType);
  const category = getDeviceCategory(selectedType);
  const addHref = listedAssetType === "all" ? "/devices" : "/devices?type=" + listedAssetType + (category?.marker ? "&category=" + category.type : "");

  const filteredDevices = useMemo(() => {
    const matchingDevices = devices.filter((device) => (!selectedStatus || device.statusName === selectedStatus || device.secondaryStatusName === selectedStatus)
      && matchesDeviceList(device, selectedType)
      && (!selectedModelFilter
        || (selectedType === "laptop" && modelGeneration(device.model) === selectedModelFilter)
      ));

    return matchingDevices.sort((first, second) => {
      if (sortOrder === "name-asc" || sortOrder === "name-desc") {
        const comparison = nameCollator.compare(first.name || "", second.name || "");
        return sortOrder === "name-asc" ? comparison : -comparison;
      }

      const firstDate = new Date(first.updatedAt || 0).getTime();
      const secondDate = new Date(second.updatedAt || 0).getTime();
      const comparison = firstDate - secondDate || nameCollator.compare(first.name || "", second.name || "");
      return sortOrder === "updated-asc" ? comparison : -comparison;
    });
  }, [devices, selectedStatus, selectedType, selectedModelFilter, sortOrder, listedAssetType]);

  const availableModelFilters = useMemo(() => {

    if (selectedType !== "laptop") return [];
    const generationsInList = Array.from(new Set(
      devices
        .filter((device) => device.assetType === "laptop")
        .map((device) => modelGeneration(device.model))
        .filter(Boolean),
    ));
    return Array.from(new Set([...standardLaptopGenerations, ...generationsInList]))
      .sort(compareModelGenerations);
  }, [devices, selectedType, listedAssetType]);

  function changeSortOrder(nextSortOrder) {
    setSortOrder(nextSortOrder);
    setListPage(1);
  }

  function changeStatusFilter(nextStatus) {
    setSelectedStatus(nextStatus);
    setListPage(1);
  }

  function changeModelFilter(nextFilter) {
    setSelectedModelFilter(nextFilter);
    setListPage(1);
  }

  function changeSearch(nextSearch) {
    if (nextSearch.trim()) {
      setSelectedStatus("");
      setSelectedModelFilter("");
    }
    setQuery(nextSearch);
    setListPage(1);
  }

  async function deleteDevice(device) {
    setError("");
    try {
      const response = await fetch(`/api/devices/${device.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      await loadDevices(query);
    } catch (deleteError) {
      setError(deleteError.message || "Az eszköz törlése sikertelen.");
    }
  }

  return (
    <>
      <header className="page-heading">
        <h1>{deviceListLabel(selectedType) || "Eszközök"}</h1>
      </header>
      <section className="device-list">
      {replacementMode && (
        <p className="replacement-notice">
          Nyisd meg a lecserélendő készülék adatlapját a nevére kattintva, majd ott válaszd a <strong>Telefon cseréje</strong> lehetőséget.
        </p>
      )}
      <div className="device-search-row">
        <div className="search-label search-field">
          <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>
          <input aria-label="Keresés" placeholder="Keresés bármely adatban vagy előzményben" value={query} onChange={(event) => changeSearch(event.target.value)} />
        </div>
        {isAdmin && <Link className="button device-add-button" href={addHref}>Hozzáadás</Link>}
      </div>
      {loading ? <p>Betöltés...</p> : error ? <p className="error-message">{error}</p> : <DeviceTable key={`${selectedType}-${selectedStatus}-${selectedModelFilter}-${query}-${sortOrder}-${listPage}`} devices={filteredDevices} assetType={listedAssetType} statuses={statuses} selectedStatus={selectedStatus} onStatusChange={changeStatusFilter} modelFilters={availableModelFilters} selectedModelFilter={selectedModelFilter} onModelFilterChange={changeModelFilter} modelFilterLabel={"Modell"} initialPage={listPage} onPageChange={setListPage} onOpenDevice={(page) => window.sessionStorage.setItem("device-list-return-state", JSON.stringify({ type: selectedType, status: selectedStatus, modelFilter: selectedModelFilter, query, sortOrder, page, scrollY: window.scrollY }))} sortOrder={sortOrder} onSortChange={changeSortOrder} canDelete={isAdmin} onDelete={deleteDevice} />}
      </section>
    </>
  );
}

"use client";

import DeviceStatusBadges from "./DeviceStatusBadges";
import { deviceTypeLabel } from "../lib/device-categories";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import DeviceSortMenu from "./DeviceSortMenu";
import DeviceStatusFilterMenu from "./DeviceStatusFilterMenu";
import DeviceModelFilterMenu from "./DeviceModelFilterMenu";
import { prefetchDeviceDetails } from "../lib/device-details-cache";

function CommentPreview({ comment }) {
  const value = String(comment || "").trim();
  const statusMatch = value.match(/^(.*?)(?:\s*[—–-]\s*Státusz:\s*)(.+)$/i);
  const description = statusMatch ? statusMatch[1].trim() : value;
  const status = statusMatch ? statusMatch[2].trim() : "";

  if (!description && !status) return <span className="empty-table-value">—</span>;

  return (
    <span className="device-comment-preview" title={value || undefined}>
      {description && <span className="device-comment-text">{description}</span>}
      {status && <span className="device-comment-status">Státusz: {status}</span>}
    </span>
  );
}

function TableValue({ value }) {
  return value || <span className="empty-table-value">—</span>;
}

function formatUpdatedAt(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date,
    dateText: new Intl.DateTimeFormat("hu-HU", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date),
    timeText: new Intl.DateTimeFormat("hu-HU", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date),
  };
}

function UpdatedAtValue({ value }) {
  const formatted = formatUpdatedAt(value);
  if (!formatted) return <span className="empty-table-value">—</span>;
  return (
    <time dateTime={formatted.date.toISOString()}>
      <span>{formatted.dateText}</span>
      <span className="device-updated-time">{formatted.timeText}</span>
    </time>
  );
}

export default function DeviceTable({ devices, assetType, statuses, selectedStatus, onStatusChange, modelFilters = [], selectedModelFilter = "", onModelFilterChange, modelFilterLabel = "Modell", initialPage = 1, onPageChange, onOpenDevice, sortOrder, onSortChange, canDelete = false, onDelete }) {
  const router = useRouter();
  const [page, setPage] = useState(initialPage);
  const [contextMenu, setContextMenu] = useState(null);
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(devices.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleDevices = useMemo(
    () => devices.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [devices, currentPage],
  );

  useEffect(() => {
    function closeContextMenu() {
      setContextMenu(null);
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") closeContextMenu();
    }
    document.addEventListener("mousedown", closeContextMenu);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeContextMenu);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const listedAssetType = assetType === "all" ? "all" : devices[0]?.assetType || assetType;
  const isAllList = listedAssetType === "all";
  const isPhoneList = listedAssetType === "phone";
  const isLaptopList = listedAssetType === "laptop";
  const showsComment = isPhoneList || isLaptopList;
  const showsModel = !isPhoneList;
  const columnCount = isAllList ? 6 : 8;
  function changePage(nextPage) {
    setPage(nextPage);
    onPageChange?.(nextPage);
  }

  function openDevice(deviceId) {
    // A teljes sor ugyanazt az adatlapot nyitja meg, a lapozási pozíció mentésével együtt.
    onOpenDevice?.(currentPage);
    router.push(`/devices/${deviceId}`);
  }

  async function deleteFromContextMenu() {
    const device = contextMenu?.device;
    setContextMenu(null);
    if (!device) return;
    if (!window.confirm(`Biztosan törlöd a listából ezt az eszközt: ${device.name}?`)) return;
    await onDelete?.(device);
  }

  function openDeviceFromContextMenu(action) {
    const device = contextMenu?.device;
    setContextMenu(null);
    if (!device) return;
    onOpenDevice?.(currentPage);
    router.push(`/devices/${device.id}?action=${action}`);
  }

  function prefetchContextActions(device) {
    const devicePath = `/devices/${device.id}`;
    // A jobb klikk és a menüpont kiválasztása közötti rövid időben betöltjük a céloldalt
    // és az adatlap adatait, így a Szerkesztés nem a kattintás után kezd várakozni.
    router.prefetch(`${devicePath}?action=edit`);
    if (device.assetType === "phone") router.prefetch(`${devicePath}?action=replace`);
    void prefetchDeviceDetails(device.id).catch(() => {});
  }

  return (
    <>
      <div className="table-wrapper">
        <table className={isLaptopList ? "device-table laptop-device-table" : "device-table"}>
          <thead>
            <tr>
              {isAllList ? <>
                <th>Eszköztípus</th>
                <th><DeviceSortMenu value={sortOrder} onChange={onSortChange} column="name" /></th>
                <th>Azonosító</th>
                <th><DeviceStatusFilterMenu value={selectedStatus} statuses={statuses} onChange={onStatusChange} /></th>
                <th>Kiosztott személy / helyszín</th>
                <th className="device-updated-at-heading"><DeviceSortMenu value={sortOrder} onChange={onSortChange} column="updated" /></th>
              </> : <>
                {<th><DeviceStatusFilterMenu value={selectedStatus} statuses={statuses} onChange={onStatusChange} /></th>}
                <th><DeviceSortMenu value={sortOrder} onChange={onSortChange} column="name" /></th>
                {showsModel && <th>{(isLaptopList) && modelFilters.length > 0
                  ? <DeviceModelFilterMenu value={selectedModelFilter} generations={modelFilters} onChange={onModelFilterChange} label={modelFilterLabel} />
                  : "Modell"}</th>}
                {isLaptopList && <th>Kiosztott személy</th>}
                <th>{"Sorozatszám"}</th>
                {isPhoneList && <th>IPEI</th>}
                {isPhoneList && <><th>Belső szám</th><th>Külső szám</th></>}
                {!isPhoneList && <th>Terület / Helyszín / Pozíció</th>}
                {showsComment && <th className="device-comment-heading">Megjegyzés</th>}
                <th className="device-updated-at-heading"><DeviceSortMenu value={sortOrder} onChange={onSortChange} column="updated" /></th>
              </>}
            </tr>
          </thead>
          <tbody>
            {visibleDevices.length === 0 ? (
              <tr><td colSpan={columnCount}>Nincs a kiválasztott feltételeknek megfelelő eszköz.</td></tr>
            ) : visibleDevices.map((device) => (
              // A Reactnek a key segít az egyes táblázatsorok azonosításában frissítéskor.
              <tr
                key={device.id}
                className="device-table-row"
                tabIndex={0}
                role="link"
                onClick={() => openDevice(device.id)}
                onContextMenu={(event) => {
                  if (!canDelete) return;
                  event.preventDefault();
                  prefetchContextActions(device);
                  setContextMenu({ device, x: event.clientX, y: event.clientY });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openDevice(device.id);
                  }
                }}
              >
                {isAllList ? <>
                  <td>{deviceTypeLabel(device)}</td>
                  <td><span className="device-name-link">{device.name}</span></td>
                  <td><TableValue value={device.serialNumber || device.ipei} /></td>
                  <td><DeviceStatusBadges device={device} /></td>
                  <td><TableValue value={device.assignedTo || device.location} /></td>
                  <td className="device-updated-at"><UpdatedAtValue value={device.updatedAt} /></td>
                </> : <>
                {<td>
                  <DeviceStatusBadges device={device} />
                </td>}
                {/* A név kiemelt, de a teljes sorra kattintva megnyílik az adatlap. */}
                <td><span className="device-name-link">{device.name}</span></td>
                {showsModel && <td className="device-model-cell"><TableValue value={device.model} /></td>}
                {isLaptopList && <td><TableValue value={device.assignedTo} /></td>}
                <td><TableValue value={device.serialNumber} /></td>
                {isPhoneList && <td><TableValue value={device.ipei} /></td>}
                {isPhoneList && <><td><TableValue value={device.internalNumber} /></td><td><TableValue value={device.externalNumber} /></td></>}
                {!isPhoneList && <td><TableValue value={device.location} /></td>}
                {showsComment && <td className="device-comment-cell"><CommentPreview comment={device.comment} /></td>}
                <td className="device-updated-at"><UpdatedAtValue value={device.updatedAt} /></td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
        {pageCount > 1 && (
          <nav className="pagination" aria-label="Eszközlista lapozása">
            <button type="button" className="secondary-button" onClick={() => changePage(Math.max(1, currentPage - 1))} disabled={currentPage === 1}>Előző</button>
            <span>{currentPage}. oldal / {pageCount}</span>
            <button type="button" className="secondary-button" onClick={() => changePage(Math.min(pageCount, currentPage + 1))} disabled={currentPage === pageCount}>Következő</button>
          </nav>
        )}
      </div>
      {contextMenu && typeof document !== "undefined" && createPortal(
        <div
          className="device-row-context-menu"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button type="button" role="menuitem" onClick={() => openDeviceFromContextMenu("edit")}>Szerkesztés</button>
          {contextMenu.device.assetType === "phone" && <button type="button" role="menuitem" onClick={() => openDeviceFromContextMenu("replace")}>Telefon cseréje</button>}
          <div className="context-menu-separator" role="separator" />
          <button className="context-menu-delete" type="button" role="menuitem" onClick={deleteFromContextMenu}>Eszköz törlése</button>
        </div>,
        document.body,
      )}
    </>
  );
}

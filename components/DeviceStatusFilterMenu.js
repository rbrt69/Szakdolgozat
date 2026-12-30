"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function DeviceStatusFilterMenu({ value, statuses, onChange }) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const menuReference = useRef(null);
  const optionsReference = useRef(null);
  const selected = statuses.find((status) => status.name === value);
  // A bemutatóvideó alatt néhány, még nem végleges státusz nem szerepel a
  // választóban. Maga a státusz és az ahhoz tartozó készülékadat változatlanul megmarad.
  const visibleStatuses = statuses;

  useEffect(() => {
    function closeMenu(event) {
      if (event.key === "Escape") setOpen(false);
      if (event.type === "mousedown"
        && !menuReference.current?.contains(event.target)
        && !optionsReference.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    function updateMenuPosition() {
      const trigger = menuReference.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const menuHeight = (visibleStatuses.length + 1) * 42 + 2;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpwards = spaceBelow < menuHeight && rect.top > spaceBelow;
      setMenuPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 233)),
        ...(openUpwards
          ? { bottom: Math.max(8, window.innerHeight - rect.top + 5) }
          : { top: rect.bottom + 5 }),
      });
    }

    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, visibleStatuses.length]);

  function selectStatus(statusName) {
    onChange(statusName);
    setOpen(false);
  }

  function toggleMenu() {
    if (open) setMenuPosition(null);
    setOpen(!open);
  }

  return (
    <span className="device-sort-menu" ref={menuReference}>
      <button
        type="button"
        className="device-column-menu-trigger"
        aria-label={`Státuszszűrés: ${selected?.name || "Összes"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Státuszszűrés: ${selected?.name || "Összes"}`}
        onClick={toggleMenu}
      >
        <span>Státusz</span>
        <span className={`device-sort-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open && menuPosition && typeof document !== "undefined" && createPortal(
        <span
          ref={optionsReference}
          className="device-sort-options device-sort-options-portal"
          role="menu"
          aria-label="Státusz szerinti szűrés"
          style={menuPosition}
        >
          <button type="button" role="menuitemradio" aria-checked={!value} className={!value ? "selected" : ""} onClick={() => selectStatus("")}>Összes</button>
          {visibleStatuses.map((status) => (
            <button
              type="button"
              key={status.id}
              role="menuitemradio"
              aria-checked={status.name === value}
              className={status.name === value ? "selected" : ""}
              onClick={() => selectStatus(status.name)}
            >
              {status.name}
            </button>
          ))}
        </span>,
        document.body,
      )}
    </span>
  );
}

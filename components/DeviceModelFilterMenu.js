"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function DeviceModelFilterMenu({ value, generations, onChange, label = "Modell" }) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const menuReference = useRef(null);
  const optionsReference = useRef(null);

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
      const menuHeight = (generations.length + 1) * 42 + 2;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpwards = spaceBelow < menuHeight && rect.top > spaceBelow;
      setMenuPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 177)),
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
  }, [open, generations.length]);

  function selectGeneration(generation) {
    onChange(generation);
    setOpen(false);
  }

  return (
    <span className="device-sort-menu" ref={menuReference}>
      <button
        type="button"
        className="device-column-menu-trigger"
        aria-label={`${label} szerinti szűrés: ${value || "Összes"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${label} szerinti szűrés: ${value || "Összes"}`}
        onClick={() => {
          if (open) setMenuPosition(null);
          setOpen(!open);
        }}
      >
        <span>{label}</span>
        <span className={`device-sort-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open && menuPosition && typeof document !== "undefined" && createPortal(
        <span
          ref={optionsReference}
          className="device-sort-options device-sort-options-portal model-filter-options"
          role="menu"
          aria-label={`${label} szerinti szűrés`}
          style={menuPosition}
        >
          <button type="button" role="menuitemradio" aria-checked={!value} className={!value ? "selected" : ""} onClick={() => selectGeneration("")}>Összes</button>
          {generations.map((generation) => (
            <button
              type="button"
              key={generation}
              role="menuitemradio"
              aria-checked={generation === value}
              className={generation === value ? "selected" : ""}
              onClick={() => selectGeneration(generation)}
            >
              {generation}
            </button>
          ))}
        </span>,
        document.body,
      )}
    </span>
  );
}

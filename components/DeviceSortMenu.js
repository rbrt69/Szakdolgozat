"use client";

import { useEffect, useRef, useState } from "react";

const nameSortOptions = [
  { value: "name-asc", label: "Eszköz neve: A–Z" },
  { value: "name-desc", label: "Eszköz neve: Z–A" },
];

const updatedAtSortOptions = [
  { value: "updated-desc", label: "Legújabb elöl" },
  { value: "updated-asc", label: "Legrégebbi elöl" },
];

export default function DeviceSortMenu({ value, onChange, column = "name" }) {
  const [open, setOpen] = useState(false);
  const menuReference = useRef(null);
  const isUpdatedAtColumn = column === "updated";
  const heading = isUpdatedAtColumn ? "Módosítás dátuma" : "Eszköz neve";
  const sortOptions = isUpdatedAtColumn ? updatedAtSortOptions : nameSortOptions;
  const selected = sortOptions.find((option) => option.value === value);

  useEffect(() => {
    function closeMenu(event) {
      if (event.key === "Escape") setOpen(false);
      if (event.type === "mousedown" && !menuReference.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, []);

  return (
    <span className="device-sort-menu" ref={menuReference}>
      <button
        type="button"
        className="device-column-menu-trigger"
        aria-label={selected ? `Rendezés: ${selected.label}` : `${heading} szerinti rendezés`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={selected ? `Rendezés: ${selected.label}` : `${heading} szerinti rendezés`}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <span>{heading}</span>
        <span className={`device-sort-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <span className="device-sort-options" role="menu" aria-label={`${heading} szerinti rendezés`}>
          {sortOptions.map((option) => (
            <button
              type="button"
              key={option.value}
              role="menuitemradio"
              aria-checked={option.value === value}
              className={option.value === value ? "selected" : ""}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              {option.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

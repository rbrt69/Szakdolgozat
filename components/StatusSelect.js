"use client";

import { useEffect, useRef, useState } from "react";

/*
 * Saját státuszválasztó, mert a böngésző beépített <select> listáját nem lehet
 * megbízhatóan animálni. A komponens a normál selecthez hasonló értéket ad vissza,
 * ezért a meglévő űrlap-validáció és mentés változtatás nélkül használhatja.
 */
export default function StatusSelect({ name = "statusId", value, statuses, onChange, placeholder = "Válassz státuszt", label = "Státusz" }) {
  const [open, setOpen] = useState(false);
  const rootReference = useRef(null);
  const selected = statuses.find((status) => String(status.id) === String(value));

  useEffect(() => {
    /* Ha a felhasználó a választón kívül kattint, a lista bezárul. Az Escape
       billentyű ugyanezt teszi, így egérrel és billentyűzettel is kényelmesen használható. */
    function closeOnOutsideAction(event) {
      if (event.key === "Escape") setOpen(false);
      if (event.type === "mousedown" && !rootReference.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutsideAction);
    document.addEventListener("keydown", closeOnOutsideAction);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideAction);
      document.removeEventListener("keydown", closeOnOutsideAction);
    };
  }, []);

  function chooseStatus(nextValue) {
    /* A szülő komponens ugyanazt a name/value alakú eseményt kapja, mint a korábbi
       HTML selecttől kapott volna. Emiatt a form state egyetlen helyen marad kezelve. */
    onChange({ target: { name, value: String(nextValue) } });
    setOpen(false);
  }

  return (
    <div className="smooth-select" ref={rootReference}>
      <button
        className="smooth-select-trigger"
        type="button"
        aria-label={selected ? `${label}: ${selected.name}` : label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <span>{selected?.name || placeholder}</span>
        <span className={`smooth-select-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="smooth-select-menu" role="listbox" aria-label={label}>
          <button className={`smooth-select-option ${!value ? "selected" : ""}`} type="button" role="option" aria-selected={!value} onClick={() => chooseStatus("")}>{placeholder}</button>
          {statuses.map((status) => (
            <button
              className={`smooth-select-option ${String(status.id) === String(value) ? "selected" : ""}`}
              key={status.id}
              type="button"
              role="option"
              aria-selected={String(status.id) === String(value)}
              onClick={() => chooseStatus(status.id)}
            >
              {status.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

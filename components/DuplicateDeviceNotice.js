/*
 * Ez a megjelenítő komponens a szerver által megtalált ütköző készülékeket mutatja.
 * A felhasználó így rögtön látja, hogy egy aktív vagy akár egy törölt régi telefon
 * azonosítóját próbálta újra felhasználni.
 */
export default function DuplicateDeviceNotice({ devices = [] }) {
  if (devices.length === 0) return null;

  return (
    <section className="duplicate-device-notice" aria-live="assertive">
      <strong>Az alábbi már rögzített készülékkel egyezik adat:</strong>
      <ul>
        {devices.map((device) => (
          <li key={device.id}>
            <b>{device.name}</b> — {device.archivedAt ? "törölt" : device.statusName}
            <span>SN: {device.serialNumber}{device.sameSerialNumber ? " (egyezik)" : ""}</span>
            <span>IPEI: {device.ipei}{device.sameIpei ? " (egyezik)" : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

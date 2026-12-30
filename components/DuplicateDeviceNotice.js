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

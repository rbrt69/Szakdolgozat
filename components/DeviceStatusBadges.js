function StatusBadge({ name, color }) {
  const style = name === "Használatban"
    ? { backgroundColor: "#b5e3a6", color: "#10200c" }
    : { backgroundColor: color };

  return <span className="status-badge" style={style}>{name}</span>;
}

export default function DeviceStatusBadges({ device }) {
  return (
    <span className="device-status-badges">
      <StatusBadge name={device.statusName} color={device.statusColor} />
      {device.secondaryStatusName && <>, <StatusBadge name={device.secondaryStatusName} color={device.secondaryStatusColor} /></>}
    </span>
  );
}

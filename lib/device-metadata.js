const metadataPattern = /^\[\[asset:(phone|laptop)\|brand:([^|\]]*)\|model:([^|\]]*)\|location:([^|\]]*)\]\]\s*/;

export function normalizeDeviceName(name, assetType = "phone") {
  const value = String(name || "").trim();
  if (assetType === "phone") {
    // A korábban egybeírt személynevek (például KissAnna) olvashatóan jelennek meg.
    return value.replace(/([a-záéíóöőúüű])([A-ZÁÉÍÓÖŐÚÜŰ])/g, "$1 $2");
  }
  // A számítógépes eszköznevek egységes, ékezet nélküli formában szerepelnek.
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function storeAssetMetadata({ comment }) { return String(comment || "").trim(); }

export function readAssetMetadata(device) {
  const sourceComment = String(device.comment || "");
  const match = sourceComment.match(metadataPattern);
  if (!match) {
    const assetType = device.assetType || "phone";
    return {
      ...device,
      name: normalizeDeviceName(device.name, assetType),
      assetType,
      brand: device.brand || "",
      model: device.model || "",
      location: device.location || "",
    };
  }
  const decode = (value) => {
    try { return decodeURIComponent(value || ""); } catch { return value || ""; }
  };
  const assetType = match[1];
  return {
    ...device,
    name: normalizeDeviceName(device.name, assetType),
    assetType,
    brand: decode(match[2]),
    model: decode(match[3]),
    location: decode(match[4]),
    comment: sourceComment.slice(match[0].length).trim(),
  };
}

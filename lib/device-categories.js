const category = (type, label, assetType) => ({ type, label, assetType });
export const deviceNavigation = [
  category("phone", "Telefonok", "phone"),
  category("laptop", "Laptopok", "laptop"),
];
const byType = new Map(deviceNavigation.map((entry) => [entry.type, entry]));
const aggregateLists = new Map([["all", "Eszközök"]]);

export function deviceListLabel(type) {
  return byType.get(type)?.label || aggregateLists.get(type);
}

export function getDeviceCategory(type) {
  return byType.get(type);
}

export function deviceListAssetType(type) {
  return byType.get(type)?.assetType || type;
}

function deviceCategoryType(device) { return device.assetType; }
const simpleTypeLabels = new Map([["phone", "Telefon"], ["laptop", "Laptop"]]);

export function deviceCategoryLabel(type) {
  return byType.get(type)?.marker || simpleTypeLabels.get(type) || "Eszköz";
}

export function deviceTypeLabel(device) {
  return deviceCategoryLabel(deviceCategoryType(device));
}

export function matchesDeviceList(device, type) {
  if (type === "all") return true;
  if (device.assetType !== deviceListAssetType(type)) return false;
  if (aggregateLists.has(type)) return true;
  return deviceCategoryType(device) === type;
}

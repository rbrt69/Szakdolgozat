const pendingDeviceDetails = new Map();

function detailKey(deviceId) {
  return String(deviceId);
}

export function prefetchDeviceDetails(deviceId) {
  const key = detailKey(deviceId);
  const existingRequest = pendingDeviceDetails.get(key);
  if (existingRequest) return existingRequest;

  const request = fetch(`/api/devices/${encodeURIComponent(key)}`)
    .then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Az eszköz adatlapja nem tölthető be.");
      return result;
    })
    .catch((error) => {
      pendingDeviceDetails.delete(key);
      throw error;
    });

  pendingDeviceDetails.set(key, request);
  return request;
}

export async function takePrefetchedDeviceDetails(deviceId) {
  const key = detailKey(deviceId);
  const request = pendingDeviceDetails.get(key);
  if (!request) return null;

  pendingDeviceDetails.delete(key);
  return request;
}

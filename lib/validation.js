export function validateDeviceInput(input) {
  // A kliens és a szerver ugyanazt a szabályrendszert használja az eszközadatok ellenőrzésére.
  const errors = {};
  const name = String(input.name || "").trim();
  const serialNumber = String(input.serialNumber || "").trim();
  const ipei = String(input.ipei || "").trim();
  const assetType = String(input.assetType || "phone").trim();
  const statusId = Number(input.statusId);

  if (!name) {
    errors.name = "Az eszköz neve kötelező.";
  }

  // Régebbi készülékeknél az SN hiányozhat; ilyenkor később pótolható a szerkesztőben.
  if (serialNumber.length > 100) {
    errors.serialNumber = "A gyári szám legfeljebb 100 karakter lehet.";
  }

  // Az IPEI kizárólag telefonazonosító. Laptop esetén üresen maradhat.
  if (assetType === "phone" && ipei && !/^\d{12}(\d|\*)?$/.test(ipei)) {
    errors.ipei = "Az IPEI azonosító 12 számjegy, vagy 13 karakter: az utolsó karakter szám vagy * lehet.";
  }

  if (!["phone", "laptop"].includes(assetType)) {
    errors.assetType = "Érvényes eszköztípust kell választani.";
  }

  if (!Number.isInteger(statusId) || statusId < 1) {
    errors.statusId = "Érvényes státuszt kell választani.";
  }

  const secondaryStatus = input.secondaryStatusId;
  if (secondaryStatus != null && secondaryStatus !== "") {
    const secondaryStatusId = Number(secondaryStatus);
    if (!["number", "string"].includes(typeof secondaryStatus) || !Number.isInteger(secondaryStatusId) || secondaryStatusId < 1) {
      errors.secondaryStatusId = "Érvényes második státuszt kell választani.";
    } else if (secondaryStatusId === statusId) {
      errors.secondaryStatusId = "A két státusz legyen különböző.";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

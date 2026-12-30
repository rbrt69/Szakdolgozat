import pool, { isSqlServer } from "./db";

// Az alkalmazás régebbi telefonos adatbázisát bővítjük általános eszközmezőkkel.
// A telefonok asset_type értéke "phone", ezért a meglévő rekordok változatlanul működnek.
let assetColumnsReady;

export function ensureAssetColumns() {
  if (!assetColumnsReady) {
    if (isSqlServer) {
      assetColumnsReady = pool.execute(`
        IF COL_LENGTH(N'dbo.devices', N'asset_type') IS NULL
        BEGIN
          ALTER TABLE dbo.devices ADD asset_type NVARCHAR(20) NOT NULL CONSTRAINT df_devices_asset_type DEFAULT N'phone';
          UPDATE dbo.devices SET asset_type = N'phone' WHERE asset_type IS NULL;
        END;
        IF COL_LENGTH(N'dbo.devices', N'brand') IS NULL ALTER TABLE dbo.devices ADD brand NVARCHAR(100) NULL;
        IF COL_LENGTH(N'dbo.devices', N'model') IS NULL ALTER TABLE dbo.devices ADD model NVARCHAR(255) NULL;
        IF COL_LENGTH(N'dbo.devices', N'location') IS NULL ALTER TABLE dbo.devices ADD location NVARCHAR(150) NULL;
      `);
    } else {
      // MySQL fejlesztői adatbázisban egyetlen módosítás pótolja a hiányzó mezőket.
      assetColumnsReady = pool.execute("SHOW COLUMNS FROM devices LIKE 'asset_type'").then(async ([columns]) => {
        if (columns.length === 0) {
          await pool.execute(`ALTER TABLE devices
            ADD COLUMN asset_type VARCHAR(20) NOT NULL DEFAULT 'phone',
            ADD COLUMN brand VARCHAR(100) NULL,
            ADD COLUMN model VARCHAR(255) NULL,
            ADD COLUMN location VARCHAR(150) NULL`);
        }
      });
    }
  }
  return assetColumnsReady;
}

export const assetTypeLabels = {
  phone: "Telefon",
  laptop: "Laptop",
};

export function normalizeAssetType(value) {
  return Object.hasOwn(assetTypeLabels, value) ? value : "phone";
}

IF OBJECT_ID(N'dbo.status', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.status (
    id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    name NVARCHAR(50) NOT NULL UNIQUE,
    color NVARCHAR(20) NOT NULL
  );
END;

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.users (
    id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    username NVARCHAR(50) NOT NULL UNIQUE,
    password_hash NVARCHAR(255) NOT NULL,
    email NVARCHAR(150) NULL UNIQUE,
    full_name NVARCHAR(100) NULL,
    avatar_url NVARCHAR(500) NULL,
    role NVARCHAR(10) NOT NULL CONSTRAINT ck_users_role CHECK (role IN ('admin', 'user')) CONSTRAINT df_users_role DEFAULT 'user',
    is_active BIT NOT NULL CONSTRAINT df_users_is_active DEFAULT 1,
    created_at DATETIME2 NOT NULL CONSTRAINT df_users_created_at DEFAULT SYSUTCDATETIME()
  );
END;

IF COL_LENGTH(N'dbo.users', N'is_active') IS NULL
  ALTER TABLE dbo.users ADD is_active BIT NOT NULL CONSTRAINT df_users_is_active DEFAULT 1;

IF OBJECT_ID(N'dbo.devices', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.devices (
    id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    name NVARCHAR(100) NOT NULL,
    serial_number NVARCHAR(100) NULL,
    /* Az IPEI a régi nyilvántartásban 12 vagy 13 karakteres lehet. NVARCHAR kell,
       mert az NCHAR(13) a 12 karakteres azonosító végét szóközzel töltené fel. */
    ipei NVARCHAR(13) NULL,
    asset_type NVARCHAR(20) NOT NULL CONSTRAINT df_devices_asset_type DEFAULT N'phone',
    brand NVARCHAR(100) NULL,
    model NVARCHAR(255) NULL,
    location NVARCHAR(150) NULL,
    status_id INT NOT NULL,
    internal_number NVARCHAR(10) NULL,
    external_number NVARCHAR(20) NULL,
    assigned_to NVARCHAR(100) NULL,
    comment NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT df_devices_created_at DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL CONSTRAINT df_devices_updated_at DEFAULT SYSUTCDATETIME(),
    archived_at DATETIME2 NULL,
    CONSTRAINT fk_devices_status FOREIGN KEY (status_id) REFERENCES dbo.status(id)
  );
END;

/* Régebbi telepítésnél a tábla már létezhet. Ezek a feltételes módosítások
   kizárólag a hiányzó, jelenlegi alkalmazás által használt mezőket pótolják. */
IF COL_LENGTH(N'dbo.devices', N'assigned_to') IS NULL
  ALTER TABLE dbo.devices ADD assigned_to NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.devices', N'archived_at') IS NULL
  ALTER TABLE dbo.devices ADD archived_at DATETIME2 NULL;
/* A régebbi, csak telefonos telepítéseknél ezeket a mezőket a séma ismételt
   futtatása biztonságosan hozzáadja. */
IF COL_LENGTH(N'dbo.devices', N'asset_type') IS NULL
  ALTER TABLE dbo.devices ADD asset_type NVARCHAR(20) NOT NULL CONSTRAINT df_devices_asset_type DEFAULT N'phone';
IF COL_LENGTH(N'dbo.devices', N'brand') IS NULL ALTER TABLE dbo.devices ADD brand NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.devices', N'model') IS NULL ALTER TABLE dbo.devices ADD model NVARCHAR(255) NULL;
IF COL_LENGTH(N'dbo.devices', N'location') IS NULL ALTER TABLE dbo.devices ADD location NVARCHAR(150) NULL;

/* A 12 karakteres IPEI-k csak változó hosszúságú oszlopban maradnak szóközmentesek.
   A régebbi táblán az IPEI egyedi kulcsa függ az oszloptól, ezért azt előbb
   szabályosan eltávolítjuk, majd az átalakítás után ugyanúgy visszatesszük. */
IF COL_LENGTH(N'dbo.devices', N'ipei') IS NOT NULL
BEGIN
  DECLARE @ipeiConstraint SYSNAME;
  SELECT TOP (1) @ipeiConstraint = constraints.name
  FROM sys.key_constraints AS constraints
  INNER JOIN sys.index_columns AS indexColumns
    ON indexColumns.object_id = constraints.parent_object_id
    AND indexColumns.index_id = constraints.unique_index_id
  INNER JOIN sys.columns AS columns
    ON columns.object_id = indexColumns.object_id
    AND columns.column_id = indexColumns.column_id
  WHERE constraints.parent_object_id = OBJECT_ID(N'dbo.devices')
    AND constraints.type = N'UQ'
    AND columns.name = N'ipei';

  IF @ipeiConstraint IS NOT NULL
  BEGIN
    DECLARE @dropIpeiConstraintSql NVARCHAR(400);
    SET @dropIpeiConstraintSql = N'ALTER TABLE dbo.devices DROP CONSTRAINT ' + QUOTENAME(@ipeiConstraint) + N';';
    EXEC sys.sp_executesql @dropIpeiConstraintSql;
  END;

  ALTER TABLE dbo.devices ALTER COLUMN ipei NVARCHAR(13) NULL;
  UPDATE dbo.devices SET ipei = NULLIF(RTRIM(ipei), N'');

  IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.devices') AND name = N'UX_devices_ipei_present'
  )
    CREATE UNIQUE INDEX UX_devices_ipei_present ON dbo.devices(ipei) WHERE ipei IS NOT NULL;
END;

IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE object_id = OBJECT_ID(N'dbo.devices') AND name = N'UX_devices_serial_number_present'
)
  CREATE UNIQUE INDEX UX_devices_serial_number_present ON dbo.devices(serial_number) WHERE serial_number IS NOT NULL;

/* SQL Serverben nincs MySQL-féle ON UPDATE CURRENT_TIMESTAMP, ezért egy trigger
   frissíti a módosítás dátumát minden eszközadat-szerkesztés után. */
IF OBJECT_ID(N'dbo.trg_devices_updated_at', N'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.trg_devices_updated_at ON dbo.devices AFTER UPDATE AS BEGIN SET NOCOUNT ON; END;');
GO
ALTER TRIGGER dbo.trg_devices_updated_at
ON dbo.devices
AFTER UPDATE
AS
BEGIN
  SET NOCOUNT ON;
  UPDATE dbo.devices
  SET updated_at = SYSUTCDATETIME()
  FROM dbo.devices
  INNER JOIN inserted ON inserted.id = dbo.devices.id;
END;
GO

IF OBJECT_ID(N'dbo.device_history', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.device_history (
    id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    device_id INT NOT NULL,
    actor_user_id INT NULL,
    action NVARCHAR(120) NOT NULL,
    details NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT df_device_history_created_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT fk_device_history_device FOREIGN KEY (device_id) REFERENCES dbo.devices(id) ON DELETE CASCADE,
    CONSTRAINT fk_device_history_actor_user FOREIGN KEY (actor_user_id) REFERENCES dbo.users(id) ON DELETE SET NULL
  );
END;

/* A korábbi naplóbejegyzésekhez nincs visszamenőleg hitelesen meghatározható
   módosító, ezért az új oszlop náluk NULL marad. Az új eseményeknél az alkalmazás
   a bejelentkezett felhasználó azonosítóját rögzíti. */
IF COL_LENGTH(N'dbo.device_history', N'actor_user_id') IS NULL
  ALTER TABLE dbo.device_history ADD actor_user_id INT NULL;
IF NOT EXISTS (
  SELECT 1 FROM sys.foreign_keys
  WHERE name = N'fk_device_history_actor_user' AND parent_object_id = OBJECT_ID(N'dbo.device_history')
)
  ALTER TABLE dbo.device_history ADD CONSTRAINT fk_device_history_actor_user
    FOREIGN KEY (actor_user_id) REFERENCES dbo.users(id) ON DELETE SET NULL;

IF OBJECT_ID(N'dbo.user_sessions', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.user_sessions (
    id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    user_id INT NOT NULL,
    token_hash NCHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME2 NOT NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT df_user_sessions_created_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES dbo.users(id) ON DELETE CASCADE
  );
END;

/* A MERGE csak hiányzó státuszt szúr be, meglévőt nem módosít. */
MERGE dbo.status AS target
USING (VALUES
  (N'Használatban', N'#2563eb'),
  (N'Raktáron', N'#16803c'),
  (N'Selejt', N'#d97706'),
  (N'Telepítés alatt', N'#2563eb')
) AS source(name, color)
ON target.name = source.name
WHEN NOT MATCHED THEN INSERT (name, color) VALUES (source.name, source.color);

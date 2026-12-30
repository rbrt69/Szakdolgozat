-- Az adatbázis csak akkor jön létre, ha még nem létezik.
CREATE DATABASE IF NOT EXISTS inventory_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_hungarian_ci;

USE inventory_management;

-- A státuszok külön táblában vannak, így egy eszköz csak érvényes státuszt kaphat.
CREATE TABLE IF NOT EXISTS status (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  color VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email VARCHAR(150) NULL UNIQUE,
  full_name VARCHAR(100) NULL,
  avatar_url VARCHAR(500) NULL,
  role ENUM('admin', 'user') NOT NULL DEFAULT 'user',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- A készüléktábla tartalmazza a rendszer fő üzleti adatait.
CREATE TABLE IF NOT EXISTS devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  serial_number VARCHAR(100) NULL UNIQUE,
  ipei CHAR(13) NULL UNIQUE,
  asset_type VARCHAR(20) NOT NULL DEFAULT 'phone',

  brand VARCHAR(100) NULL,
  model VARCHAR(255) NULL,
  location VARCHAR(150) NULL,

  status_id INT UNSIGNED NOT NULL,
  internal_number VARCHAR(10) NULL,
  external_number VARCHAR(20) NULL,
  assigned_to VARCHAR(100) NULL,
  comment TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  archived_at TIMESTAMP NULL,
  CONSTRAINT fk_devices_status FOREIGN KEY (status_id) REFERENCES status(id)
);

-- Az előzménytábla rögzíti, hogy egy készülékkel milyen esemény történt.
CREATE TABLE IF NOT EXISTS device_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  device_id INT UNSIGNED NOT NULL,
  actor_user_id INT UNSIGNED NULL,
  action VARCHAR(120) NOT NULL,
  details TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_device_history_device
    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_device_history_actor_user
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Kezdő státuszok; az IGNORE elkerüli a hibaüzenetet, ha ezek már léteznek.
INSERT IGNORE INTO status (id, name, color) VALUES
  (1, 'Használatban', '#2563eb'),
  (2, 'Raktáron', '#16803c'),
  (3, 'Selejt', '#d97706');

-- A raktárból már kivett, de még telepítés alatt lévő eszközök külön státuszt kapnak.
INSERT IGNORE INTO status (name, color) VALUES
  ('Telepítés alatt', '#2563eb');

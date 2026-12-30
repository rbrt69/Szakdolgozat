import mysql from "mysql2/promise";
import sql from "mssql";

/*
 * A DB_DIALECT választja ki az adatbázis-motort. Fejlesztéskor a korábbi MySQL
 * maradhat használatban, az éles céges környezetben pedig DB_DIALECT=mssql értékkel
 * ugyanaz az alkalmazás Microsoft SQL Serverhez csatlakozik.
 */
export const isSqlServer = process.env.DB_DIALECT === "mssql";
// Windowsos módban az éppen futó Node.js folyamat Windows/domain fiókját használjuk.
export const usesWindowsAuthentication = isSqlServer && process.env.DB_AUTH === "windows";
let windowsSqlDriverPromise;

async function getSqlDriver() {
  /* Az msnodesqlv8 a betöltésekor a közös mssql-driver állapotát is módosíthatja.
     Emiatt SQL-jelszavas módban egyáltalán nem töltjük be: ilyenkor a beépített,
     tiszta `mssql`/Tedious driver kezeli a TCP-kapcsolatot. */
  if (!usesWindowsAuthentication) return sql;
  if (!windowsSqlDriverPromise) {
    windowsSqlDriverPromise = import("mssql/msnodesqlv8.js").then((module) => module.default);
  }
  return windowsSqlDriverPromise;
}

function getSslConfiguration() {
  if (process.env.DB_SSL !== "true") return undefined;

  const certificateAuthority = process.env.DB_SSL_CA?.replace(/\\n/g, "\n");
  return {
    // Éles környezetben maradjon true: így az alkalmazás csak megbízható tanúsítványú szerverhez kapcsolódik.
    rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
    ...(certificateAuthority ? { ca: certificateAuthority } : {}),
  };
}

// A MySQL-kapcsolat megmarad a helyi, átmeneti fejlesztői adatbázishoz.
const mysqlPool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  ssl: getSslConfiguration(),
});

/*
 * Az alkalmazás eddigi lekérdezései ? paraméterhelyeket használnak. Az SQL Server
 * @p1, @p2 formátumot vár, ezért ez a függvény biztonságosan átalakítja a helyeket,
 * az értékeket pedig külön paraméterként adja át. Így továbbra sincs SQL-injection.
 */
function prepareSqlServerStatement(statement, values) {
  let parameterIndex = 0;
  const text = statement.replace(/\?/g, () => `@p${++parameterIndex}`);
  if (parameterIndex !== values.length) {
    throw new Error("Az SQL-paraméterek száma nem egyezik a lekérdezéssel.");
  }
  return { text, parameters: values };
}

function hasInsertStatement(statement) {
  return /^\s*INSERT\b/i.test(statement);
}

function hasModificationStatement(statement) {
  return /^\s*(UPDATE|DELETE)\b/i.test(statement);
}

class SqlServerConnection {
  constructor(connectionPool, driver, transaction = null) {
    this.connectionPool = connectionPool;
    this.driver = driver;
    this.transaction = transaction;
  }

  async execute(statement, values = []) {
    const { text: parameterizedStatement, parameters } = prepareSqlServerStatement(statement, values);
    const request = this.transaction ? new this.driver.Request(this.transaction) : this.connectionPool.request();
    parameters.forEach((value, index) => request.input(`p${index + 1}`, value));

    /* Az INSERT után SCOPE_IDENTITY() adja vissza az új rekord azonosítóját. Ez az
     * mysql2 insertId mezőjének SQL Serveres megfelelője, ezért a többi kód változatlanul használhatja. */
    const statementWithIdentity = hasInsertStatement(parameterizedStatement)
      ? `${parameterizedStatement}; SELECT CAST(SCOPE_IDENTITY() AS int) AS insertId;`
      : parameterizedStatement;
    const result = await request.query(statementWithIdentity);

    if (hasInsertStatement(parameterizedStatement)) {
      return [{ insertId: result.recordset?.[0]?.insertId ?? null }];
    }
    // Az affectedRows a mysql2-ből ismert visszajelzés; a route-ok ebből tudják, talált-e rekordot a módosítás.
    if (hasModificationStatement(parameterizedStatement)) {
      return [{ affectedRows: result.rowsAffected?.reduce((sum, value) => sum + value, 0) || 0 }];
    }
    return [result.recordset || []];
  }

  async beginTransaction() {
    this.transaction = new this.driver.Transaction(this.connectionPool);
    await this.transaction.begin(this.driver.ISOLATION_LEVEL.READ_COMMITTED);
  }

  async commit() {
    await this.transaction?.commit();
  }

  async rollback() {
    if (this.transaction && this.transaction._aborted !== undefined) await this.transaction.rollback();
  }

  // Az mssql pool kezeli a kapcsolat visszaadását, ezért itt nincs külön teendő.
  release() {}
}

let sqlServerPoolPromise;

async function getSqlServerPool() {
  if (!sqlServerPoolPromise) {
    /* A Windows-integrált hitelesítésnél nincs DB_USER vagy DB_PASSWORD: az ODBC
     * driver az alkalmazást futtató Windows/domain fiókkal jelentkezik be. */
    const instanceName = process.env.DB_INSTANCE?.trim();
    const configuredPort = Number(process.env.DB_PORT);
    /* Éles környezetben a fix TCP-port megbízhatóbb, mert nem függ az SQL Server
     * Browser szolgáltatástól. Példánynév csak akkor kell, ha nincs megadott port. */
    const usesNamedInstance = Boolean(instanceName) && !Number.isFinite(configuredPort);
    sqlServerPoolPromise = (async () => {
      const driver = await getSqlDriver();
      const connectionPool = await new driver.ConnectionPool({
      server: process.env.DB_HOST,
      /* Az msnodesqlv8 régi alapértelmezett driverneve nem minden gépen érhető el.
       * Windowsos belépésnél ezért a telepített Microsoft ODBC 18 drivert nevezzük meg. */
      ...(usesWindowsAuthentication ? {
        driver: process.env.DB_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
      } : {}),
      /* SQL Express névvel és dinamikus porton is futhat. Ha DB_PORT meg van adva,
       * azt használjuk; egyébként a példánynévhez a Browser oldja fel a portot. */
      ...(usesNamedInstance ? {} : { port: configuredPort || 1433 }),
      ...(usesWindowsAuthentication ? {} : {
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
      }),
      database: process.env.DB_NAME,
      options: {
        /* Az msnodesqlv8 driver trustedConnection kapcsolója választja ki a
         * Windows Authenticationt. SQL-jelszavas módnál ez a beállítás hiányzik. */
        ...(usesWindowsAuthentication ? {
          trustedConnection: true,
          // A jelenlegi belső SQL Express tanúsítványa nem publikus hitelesítőé.
          trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== "false",
        } : {
          encrypt: process.env.DB_ENCRYPT !== "false",
          trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === "true",
        }),
        ...(usesNamedInstance ? { instanceName } : {}),
      },
      pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
      }).connect();
      return { connectionPool, driver };
    })().catch((error) => {
      // Ha a VPN vagy a belső hálózat csak később válik elérhetővé, a hibás
      // kapcsolatígéretet elengedjük. Így a következő kérés valóban újra próbál
      // kapcsolódni, nem ugyanazt a korábbi időtúllépést kapja vissza.
      sqlServerPoolPromise = null;
      throw error;
    });
  }
  return sqlServerPoolPromise;
}

const pool = {
  async execute(statement, values = []) {
    if (!isSqlServer) return mysqlPool.execute(statement, values);
    const { connectionPool, driver } = await getSqlServerPool();
    return new SqlServerConnection(connectionPool, driver).execute(statement, values);
  },

  async getConnection() {
    if (!isSqlServer) return mysqlPool.getConnection();
    const { connectionPool, driver } = await getSqlServerPool();
    return new SqlServerConnection(connectionPool, driver);
  },
};

export default pool;

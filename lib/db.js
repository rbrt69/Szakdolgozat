import mysql from "mysql2/promise";
import sql from "mssql";

export const isSqlServer = process.env.DB_DIALECT === "mssql";
export const usesWindowsAuthentication = isSqlServer && process.env.DB_AUTH === "windows";
let windowsSqlDriverPromise;

async function getSqlDriver() {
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
    rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
    ...(certificateAuthority ? { ca: certificateAuthority } : {}),
  };
}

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

    const statementWithIdentity = hasInsertStatement(parameterizedStatement)
      ? `${parameterizedStatement}; SELECT CAST(SCOPE_IDENTITY() AS int) AS insertId;`
      : parameterizedStatement;
    const result = await request.query(statementWithIdentity);

    if (hasInsertStatement(parameterizedStatement)) {
      return [{ insertId: result.recordset?.[0]?.insertId ?? null }];
    }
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

  release() {}
}

let sqlServerPoolPromise;

async function getSqlServerPool() {
  if (!sqlServerPoolPromise) {
    const instanceName = process.env.DB_INSTANCE?.trim();
    const configuredPort = Number(process.env.DB_PORT);
    const usesNamedInstance = Boolean(instanceName) && !Number.isFinite(configuredPort);
    sqlServerPoolPromise = (async () => {
      const driver = await getSqlDriver();
      const connectionPool = await new driver.ConnectionPool({
      server: process.env.DB_HOST,
      ...(usesWindowsAuthentication ? {
        driver: process.env.DB_ODBC_DRIVER || "ODBC Driver 18 for SQL Server",
      } : {}),
      ...(usesNamedInstance ? {} : { port: configuredPort || 1433 }),
      ...(usesWindowsAuthentication ? {} : {
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
      }),
      database: process.env.DB_NAME,
      options: {
        ...(usesWindowsAuthentication ? {
          trustedConnection: true,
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

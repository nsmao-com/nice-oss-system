const fs = require("node:fs");
const path = require("node:path");
const process = require("node:process");
const mariadb = require("mariadb");

const projectRoot = path.resolve(__dirname, "..");
const envFile = path.join(projectRoot, ".env");
const sqlDir = path.join(projectRoot, "sql");

if (fs.existsSync(envFile) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envFile);
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`缺少环境变量 ${name}`);
  return value;
}

function databaseConfig(database) {
  const config = {
    host: requiredEnv("DB_HOST"),
    port: Number(process.env.DB_PORT || 3306),
    user: requiredEnv("DB_USER"),
    password: requiredEnv("DB_PASSWORD"),
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 10000),
    multipleStatements: true,
  };
  if (database) config.database = database;
  return config;
}

function sqlFiles() {
  if (!fs.existsSync(sqlDir)) {
    throw new Error(`找不到 SQL 目录: ${sqlDir}`);
  }

  const files = fs
    .readdirSync(sqlDir)
    .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/i.test(name))
    .sort((a, b) => a.localeCompare(b, "en"));

  if (files.length === 0) throw new Error(`SQL 目录中没有初始化文件: ${sqlDir}`);
  return files;
}

async function connectToTargetDatabase(dbName) {
  try {
    return await mariadb.createConnection(databaseConfig(dbName));
  } catch (error) {
    if (Number(error?.errno) !== 1049) throw error;
  }

  if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error("DB_NAME 只能包含字母、数字和下划线");
  }

  const bootstrap = await mariadb.createConnection(databaseConfig(undefined));
  try {
    await bootstrap.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    console.log(`[db:init] 已创建数据库 ${dbName}`);
  } finally {
    await bootstrap.end();
  }

  return mariadb.createConnection(databaseConfig(dbName));
}

async function initializeDatabase() {
  const dbName = requiredEnv("DB_NAME");
  const files = sqlFiles();
  const connection = await connectToTargetDatabase(dbName);

  try {
    const existingTables = await connection.query("SHOW TABLES");
    console.log(`[db:init] 数据库 ${dbName} 当前表数量: ${existingTables.length}`);

    for (const file of files) {
      const sql = fs.readFileSync(path.join(sqlDir, file), "utf8");
      console.log(`[db:init] 应用 ${file}`);
      await connection.query(sql);
    }

    const finalTables = await connection.query("SHOW TABLES");
    console.log(`[db:init] 完成，当前表数量: ${finalTables.length}`);
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  initializeDatabase().catch((error) => {
    console.error(`[db:init] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}

module.exports = { initializeDatabase };

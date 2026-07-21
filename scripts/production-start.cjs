const fs = require("node:fs");
const path = require("node:path");

const { initializeDatabase } = require("./init-db.cjs");

const root = path.resolve(__dirname, "..");
const serverCandidates = [
  path.join(root, "server.js"),
  path.join(root, ".next", "standalone", "server.js"),
];
const serverPath = serverCandidates.find((candidate) => fs.existsSync(candidate));

if (!serverPath) {
  console.error("[start] 找不到 Next.js standalone server.js，请先完成生产构建和准备");
  process.exit(1);
}

initializeDatabase()
  .then(() => {
    require(serverPath);
  })
  .catch((error) => {
    console.error(`[start] 数据库初始化失败: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });

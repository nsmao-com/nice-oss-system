/**
 * Prepare Next.js standalone output for PM2 / bare-metal Node.
 *
 * Copies:
 *   .next/static  -> .next/standalone/.next/static
 *   public        -> .next/standalone/public
 *   .env          -> .next/standalone/.env   (if present)
 *   generated     -> .next/standalone/generated (if missing)
 *   sql/scripts   -> .next/standalone (database bootstrap)
 *
 * Why this exists:
 *   `next build` standalone output does NOT include `.next/static` or `public`.
 *   If you start `server.js` without copying them, CSS/JS/fonts 404 and browsers
 *   report MIME type "text/plain" (Nginx/BaoTa plain 404 body).
 */
const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDest = path.join(standalone, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDest = path.join(standalone, "public");
const envSrc = path.join(root, ".env");
const envDest = path.join(standalone, ".env");
const generatedSrc = path.join(root, "generated");
const generatedDest = path.join(standalone, "generated");
const sqlSrc = path.join(root, "sql");
const sqlDest = path.join(standalone, "sql");
const runtimeScripts = ["init-db.cjs", "production-start.cjs"];

function fail(message) {
  console.error(`[pm2:prepare] ${message}`);
  process.exit(1);
}

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) n += countFiles(full);
    else n += 1;
  }
  return n;
}

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  fail("缺少 .next/standalone/server.js，请先执行: pnpm build");
}
if (!fs.existsSync(staticSrc)) {
  fail("缺少 .next/static，请先执行: pnpm build");
}

console.log("[pm2:prepare] copy .next/static -> standalone/.next/static");
copyDir(staticSrc, staticDest);

const chunksDir = path.join(staticDest, "chunks");
const mediaDir = path.join(staticDest, "media");
if (!fs.existsSync(chunksDir)) {
  fail("standalone/.next/static/chunks 不存在，静态资源拷贝失败");
}
if (!fs.existsSync(mediaDir)) {
  fail("standalone/.next/static/media 不存在（字体等会 404）");
}

const chunkCount = countFiles(chunksDir);
const mediaCount = countFiles(mediaDir);
console.log(`[pm2:prepare] static ok: chunks=${chunkCount}, media=${mediaCount}`);

if (fs.existsSync(publicSrc)) {
  console.log("[pm2:prepare] copy public -> standalone/public");
  copyDir(publicSrc, publicDest);
} else {
  fs.mkdirSync(publicDest, { recursive: true });
}

if (fs.existsSync(generatedSrc)) {
  console.log("[pm2:prepare] copy generated -> standalone/generated");
  copyDir(generatedSrc, generatedDest);
}

if (fs.existsSync(sqlSrc)) {
  console.log("[pm2:prepare] copy sql -> standalone/sql");
  copyDir(sqlSrc, sqlDest);
}

const standaloneScripts = path.join(standalone, "scripts");
fs.mkdirSync(standaloneScripts, { recursive: true });
for (const script of runtimeScripts) {
  const src = path.join(root, "scripts", script);
  if (!fs.existsSync(src)) fail(`缺少运行脚本 scripts/${script}`);
  fs.copyFileSync(src, path.join(standaloneScripts, script));
}

if (fs.existsSync(envSrc)) {
  console.log("[pm2:prepare] copy .env -> standalone/.env");
  fs.copyFileSync(envSrc, envDest);
} else {
  console.warn("[pm2:prepare] 警告: 项目根目录没有 .env，请确保服务器环境变量已配置");
}

const logsDir = path.join(root, "logs");
fs.mkdirSync(logsDir, { recursive: true });

// Write a tiny marker so ops can confirm prepare ran after this build.
const buildIdSrc = path.join(root, ".next", "BUILD_ID");
const marker = {
  preparedAt: new Date().toISOString(),
  buildId: fs.existsSync(buildIdSrc) ? fs.readFileSync(buildIdSrc, "utf8").trim() : null,
  chunkCount,
  mediaCount,
};
fs.writeFileSync(
  path.join(standalone, ".pm2-prepare.json"),
  `${JSON.stringify(marker, null, 2)}\n`,
  "utf8",
);

console.log("[pm2:prepare] done");
console.log("");
console.log("自检（服务器上执行）:");
console.log("  curl -I http://127.0.0.1:3000/login");
console.log("  ls .next/standalone/.next/static/chunks | head");
console.log("  ls .next/standalone/.next/static/media | head");
console.log("");
console.log("启动:");
console.log("  pm2 start ecosystem.config.cjs --env production");
console.log("  pm2 save && pm2 startup");

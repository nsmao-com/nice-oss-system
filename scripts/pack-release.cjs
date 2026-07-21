/**
 * Local production pack for bare-metal / PM2 upload.
 *
 * - Removes Next.js dev cache (.next/dev)
 * - Builds production standalone
 * - Prepares static assets into standalone
 * - Emits a slim folder (and optional zip) without dev junk
 *
 * Usage:
 *   node scripts/pack-release.cjs
 *   pnpm pack:release
 */
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const nextDir = path.join(root, ".next");
const devDir = path.join(nextDir, "dev");
const standaloneDir = path.join(nextDir, "standalone");
const releaseDir = path.join(root, "release", "nice-oss");
const releaseParent = path.join(root, "release");

function log(msg) {
  console.log(`[pack:release] ${msg}`);
}

function fail(msg) {
  console.error(`[pack:release] ${msg}`);
  process.exit(1);
}

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function copyDir(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function exists(p) {
  return fs.existsSync(p);
}

function run(cmd) {
  log(`$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", cwd: root, env: process.env, shell: true });
}

// 1) Drop dev cache first (this is the multi-GB folder)
if (exists(devDir)) {
  log("removing .next/dev (development cache)...");
  rm(devDir);
} else {
  log(".next/dev not present (ok)");
}

// Optional full clean of previous release output
if (exists(releaseParent)) {
  log("cleaning previous release/ ...");
  rm(releaseParent);
}

// 2) Generate + build + prepare
run("pnpm prisma:generate");
run("pnpm build");
run("node scripts/pm2-prepare.cjs");

if (!exists(path.join(standaloneDir, "server.js"))) {
  fail("standalone/server.js missing after build");
}
if (!exists(path.join(standaloneDir, ".next", "static", "chunks"))) {
  fail("standalone/.next/static/chunks missing — pm2:prepare failed");
}
if (!exists(path.join(standaloneDir, ".next", "static", "media"))) {
  fail("standalone/.next/static/media missing — fonts would 404");
}

// 3) Assemble slim upload folder
log(`assembling ${path.relative(root, releaseDir)} ...`);
rm(releaseDir);
fs.mkdirSync(releaseDir, { recursive: true });

// Core runtime = standalone (already contains static/public/env/generated after prepare)
copyDir(standaloneDir, releaseDir);

// Ship SQL + PM2 config + docs for ops on server
const extras = [
  ["ecosystem.config.cjs", "ecosystem.config.cjs"],
  ["sql", "sql"],
  ["DEPLOY.md", "DEPLOY.md"],
  [".env.example", ".env.example"],
];

for (const [from, to] of extras) {
  const src = path.join(root, from);
  if (!exists(src)) continue;
  const dest = path.join(releaseDir, to);
  log(`+ ${from}`);
  if (fs.statSync(src).isDirectory()) copyDir(src, dest);
  else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

// Server-side ecosystem: cwd is release root itself (not monorepo .next/standalone)
const ecoPath = path.join(releaseDir, "ecosystem.config.cjs");
fs.writeFileSync(
  ecoPath,
  `/**
 * PM2 config for uploaded release package.
 * Upload this whole folder to the server, then:
 *   cd /path/to/nice-oss
 *   # edit .env (DB_*)
 *   pm2 start ecosystem.config.cjs --env production
 *   pm2 save && pm2 startup
 */
module.exports = {
  apps: [
    {
      name: "nice-oss",
      cwd: __dirname,
      script: "scripts/production-start.cjs",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      time: true,
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        HOSTNAME: "0.0.0.0",
        TZ: "Asia/Shanghai",
      },
      env_production: {
        NODE_ENV: "production",
        PORT: 3000,
        HOSTNAME: "0.0.0.0",
        TZ: "Asia/Shanghai",
      },
      error_file: "logs/pm2-error.log",
      out_file: "logs/pm2-out.log",
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
    },
  ],
};
`,
  "utf8",
);
fs.mkdirSync(path.join(releaseDir, "logs"), { recursive: true });

// Ensure .env exists in package (from prepare). Rewrite APP note.
const releaseEnv = path.join(releaseDir, ".env");
if (!exists(releaseEnv) && exists(path.join(root, ".env"))) {
  fs.copyFileSync(path.join(root, ".env"), releaseEnv);
}

// README for upload
fs.writeFileSync(
  path.join(releaseDir, "UPLOAD.txt"),
  `Nice OSS · 上传包使用说明
========================

本目录已是生产可运行包（standalone），不包含 .next/dev 开发缓存。

1) 上传整个 nice-oss 文件夹到服务器，例如：
   /www/wwwroot/nice-oss

2) 编辑 .env
   - APP_URL=https://www.phtoss.top
   - 填写真实 DB_HOST / DB_USER / DB_PASSWORD / DB_NAME / DATABASE_URL

3) 数据库会在应用启动时自动创建/升级。
   也可以在启动前手动执行：node scripts/init-db.cjs

4) 启动（需服务器已装 Node 22+ 与 pm2）：
   pnpm add -g pm2
   pm2 start ecosystem.config.cjs --env production
   pm2 save
   pm2 startup

5) 宝塔反代到 http://127.0.0.1:3000
   不要把网站根目录指到源码去直接出 /_next 静态文件。

自检：
   curl -I http://127.0.0.1:3000/login
   ls .next/static/chunks | head
   ls .next/static/media | head
`,
  "utf8",
);

// Strip accidental heavy junk if copied
for (const junk of ["node_modules/.cache", ".next/dev", "tsconfig.tsbuildinfo"]) {
  const p = path.join(releaseDir, junk);
  if (exists(p)) rm(p);
}

// 4) Try zip (best-effort)
const zipPath = path.join(releaseParent, "nice-oss-release.zip");
let zipped = false;
try {
  if (process.platform === "win32") {
    // PowerShell Compress-Archive
    const ps = `Compress-Archive -Path '${releaseDir.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`;
    execSync(`powershell -NoProfile -Command "${ps}"`, { stdio: "inherit" });
    zipped = exists(zipPath);
  } else {
    execSync(`cd "${releaseParent}" && zip -r "nice-oss-release.zip" "nice-oss"`, {
      stdio: "inherit",
      shell: true,
    });
    zipped = exists(zipPath);
  }
} catch {
  log("zip 创建失败（可手动压缩 release/nice-oss 目录）");
}

// 5) Also drop .next/dev again post-build if Next recreated nothing (it shouldn't)
if (exists(devDir)) {
  log("removing .next/dev again...");
  rm(devDir);
}

// Summary sizes
function du(p) {
  try {
    if (process.platform === "win32") {
      // rough via powershell
      const out = execSync(
        `powershell -NoProfile -Command "(Get-ChildItem -LiteralPath '${p.replace(/'/g, "''")}' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum"`,
        { encoding: "utf8" },
      ).trim();
      const n = Number(out);
      if (!Number.isFinite(n)) return "?";
      if (n > 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)}G`;
      if (n > 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)}M`;
      return `${Math.max(1, Math.round(n / 1024))}K`;
    }
    return execSync(`du -sh "${p}" | cut -f1`, { encoding: "utf8" }).trim();
  } catch {
    return "?";
  }
}

log("---- done ----");
log(`release folder: ${releaseDir} (${du(releaseDir)})`);
if (zipped) log(`zip: ${zipPath} (${du(zipPath)})`);
log(`.next now: ${exists(nextDir) ? du(nextDir) : "missing"} (dev cache removed)`);
log("");
log("上传 release/nice-oss 或 nice-oss-release.zip 到服务器即可。");

/**
 * PM2 process file for Nice OSS (Next.js standalone).
 *
 * 正确流程：
 *   pnpm build
 *   pnpm pm2:prepare
 *   pm2 start ecosystem.config.cjs --env production
 *   启动脚本会先自动创建/升级数据库，再启动 standalone server。
 *
 * 常见 404 / MIME text/plain 原因：
 *   1) 没跑 pm2:prepare（standalone 内没有 .next/static）
 *   2) 宝塔站点根目录指到了项目目录，静态请求没进 Node
 *   3) 反代目标不是 http://127.0.0.1:3000
 */
const path = require("node:path");

const root = __dirname;
module.exports = {
  apps: [
    {
      name: "nice-oss",
      cwd: root,
      script: path.join(root, "scripts", "production-start.cjs"),
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      time: true,
      exp_backoff_restart_delay: 200,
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
      error_file: path.join(root, "logs", "pm2-error.log"),
      out_file: path.join(root, "logs", "pm2-out.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
    },
  ],
};

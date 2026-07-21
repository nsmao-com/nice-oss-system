# Nice OSS 部署指南

面向生产 / 宝塔 / 自建服务器的 Docker 部署说明。

## 1. 架构

```
Browser / 宝塔面板
        │
        ▼
   Nginx / Caddy  (HTTPS 反代)
        │
        ▼
  nice-oss-app :3000   ──►  对象文件卷 /data/oss
        │
        ▼
  nice-oss-mysql :3306 ──►  MySQL 数据卷
```

- Web：Next.js 16 standalone
- DB：MySQL 8.4（库名默认 `nice_oss`）
- 对象存储：本地目录（容器内 `/data/oss`）

## 2. 服务器要求

| 项目 | 建议 |
|------|------|
| CPU / 内存 | 2C4G 起 |
| 磁盘 | 按对象体量预留，独立数据盘更好 |
| 系统 | Linux x86_64（Ubuntu 22.04+ / Debian 12+） |
| 软件 | Docker 24+、Docker Compose v2 |
| 端口 | `80/443` 对外，`3000` 可只给本机 |

## 3. 快速部署（Docker Compose）

### 3.1 上传代码

```bash
# 示例
cd /opt
git clone <your-repo-url> nice-oss
cd nice-oss
```

或直接把项目目录上传到服务器。

### 3.2 准备环境变量

```bash
cp .env.example .env
nano .env   # 或 vim / 宝塔文件管理
```

`.env.example` 已按「线上可填」写好注释。**生产至少改这些：**

| 变量 | 是否必填 | 说明 |
|------|----------|------|
| `APP_URL` | ✅ | 浏览器真实访问地址，如 `https://oss.example.com` |
| `DB_HOST` | ✅ | Docker 填 `mysql`；宝塔本机 MySQL 填 `127.0.0.1` |
| `DB_PORT` | ✅ | 默认 `3306` |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | ✅ | 业务库账号 |
| `MYSQL_ROOT_PASSWORD` | Compose 必填 | 仅初始化 MySQL 容器用 |
| `SESSION_SECRET` | ✅ | ≥32 位随机串 |
| `SHARE_ENCRYPTION_KEY` | ✅ | **必须** 64 位 hex |
| `OSS_MAX_UPLOAD_BYTES` | 可选 | 单文件上限，默认 1GiB |
| `OSS_SESSION_DAYS` | 可选 | 登录会话天数，默认 7 |
| `REDIS_*` | ❌ 不需要 | 当前版本未使用 Redis |

生成密钥：

```bash
# SESSION_SECRET（≥32 字符）
openssl rand -base64 48

# SHARE_ENCRYPTION_KEY（64 hex）
openssl rand -hex 32
```

#### Docker Compose 示例片段

```env
APP_URL=https://oss.example.com
APP_PORT=3000
NODE_ENV=production
TZ=Asia/Shanghai

DB_HOST=mysql
DB_PORT=3306
DB_USER=nice_oss
DB_PASSWORD=请换成强密码
DB_NAME=nice_oss
MYSQL_ROOT_PASSWORD=请换成强密码
DATABASE_URL=mysql://nice_oss:请换成强密码@mysql:3306/nice_oss

SESSION_SECRET=请用 openssl rand -base64 48 生成
SHARE_ENCRYPTION_KEY=请用 openssl rand -hex 32 生成

OSS_STORAGE_ROOT=.data
OSS_MAX_UPLOAD_BYTES=1073741824
OSS_SESSION_DAYS=7
```

#### 宝塔 / 本机 Node + 本机 MySQL 示例片段

```env
APP_URL=https://oss.example.com
NODE_ENV=production

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=nice_oss
DB_PASSWORD=请换成强密码
DB_NAME=nice_oss

SESSION_SECRET=...
SHARE_ENCRYPTION_KEY=...   # 64 hex
OSS_STORAGE_ROOT=/www/wwwroot/nice-oss-data
OSS_MAX_UPLOAD_BYTES=1073741824
OSS_SESSION_DAYS=7
```

> **关于 Redis：** 登录失败限流、外链密码解锁限流都写在 MySQL 表 `auth_attempts`，Session 也在 MySQL。
> `.env.example` 里预留了 `REDIS_*` 注释，**现在填了也不会生效**，除非后续代码接入。
### 3.3 启动

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

MySQL 空数据卷会按顺序执行 `sql/001` 到 `sql/006`。应用容器每次启动前还会运行幂等数据库初始化，因此已有数据卷也会自动补齐后续结构。

首次启动：

1. 浏览器打开 `APP_URL`（或 `http://服务器IP:3000`）
2. 进入 `/setup` 创建首个管理员
3. 登录后在 **系统策略** 配置上传限制 / 维护模式

### 3.4 常用命令

```bash
# 查看状态
docker compose ps

# 看日志
docker compose logs -f app
docker compose logs -f mysql

# 重启
docker compose restart app

# 更新代码后重建
git pull
docker compose up -d --build

# 备份对象文件
docker run --rm -v nice-oss_oss_data:/data -v $(pwd):/backup alpine \
  tar czf /backup/oss-data-$(date +%F).tar.gz -C /data .

# 备份数据库
docker compose exec -T mysql \
  mysqldump -u"$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" > backup-$(date +%F).sql
```

## 4. PM2 部署（宝塔 / 裸机 Node，可用）

适合不想上 Docker、直接用 Node + 宝塔反代的场景。

### 4.1 服务器准备

```bash
# Node 22+
node -v

# 包管理
corepack enable
corepack prepare pnpm@10.32.1 --activate

# PM2
pnpm add -g pm2
```

### 4.2 配置环境变量

```bash
cd /www/wwwroot/nice-oss   # 按你的实际路径
cp .env.example .env
nano .env
```

至少确认：

```env
APP_URL=https://www.phtoss.top
NODE_ENV=production
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=你的账号
DB_PASSWORD=你的密码
DB_NAME=nice_oss
DATABASE_URL=mysql://账号:密码@127.0.0.1:3306/nice_oss
SESSION_SECRET=...
SHARE_ENCRYPTION_KEY=...   # 64 hex
OSS_STORAGE_ROOT=/www/wwwroot/nice-oss-data
```

先建好数据目录。数据库会在 PM2 启动时自动创建和升级：

```bash
mkdir -p /www/wwwroot/nice-oss-data
```

### 4.3 构建并启动

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm build
pnpm pm2:prepare
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup
```

常用命令：

```bash
pm2 status
pm2 logs nice-oss
pm2 restart nice-oss
pm2 reload nice-oss --update-env

# 代码更新后
git pull
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm build
pnpm pm2:prepare
pm2 reload nice-oss --update-env
```

说明：

- `pnpm pm2:prepare` 会把 `.next/static`、`public`、`.env`、`sql` 和数据库启动脚本拷进 `.next/standalone`
- PM2 实际先运行 `scripts/production-start.cjs`，完成数据库初始化后再加载 standalone `server.js`
- 监听 `0.0.0.0:3000`（可用环境变量 `PORT` 改）

### 4.4 宝塔反代到 PM2

- 网站 → 你的站点 `www.phtoss.top` → 反向代理
- 目标：`http://127.0.0.1:3000`
- 开启 HTTPS（Let's Encrypt）
- 建议把上传超时调大（大文件）：代理超时 600s+

Nginx 关键片段与下方 Docker 反代相同，把 `proxy_pass` 指到 `http://127.0.0.1:3000` 即可。

---

## 5. Nginx 反代（推荐 HTTPS）

```nginx
server {
    listen 80;
    server_name www.phtoss.top phtoss.top;
    return 301 https://www.phtoss.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name www.phtoss.top phtoss.top;

    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    client_max_body_size 1024m;  # 与 OSS_MAX_UPLOAD_BYTES 对齐

    # 关键：不要用 root/alias 去直接读项目目录下的 _next
    # 全部交给 Node（PM2 standalone / Docker）处理
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_request_buffering off;
    }
}
```

宝塔面板：

1. 网站 → 添加站点（绑定 `www.phtoss.top`）
2. **网站目录不要指望用它直接跑 Next 静态资源**；纯反代即可
   - 若宝塔强制要目录，可指到空目录，不要指到源码根目录抢 `/_next`
3. 申请 SSL
4. 反向代理到 `http://127.0.0.1:3000`（唯一上游）
5. 关掉「缓存」先验证（避免旧 404 被缓存）
6. 客户端最大上传调到 ≥ 系统策略上限
7. `.env` 的 `APP_URL=https://www.phtoss.top`

### 5.1 线上 CSS/JS/字体 404 且 MIME 变成 text/plain

这是 **静态资源没进 standalone** 或 **反代没到 Node** 的典型表现。

浏览器常见报错：

- `/_next/static/chunks/*.css` 404
- `/_next/static/media/MiSans_*.ttf` 404
- `Refused to apply style ... MIME type ('text/plain')`

#### 修复步骤（PM2）

在项目根目录执行：

```bash
# 1) 确认构建产物
ls .next/static/chunks | head
ls .next/static/media | head

# 2) 必须执行 prepare（很多人漏这一步）
pnpm pm2:prepare
ls .next/standalone/.next/static/chunks | head
ls .next/standalone/.next/static/media | head

# 3) 用 ecosystem 启动（cwd 必须是 standalone）
pm2 delete nice-oss 2>/dev/null || true
pm2 start ecosystem.config.cjs --env production
pm2 save

# 4) 本机直连 Node 验证（应 200，不是 404）
curl -I http://127.0.0.1:3000/login
# 再挑一个实际 chunk 文件名：
ls .next/standalone/.next/static/chunks | head -1
curl -I http://127.0.0.1:3000/_next/static/chunks/<上面看到的文件名>
```

若 **本机 3000 已是 200**，但域名仍 404：

- 宝塔反代目标不是 `127.0.0.1:3000`
- 或站点还有「伪静态 / 静态路径 / 额外 location」拦截了 `/_next`
- 处理：只保留反代到 3000，删除指向源码目录的 static location

若 **本机 3000 也是 404**：

- 没跑 `pnpm pm2:prepare`
- 或 PM2 跑的是 `pnpm start` / 错目录
- 处理：按上面 1–3 重来

#### 一键更新命令

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm build:prod          # = build + pm2:prepare
pm2 reload ecosystem.config.cjs --env production --update-env
```

## 5. 不用 Docker 的裸机部署（简版）

更完整的步骤见上方 **§4 PM2 部署**。最小命令：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm prisma:generate
# 可选预检查；pnpm start / PM2 启动时也会自动执行
pnpm db:init

pnpm build
pnpm pm2:prepare
pm2 start ecosystem.config.cjs --env production
pm2 save && pm2 startup
```

对象目录 `OSS_STORAGE_ROOT` 请指到独立磁盘/数据目录。

## 6. 初始化检查清单

- [ ] `APP_URL` 与公网域名一致（含 `https://`）
- [ ] `SESSION_SECRET` / `SHARE_ENCRYPTION_KEY` 已换随机值
- [ ] MySQL 密码不是默认值
- [ ] `/setup` 已创建管理员，之后不应再被访问（已安装会跳登录）
- [ ] 对象卷已挂载且可写
- [ ] 上传大文件时 Nginx `client_max_body_size` 足够
- [ ] 防火墙只开放 80/443（不要把 MySQL 3006 暴露公网）

## 7. 安全说明（部署相关）

### 已具备

- 会话 Cookie：`HttpOnly` + `SameSite=Lax` + 生产 `Secure`
- 写操作同源校验（防 CSRF）
- 登录 / 外链解锁限速
- 对象路径规范化，阻止 `..` 路径穿越
- 本地存储路径限制在 `OSS_STORAGE_ROOT` 内
- 下载 `Content-Disposition` 文件名清洗
- 安全响应头：CSP / XFO / nosniff / Referrer-Policy / HSTS(生产)
- 外链 token 只存哈希，密文另加密存放
- API Token 支持脚本调用，可撤销

### 部署时必须做

1. **不要**把 `.env` 提交到 Git
2. **不要**把 MySQL 端口映射到公网
3. 反代必须传 `X-Forwarded-Proto`，否则 Cookie Secure / 跳转可能异常
4. 外链 URL 等同密钥，分享时注意权限与过期
5. 定期备份：MySQL + `/data/oss`

### 已知残余风险

| 项 | 说明 |
|----|------|
| CSP `unsafe-inline` | Next.js 水合需要，生产已去掉 `unsafe-eval` |
| 信任代理 IP | IP 取自 `X-Forwarded-For`，请确保只由可信反代设置 |
| 无 WAF | 公网建议前置 CDN/WAF 或防火墙限速 |
| 对象未病毒扫描 | 如有需要可在网关层加扫描 |

## 8. 故障排查

| 现象 | 排查 |
|------|------|
| 容器反复重启 | `docker compose logs app`，多半是 env 缺项或 DB 连不上 |
| `/setup` 一直转圈 | 查 DB 是否初始化成功、`DB_*` 是否正确 |
| 上传 413 | Nginx `client_max_body_size` 或系统策略上传上限 |
| 登录后立刻掉线 | `APP_URL` 协议/域名不一致，或未开 HTTPS 却要求 Secure Cookie |
| 登录/上传返回 403 `INVALID_ORIGIN` /「请求来源不受信任」 | 同源校验失败。确认：① `.env` 的 `APP_URL` 与浏览器地址栏一致（含 `https://`、`www`）；② Nginx 已传 `Host`、`X-Forwarded-Proto`（见上方反代片段）；③ 改完 env 后 `pm2 reload ... --update-env` 或重建容器；④ 不要用 IP 访问却把 `APP_URL` 配成域名（或反过来） |
| 外链打不开 | 查 `APP_URL`、分享是否过期/撤销、对象是否删除 |
| 权限 denied 写文件 | 检查 `/data/oss` 卷权限（镜像内用户 uid 1001） |

## 9. 目录与卷

| 路径 | 说明 |
|------|------|
| 容器 `/data/oss` | 对象字节存储 |
| Compose 卷 `oss_data` | 持久化对象 |
| Compose 卷 `mysql_data` | 持久化数据库 |
| 仓库 `sql/*.sql` | 可重复执行的建表与升级脚本 |

---

部署完成后打开站点 → `/setup` → 创建管理员 → 在「系统策略」收紧上传/外链限制即可上线。

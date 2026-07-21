# Nice OSS

[![Docker](https://github.com/nsmao-com/nice-oss-system/actions/workflows/docker.yml/badge.svg)](https://github.com/nsmao-com/nice-oss-system/actions/workflows/docker.yml)
[![Container](https://img.shields.io/badge/GHCR-nice--oss--system-2496ED?logo=docker&logoColor=white)](https://github.com/nsmao-com/nice-oss-system/pkgs/container/nice-oss-system)

一个面向个人、团队和中小型业务的自托管对象存储管理平台。Nice OSS 提供直观的 Web 控制台、账号与权限管理、文件上传下载、公开访问、外链分享、S3 兼容接口和多存储后端配置。

官方网站：[www.nsmao.com](https://www.nsmao.com)

![Nice OSS 控制台](./public/portal.jpg)

## 项目特点

- **开箱即用**：Docker、pnpm、PM2 启动前自动创建并升级数据库表
- **对象管理**：存储桶、目录、上传、下载、重命名、复制、批量删除、回收站
- **大文件支持**：流式上传、分片上传、断点续传和上传完整性校验
- **版本控制**：桶级版本开关、历史版本查看与恢复
- **外链分享**：文件、目录和批量外链，支持密码、有效期、下载次数与 IP 白名单
- **公开存储桶**：公开读取、CORS、Referer 防盗链和 IP 白名单
- **在线预览**：图片、PDF、文本及常见结构化文件
- **S3 兼容接口**：Access Key / Secret Key、AWS SigV4 和常用对象操作
- **存储后端**：本地磁盘、Cloudflare R2、阿里云 OSS、腾讯云 COS 和自定义 S3
- **运营管理**：用户、配额、审计日志、下载记录、生命周期和系统策略
- **安全设计**：HttpOnly 数据库会话、角色权限、来源校验、限流、路径隔离和加密外链

## 技术栈

| 范围 | 技术 |
| --- | --- |
| Web | Next.js 16、React 19、TypeScript |
| UI | HeroUI v3、Tailwind CSS v4、Framer Motion、Lucide |
| API | Next.js Route Handlers |
| 数据 | MySQL 8、Prisma 7、MariaDB Connector |
| 存储 | 本地私有磁盘、S3 兼容对象存储 |
| 部署 | Docker Compose、Next.js standalone、PM2 |

## 快速部署

### Docker Compose（推荐）

准备好 Docker 24+ 和 Docker Compose v2：

```bash
git clone <你的仓库地址> nice-oss
cd nice-oss
cp .env.example .env
```

编辑 `.env`，至少修改以下内容：

```env
APP_URL=https://你的域名
DB_PASSWORD=数据库强密码
MYSQL_ROOT_PASSWORD=MySQL-root-强密码
SESSION_SECRET=至少32位随机字符串
SHARE_ENCRYPTION_KEY=64位十六进制字符串
```

生成安全密钥：

```bash
openssl rand -base64 48
openssl rand -hex 32
```

启动：

```bash
docker compose up -d --build
```

MySQL 容器首次创建时会执行 `sql/001` 到 `sql/006`；应用每次启动时也会幂等检查并补齐结构。因此，新安装和旧版本升级都不需要手工导入 SQL。

打开 `APP_URL`，进入 `/setup` 创建第一个管理员账号。

### 使用 GitHub 自动构建镜像

GitHub Actions 会在 `main` 更新后自动构建 AMD64/ARM64 镜像：

- 镜像：`ghcr.io/nsmao-com/nice-oss-system:latest`
- Packages：[GitHub Container Registry](https://github.com/nsmao-com/nice-oss-system/pkgs/container/nice-oss-system)
- 构建记录：[Docker Actions](https://github.com/nsmao-com/nice-oss-system/actions/workflows/docker.yml)

直接拉取：

```bash
docker pull ghcr.io/nsmao-com/nice-oss-system:latest
```

仓库中的 Compose 已默认关联该镜像。使用预构建镜像启动：

```bash
cp .env.example .env
docker compose pull app
docker compose up -d --no-build
```

需要本地重新构建时，继续使用 `docker compose up -d --build`。如果 GHCR Package 首次生成后不可匿名拉取，请在 GitHub Package 设置中将可见性调整为 `Public`。

### 源码运行

环境要求：Node.js 22+、pnpm 10+、MySQL 8.x。

```bash
git clone <你的仓库地址> nice-oss
cd nice-oss
cp .env.example .env
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm dev
```

`pnpm dev` 和 `pnpm start` 都会先执行 `pnpm db:init`。如果 `DB_NAME` 指定的数据库不存在，程序会创建数据库；随后按顺序应用全部幂等 SQL。

数据库账号需要拥有目标库的建表和修改权限。只有在目标数据库尚不存在时，才额外需要 `CREATE DATABASE` 权限。

### PM2 / 宝塔

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm build
pnpm pm2:prepare
pm2 start ecosystem.config.cjs --env production
pm2 save
```

PM2 使用 `scripts/production-start.cjs`，会先初始化数据库，再启动 Next.js standalone 服务。Nginx 或宝塔反向代理到 `http://127.0.0.1:3000` 即可。

完整的生产配置、HTTPS 反代、备份和故障排查见 [DEPLOY.md](./DEPLOY.md)。

## 数据库初始化

初始化入口：

```bash
pnpm db:init
```

执行流程：

1. 读取 `.env` 中的 `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD` 和 `DB_NAME`
2. 连接目标数据库；不存在时自动创建
3. 查看当前已有表
4. 按文件名顺序执行 `sql/*.sql`
5. 再次检查表数量，成功后退出

所有 SQL 均按可重复执行设计。项目不使用 Prisma migration 文件，数据库结构以 `sql/`、`prisma/schema.prisma` 和 `update.sql` 为准。

> Docker 的 MySQL 初始化脚本只会在空数据卷首次创建时运行；应用启动前的 `db:init` 会在每次启动时执行，因此也能处理已有数据卷的增量升级。

## 核心功能

### 存储与文件

- 创建、归档和清空存储桶
- 前缀目录浏览与目录创建
- 单文件、批量和分片上传
- 文件复制、重命名、软删除和恢复
- 对象版本历史与恢复
- ZIP 批量下载和远程 URL 拉取
- 图片尺寸与质量参数处理

### 分享与访问

- 单文件、目录前缀和批量分享
- 分享密码、过期时间和最大下载次数
- 分享 IP 白名单
- 公开桶 CORS、Referer 和 IP 访问控制
- 二维码、curl 命令和直接下载链接

### 管理与安全

- `ADMIN` / `USER` 两级角色
- 用户状态、存储配额和会话管理
- 数据库登录限流和外链解锁限流
- 系统策略、维护模式和生命周期清理
- 操作审计、下载记录和存储统计
- 上传类型检查、可选 ClamAV 扫描和 SSRF 防护
- S3 Access Key 加密保存和 AWS SigV4 校验

## S3 兼容访问

用户可在账号页面创建 Access Key / Secret Key，并使用 AWS SDK 或兼容客户端访问：

```text
Endpoint: https://你的域名/api/s3
Region: auto
Path style: enabled
```

当前提供常用的 List、Put、Get、Head 和 Delete 能力。它是面向 Nice OSS 的兼容子集，不等同于完整 AWS S3 服务。

## 主要环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `APP_URL` | 是 | 用户实际访问地址，包含 `http://` 或 `https://` |
| `DB_HOST` | 是 | MySQL 主机；Compose 应用容器内自动使用 `mysql` |
| `DB_PORT` | 是 | MySQL 端口，默认 `3306` |
| `DB_USER` | 是 | 业务数据库账号 |
| `DB_PASSWORD` | 是 | 业务数据库密码 |
| `DB_NAME` | 是 | 目标数据库，默认 `nice_oss` |
| `SESSION_SECRET` | 是 | 至少 32 个字符 |
| `SHARE_ENCRYPTION_KEY` | 是 | 64 位十六进制字符串 |
| `OSS_STORAGE_ROOT` | 否 | 本地对象目录，默认 `.data` |
| `OSS_MAX_UPLOAD_BYTES` | 否 | 单文件上限，默认 1 GiB |
| `OSS_SESSION_DAYS` | 否 | 登录会话有效天数，默认 7 天 |

完整说明和示例位于 [.env.example](./.env.example)。真实 `.env` 已被 Git 忽略，请勿提交密码或密钥。

## 项目结构

```text
app/                  页面、服务端组件和 API Route Handlers
components/           控制台与业务交互组件
lib/                  认证、权限、数据库、存储、安全和业务服务
prisma/schema.prisma  Prisma 数据模型
scripts/              数据库初始化、PM2 准备和发布脚本
sql/                  幂等数据库结构脚本
public/               图标、字体和项目截图
docker-compose.yml    应用与 MySQL 编排
Dockerfile            Next.js standalone 生产镜像
```

对象原始文件默认保存在 `.data/`，不会暴露在 `public/` 下；数据库只保存元数据、权限、分享和审计信息。

## 更新与备份

Docker 更新：

```bash
git pull
docker compose up -d --build
```

PM2 更新：

```bash
git pull
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm build:prod
pm2 reload ecosystem.config.cjs --env production --update-env
```

更新启动时会自动应用新增 SQL。上线前仍建议同时备份 MySQL 和对象存储目录/卷。

## 说明

- 首次安装不会附带默认管理员密码，必须通过 `/setup` 创建
- 生产环境必须使用 HTTPS，并配置强随机密钥
- 不要将 MySQL 端口直接暴露到公网
- 单机本地磁盘模式需要自行制定数据库和对象文件的双重备份策略
- 项目官网与后续信息以 [www.nsmao.com](https://www.nsmao.com) 为准

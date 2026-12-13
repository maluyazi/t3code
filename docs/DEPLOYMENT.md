# Deployment Overview (`lefit` Branch)

本文档记录 Pace Fitness（`lefit` 分支）当前的线上部署架构、自动 CI/CD 流程、控制台入口与环境变量清单，方便在任何机器上继续开发或由其他 Agent 快速接手维护。

> **安全原则**：所有真实密钥与数据库连接串仅保存在云端服务配置及本地被 `.gitignore` 忽略的 `.env.deploy` 中，**切勿提交到 Git 仓库**。

---

## 1. 当前线上架构（全链路香港 + 长期免费）

```text
用户浏览器 / 国内手机（免梯子直连）
  └─▶ 腾讯云 EdgeOne Pages（项目：anxin-fitness，全球可用区不含中国大陆 / 香港边缘节点）
        ├─ 静态前端：apps/web/dist（React + Vite，VITE_API_URL=/api）
        └─ 边缘转发：edge-functions/api/[[default]].js（把 /api/* 转发至 BACKEND_URL）
              └─▶ Google Cloud Run 香港（asia-east2，服务：pace-fitness-api，Go Connect API）
                    └─▶ MongoDB Atlas 香港（ap-east-1，M0 Free，数据库：lefit）
```

### 关键设计说明
* **国内直连免梯子**：`*.run.app` 默认域名在中国大陆无法直连，因此前端通过同域 `/api/*` 请求 EdgeOne Pages 边缘函数（`edge-functions/api/[[default]].js`），由腾讯云香港/海外边缘节点反向代理到 Google Cloud Run 香港，同时免去 CORS 跨域和 ICP 备案问题。
* **EdgeOne 加速区域必须为「全球可用区（不含中国大陆）」**：若切为“含中国大陆”，边缘函数在中国大陆机房运行将无法访问 Google Cloud Run。
* **自动代码生成**：`packages/api/src/gen/`、`infra/go-mongo/gen/`、`services/*/gen/` 均在 `.gitignore` 中。云端构建时会自动生成：
  * 前端：`pnpm run generate:web`（使用 `buf.gen.web.yaml`，纯 Node.js，不依赖 Go）
  * 后端：`services/lefit/Dockerfile` 内置 `buf` + `protoc-gen-go` + `protoc-gen-connect-go` 自动生成 Go 代码（使用 `buf.gen.go.yaml` 和 `buf.gen.lefit.go.yaml`）。

---

## 2. 控制台与服务入口

| 组件 | 平台 / 位置 | 名称 / 标识 | 访问 / 管理入口 |
| :--- | :--- | :--- | :--- |
| **代码仓库** | GitHub | `maluyazi/t3code`（生产分支：`lefit`） | https://github.com/maluyazi/t3code |
| **前端 + 边缘转发** | 腾讯云 EdgeOne Pages | 项目 `anxin-fitness`（加速区域：全球不含中国大陆） | https://edgeone.ai/pages / https://console.cloud.tencent.com/edgeone/pages |
| **后端 API（在线地址）** | Google Cloud Run（`asia-east2` 香港） | 服务 `pace-fitness-api` | `https://pace-fitness-api-5cs3gbogjq-df.a.run.app`（及 `https://pace-fitness-api-130002997037.asia-east2.run.app`） |
| **后端控制台** | Google Cloud Console | Project `gen-lang-client-0770887713`（`Default Gemini Project`） | https://console.cloud.google.com/run/detail/asia-east2/pace-fitness-api/metrics?project=gen-lang-client-0770887713 |
| **后端构建日志** | Google Cloud Build | 触发器 `rmgpgab-pace-fitness-api-asia-east2-maluyazi-t3code--lefehf`（ID `3ac15c72-9a41-4be1-8dfc-1efeed4001b4`） | https://console.cloud.google.com/cloud-build/builds?project=gen-lang-client-0770887713 |
| **GCP 结算与赠金** | Google Cloud Billing | `My Billing Account`（`0196CC-FE5BE7-C1F238`，含每月 \$40 开发者赠金 + \$300 迎新赠金） | https://console.cloud.google.com/billing |
| **数据库** | MongoDB Atlas（AWS `ap-east-1` 香港） | `Cluster0`（M0 Free），DB `lefit` | https://cloud.mongodb.com/ |

> **前端访问网址**：在 EdgeOne Pages 的 `anxin-fitness` 项目概览 / 域名管理中查看（例如 `https://<your-site>.edgeone.app`）。拿到最终域名后可回填到此处。

---

## 3. 自动发布流程（CI/CD）

目前采用**原生 Git 分支自动触发模式**，在任何机器上修改代码后只需要：

```sh
git push origin lefit
```

推送后两边会自动触发发布，**新机器无需安装 `gcloud` 或复制 `.env.deploy`**：

1. **后端自动部署（Google Cloud Build -> Cloud Run）**：
   * 触发条件：Push 到 `^lefit$`。
   * 构建上下文：仓库根目录 `.`，Dockerfile 为 `services/lefit/Dockerfile`（注意：Cloud Run 界面默认创建触发器时会误将上下文设为 `services/lefit`，已修复为 `.`）。
   * 自动保留 Cloud Run 现有的全部环境变量，不覆盖数据库凭证。
2. **前端自动部署（腾讯云 EdgeOne Pages）**：
   * 触发条件：Push 到 `lefit`。
   * 安装命令：`pnpm install`
   * 构建命令：`pnpm run generate:web && pnpm --filter @app/web build`
   * 输出目录：`apps/web/dist`
   * 边缘函数目录：`edge-functions/api/[[default]].js`

---

## 4. 云端环境变量清单（仅列名称，不含密钥值）

### Google Cloud Run（`pace-fitness-api`）
* `MONGO_URI`：MongoDB Atlas `mongodb+srv://...` 连接串（需在 Atlas Network Access 放行 `0.0.0.0/0`）
* `MONGO_DATABASE`：`lefit`
* `DEVELOPMENT_AUTH_CODE`：开发/演示阶段手机验证码（如 `123456`）
* `ACCESS_SIGNING_SECRET`：动态入场码签名密钥（至少 32 位随机字符）
* `ADMIN_EMAIL`：初始运营管理员邮箱（如 `admin@example.test`）
* `ADMIN_PASSWORD`：初始运营管理员密码（至少 12 位）
* `PAYMENT_PROVIDER`：`mock`
* `CORS_ORIGINS`：`*`（或前端精确域名）
* `LOCAL_STORAGE_DIR`：Dockerfile 默认已设为 `/data/objects`（容器重启会清空；如需持久化对象存储可改配 `STORAGE_DRIVER=s3` 对接 Cloudflare R2 / S3）

### 腾讯云 EdgeOne Pages（`anxin-fitness`）
* `VITE_API_URL`：`/api`
* `BACKEND_URL`：`https://pace-fitness-api-5cs3gbogjq-df.a.run.app`（末尾不带 `/`）

---

## 5. 上线验收与常用排查

1. **后端健康检查（需代理）**：
   `GET https://pace-fitness-api-5cs3gbogjq-df.a.run.app/health` -> 返回 `{"status":"ok"}`
2. **国内直连全链路检查（手机关闭代理）**：
   `GET https://<你的EdgeOne域名>/api/health` -> 返回 `{"status":"ok"}`
3. **手动重跑后端部署（仅当需要更新环境变量或手动触发时）**：
   使用本地 `.env.deploy` + `gcloud builds submit --config=services/lefit/cloudbuild.yaml .` + `gcloud run deploy pace-fitness-api ...`。
4. **若 Cloud Build 报 `COPY buf.yaml: file not found`**：
   检查 Cloud Build 触发器第一步 `docker build` 的上下文参数是否为 `.`（而不是 `services/lefit`）。

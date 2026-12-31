# MED小屋 APP（med-cabin-app）

MED小屋的「完整 AI 版」客户端：**医学教材知识库问答 / 刷题小游戏 / 文献速递**。
一套代码基于 **uni-app（Vue 3 + Vite）**，可构建为 **H5 网页**与 **Android / iOS App**，与 MED小屋微信小程序共用同一套 CloudBase 云函数与云端教材数据。

> 背景：微信个人主体小程序不开放「深度合成 · AI 问答」类目，因此微信小程序走**无 AI 的 lite 版**（文献速递 + 个人知识库）；全部生成式 AI 能力（知识库问答、AI 标题翻译、图片识字、AI 出题兜底）放在本 APP 中实现。

---

## 功能一览

| 页面 | 路径 | 能力 |
| --- | --- | --- |
| 问答 | `src/pages/chat/chat.vue` | 选择检索范围（全部知识库 / 59 本云端教材 / 我的资料）；云端教材 + 本地资料库合并检索；调用大模型（火山方舟 / 智谱 / DeepSeek / 自定义 OpenAI 兼容接口）；回答附引用原文——云端教材为**原 PDF 对应页的直接截图**，本地资料为上传原图或原文片段；思维导图大纲；本机问答历史 |
| 知识库 | `src/pages/kb/kb.vue` | 云端教材 59 本（约 9.6 万个原文片段）浏览、搜索、直接问答；「我的资料库」上传 PDF / Word(docx) / 文本(txt、md) / 图片（jpg、png、webp，单文件 ≤ 100MB），本地解析切片、删除 |
| 刷题 | `src/pages/quiz/quiz.vue` | 刷题模式（点选项先高亮，点「确认提交」判分）/ 考试模式（点选项立即判分）；6 个题源：云端教材（预生成题库）、医学题库（预生成题库）、内置课本（261 要点）、我的资料库、错题复习、我的收藏；30s 倒计时、🔥 连击、战绩（局数 / 最高连击 / 打卡天数 / 总正确率）；错题本（答对 2 次移出）与收藏 |
| 文献速递 | `src/pages/lit/lit.vue` | PubMed 检索（近 7 / 30 / 90 天 / 1 年）；标题中文翻译（需 AI Key）；中科院分区、影响因子展示与筛选（EasyScholar）；「! 开放获取信息」弹层（OA 候选链接、复制 DOI、Sci-Hub 网址提示）；「加入知识库」把题录 + 摘要存入个人资料库 |
| 我的 | `src/pages/me/me.vue` | 数据概览（云端教材 / 片段 / 我的资料 / 问答记录 / 刷题局数 / 错题 / 收藏）、设置与知识库入口、当前模型 |
| 设置 | `src/pages/settings/settings.vue` | AI 模型（服务商、模型 ID、API Key、自定义 Base URL、云端代理开关）；云端接入（CloudBase 环境 ID / 网关 / Publishable Key，测试连接）；期刊指标 EasyScholar SecretKey |

---

## 目录结构

```
med-cabin-app/
├─ src/
│  ├─ main.js / App.vue / pages.json / manifest.json / uni.scss    # uni-app 入口与全局样式
│  ├─ core/                    # 由脚本从小程序端移植（业务算法与小程序完全一致）
│  │  ├─ utils/*.js            # retriever / qa / parser / quiz / literature / llm / cloud-kb / store …
│  │  └─ data/*.js             # 云端教材目录、预生成题库、内置课本要点
│  ├─ platform/                # 平台适配层
│  │  ├─ fs.js                 # 虚拟同步文件系统（内存 + IndexedDB 持久化，readFileSync 等 wx 文件 API 语义）
│  │  ├─ storage.js            # wx.getStorageSync / setStorageSync（localStorage 前缀 medwx:）
│  │  ├─ cloud.js              # CloudBase HTTP API 客户端（网关 + Bearer 密钥）
│  │  ├─ wx-shim.js            # 注入 globalThis.wx（request / cloud.callFunction / cloud.downloadFile / 文件系统 / storage / toast …）
│  │  └─ boot.js               # 启动：先装 shim，再 hydrate 虚拟文件系统
│  ├─ services/                # 与界面无关的业务服务
│  │  ├─ query.js              # 问答：范围 → 检索 → 组装 prompt → 解析回答 → 引用页图解析
│  │  ├─ library.js            # 资料导入（选文件、解析、切片、落盘）、删除、用量
│  │  └─ literature.js         # 文献检索、期刊指标、翻译、OA 查询、加入知识库
│  └─ pages/                   # 6 个页面（chat / kb / quiz / lit / me / settings）
├─ scripts/port-core.mjs       # 从小程序端 miniprogram/utils + data 生成 src/core（CJS → ESM）
├─ tests/run.mjs               # Node 离线回归测试（27 项）
├─ tests/fixtures/sample-note.txt
├─ vite.config.js              # 开发代理（/__proxy/<host> → https://<host>，绕过浏览器跨域）
└─ package.json
```

### 架构要点

1. **core 层与小程序同源**：`scripts/port-core.mjs` 把 `../miniprogram/utils`、`../miniprogram/data` 的 CommonJS 模块改写成 ESM，业务逻辑一行不改——小程序端修 bug 后重跑 `node scripts/port-core.mjs` 即可同步。
2. **wx 兼容层**：core 里原有的 `wx.*` 调用保持原样，由 `src/platform/wx-shim.js` 在浏览器 / App 里注入等价实现（虚拟文件系统、storage、`wx.request` → `uni.request`、`wx.cloud.callFunction` → CloudBase HTTP API）。
3. **平台差异收敛在 `platform/` 与 `services/`**，页面只写 Vue 3 `<script setup>`。
4. **引用原文 = 原文件对应页的直接截图**：云端教材经 `cloudKb.ensurePage()`（云函数 `renderPage` 按 `packs/<docId>.pack` 渲染并上传页图）→ `pageImages.resolve()`；本地资料用上传原图或原文片段。

---

## 快速开始

```bash
# 安装依赖（Node ≥ 18，建议 20+）
npm install

# 本地跑 H5 网页（http://127.0.0.1:5173）
npm run dev:h5

# 构建 H5 静态站点 → dist/build/h5
# （把 VITE_MED_CLOUDBASE_KEY=<Publishable Key> 写进 .env.production.local 后再构建，可让网页开箱连云端）
npm run build:h5

# 部署 H5 到 CloudBase 静态托管（网页版线上地址见下）
npx --yes --package @cloudbase/cli@3.10.1 tcb hosting deploy ./dist/build/h5 -e med-cabin-d4ge2uvfy41e2e806 --verify

# 构建 App 资源（产物 dist/build/app，由 HBuilderX / uni-app 原生打包）
npm run build:app

# 运行 Node 离线回归测试（27 项）
npm test
```

> 注意：
> - `package.json` **不能**加 `"type": "module"`，否则 `vite.config.js` 加载 `@dcloudio/vite-plugin-uni` 会报 `uni is not a function`。
> - 测试脚本用 `node --experimental-default-type=module` 以 ESM 方式加载 `src/core`、`src/platform`。
> - `dev:h5` 通过 `vite.config.js` 的 `/__proxy/<host>` 转发大模型 / PubMed / CloudBase 网关请求；**生产部署 H5 时**需要在服务器或云托管上配置同样的反向代理（或给接口域名配置 CORS），否则浏览器跨域会被拦截。

---

## 网页版（H5，已上线）

- 线上地址：<https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/>
- 托管：CloudBase 静态托管（bucket `ae69-static-med-cabin-d4ge2uvfy41e2e806-1584943889`），更新就是上面的 `npm run build:h5` + `tcb hosting deploy`。
- 与 APP 同一套代码，6 个页面都在：问答 / 知识库 / 刷题 / 文献 / 我的 / 设置。
- 网页端浏览器直连大模型要求服务商允许跨域：火山方舟 `ark.cn-beijing.volces.com`、DeepSeek `api.deepseek.com` 可直连；智谱 `open.bigmodel.cn` 当前无 CORS 响应头，网页端请选火山方舟或 DeepSeek（或在设置里填自定义代理地址）。
- 更新部署后 CDN 有缓存，验证新版用 `?t=<时间戳>` 打开，首页引用的 `assets/index-<hash>.js` 与本地 `dist/build/h5` 一致即为最新。

---

## 首次使用配置

1. **AI 模型**（`我的 → 设置 → AI 模型设置`）
   - 服务商：火山方舟（默认 `doubao-seed-evolving`）/ 智谱 / DeepSeek / 自定义（OpenAI 兼容 Base URL）
   - 填入自己的 API Key（只保存在本机）→ 点「保存」「测试连接」。
2. **云端接入**（`设置 → 云端接入（CloudBase）`）
   - 环境 ID：`med-cabin-d4ge2uvfy41e2e806`
   - 网关：`https://med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com`
   - 在此粘贴在 CloudBase 控制台创建的 **Publishable Key**（控制台 → 身份认证 → API Key 管理 → 创建 Publishable Key），保存后点「测试云端连接」。
   - **默认已内置**：`npm run build:h5` 时如果存在不提交的 `.env.production.local`（内容 `VITE_MED_CLOUDBASE_KEY=<Publishable Key>`），构建产物会把该匿名只读密钥内联为默认值，网页开箱即可读云端教材 / 题库 / 页图，无需手动粘贴；设置页里手动填的 Key 优先。源码与仓库里不保存密钥。
   - **云端匿名访问策略**：本环境是 PostgreSQL 版 CloudBase，匿名调用云函数默认被网关 OPA 策略拒绝（403 `ACCESS_DENIED`）。已在云端写入最小策略，源文件见 `deploy/cloudbase-policy.rego`：只放通匿名访问 `/v1/functions/medImport`（只读接口）与 `/v1/storages/object/…` 读共享页图，**不放通** `medAi` / `medReminders` 等。应用：`tcb gateway policy set -f deploy/cloudbase-policy.rego -e med-cabin-d4ge2uvfy41e2e806 --yes`；撤销：`tcb gateway policy reset -e med-cabin-d4ge2uvfy41e2e806 --yes`。
   - **页图匿名只读 RLS**：`storage.objects` 新增策略 `pages_select_shared_anon`（`TO anon` 的 `SELECT`，仅限 `bucket_id='default' AND owner_id='' AND name LIKE 'pages/%' AND right(name,4)='.jpg'`），没有它匿名 GET 页图会 404。
3. **期刊指标**（可选）：`设置 → 期刊指标（EasyScholar）` 填自己的 SecretKey；不填则使用云端共享密钥。

---

## 与云端 / 小程序端的关系

- 云函数 `medImport` 支持的 action：`kbSearch`、`renderPage`、`bankSample`、`quizFetch`、`journalRank`、`oaSearch`、`oaFetchPdf`、`oaFullText`、`oaCleanup`、`parse`、`render`、`merge`、`cleanup`、`ping`。
- 云端存储桶 `default`：`pages/<pageSet>/p<N>.jpg`（教材页图）、`packs/<docId>.pack`（教材压缩包）、`kb/`（知识库索引）等。
- 「我的资料库」存在本机（H5 为内存 + IndexedDB，前缀 `medwx:` 的 localStorage 存元数据），不上传云端，与小程序端数据不互通；云端教材、预生成题库、期刊指标两边共享。

---

## 已知限制 / 后续待办

- **App 原生文件选择**：`services/library.js` 的 `pickFile()` 目前在 H5 用 `uni.chooseFile`；App 原生端需接入 `plus.io` / 原生文件选择器（当前提示「当前端暂不支持选择文件」）。
- **AI 问答需要用户自己的模型 Key**：网页 / APP 端知识库问答依赖「设置 → AI 模型设置」里填的服务商 Key（未填会弹「还没有配置 AI 模型」）；云端代理 `medAi` 未对匿名开放。
- **`wx.cloud.extend.AI` 免 Key 通道**：App 不支持，设置页已提示。
- **历史记录 / 资料库仅本机**：未做跨设备同步。
- **网页版匿名调用 `medImport`**：为使网页免登录可用，网关 OPA 对匿名放通了 `medImport`（只读）与共享页图读取，意味着拿到网页地址的人也能查教材知识库 / 题库 / 期刊指标；如需收紧，执行 `tcb gateway policy reset` 撤销并改用登录态。
- **历史记录 / 资料库仅本机**：未做跨设备同步。
- **iOS / Android 打包上架**：需 HBuilderX 云打包或本地离线打包；上架需主体资质（企业 / 备案），详见文档讨论。

---

## 第三方与许可

本项目代码采用 MIT 许可（见 `LICENSE`）。内嵌与依赖的第三方组件、外部服务见 `THIRD_PARTY_NOTICES.md`。

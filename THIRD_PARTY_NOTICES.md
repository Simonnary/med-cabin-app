# 第三方组件与服务声明（THIRD_PARTY_NOTICES）

MED小屋 APP（med-cabin-app）在实现中使用了以下第三方组件、开源项目与外部服务。各组件版权归其原作者所有，本项目仅按其许可证要求在许可范围内使用。

## 一、内嵌的第三方代码

| 组件 | 版本 | 许可证 | 位置 / 用途 | 来源 |
| --- | --- | --- | --- | --- |
| fflate | 0.7.x | MIT | `src/core/utils/vendor/fflate.js`（同步 ZIP / GZIP 解压，用于解析 docx） | 从 MED小屋小程序 `miniprogram/utils/vendor/fflate.js` 原样移植，原作者 101arrowz（https://github.com/101arrowz/fflate） |

## 二、npm 依赖（不随源码分发，随构建产物打包）

| 包 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| `@dcloudio/uni-app`、`@dcloudio/uni-app-plus`、`@dcloudio/uni-h5`、`@dcloudio/uni-components`、`@dcloudio/uni-cli-shared`、`@dcloudio/uni-stacktracey`、`@dcloudio/vite-plugin-uni` | 3.0.0-5030920261208003 | Apache-2.0 | uni-app 跨端框架（Vue 3 + Vite） |
| `vue`、`@vue/runtime-core` | ^3.4.21 | MIT | 视图框架 |
| `vite` | 5.2.8 | MIT | 构建工具 |
| `rollup` | 4.14.3 | MIT | 打包器（vite 依赖） |
| `@dcloudio/types` | ^3.4.8 | Apache-2.0 | 类型定义（开发期） |
| `@cloudbase/js-sdk` | ^3.13.0 | Apache-2.0 | CloudBase 账号登录（邮箱验证码）与客户端初始化（H5 / 桌面 / 安卓 WebView 共用，按需加载） |
| `electron` | ^33.2.0（实际 33.4.11） | MIT | 桌面端（Windows）运行时壳，`desktop/`；打包后内嵌 Chromium（BSD-3-Clause 等）与 Node.js（MIT），其许可全文随包附带于 `LICENSE`、`LICENSES.chromium.html` |

完整依赖树以其各自 `node_modules/*/package.json` 与 LICENSE 文件为准。

### 安卓端说明

- `android/` 是自己编写的 Android WebView 壳（`MainActivity.java`，仅使用 Android SDK 公开 API），不包含任何第三方 Java/Kotlin 库；构建脚本 `android/build.ps1` 调用的是 Android SDK build-tools（`aapt2`、`d8`、`zipalign`、`apksigner`，Apache-2.0）与 JDK（GPLv2+CE）。
- APK 运行时使用 Android 系统自带的 WebView（Chromium）渲染界面，未把 WebView 内核打入安装包。
- 安装包里的网页资源（`assets/www/`）即本项目 `src/` 的 H5 构建产物，依赖的 uni-app / Vue 等许可证见上表。


## 三、外部数据服务（不包含其代码）

| 服务 | 用途 | 说明 |
| --- | --- | --- |
| 腾讯云开发 CloudBase（`med-cabin-d4ge2uvfy41e2e806`） | 云端教材检索、页图、预生成题库、期刊指标代理、OA 查询、账号登录（邮箱验证码）与个人同步数据（PG `user_sync`） | 通过云函数 `medImport`（及可选 `medAi`）HTTP 网关、CloudBase Auth 与 PG REST 访问 |
| NCBI PubMed E-utilities（`eutils.ncbi.nlm.nih.gov`） | 文献检索（标题 / 作者 / 期刊 / 摘要 / DOI / PMID） | 遵循 NCBI 使用条款，限速访问 |
| EasyScholar（`www.easyscholar.cc`） | 期刊中科院分区、影响因子查询 | 用户自配 SecretKey，或经云函数使用云端已配置密钥 |
| 火山方舟 / 智谱 / DeepSeek 等大模型 API | 知识库问答、标题翻译、AI 出题兜底 | 用户自行配置 API Key，调用受各服务商条款约束 |
| OpenAlex / Unpaywall / Europe PMC 等开放获取接口 | 文献开放获取链接查询（经云函数 `oaSearch`） | 仅返回公开元数据与链接，不下载或转存受版权保护的全文 |

## 四、内容版权声明

- 云端教材知识库中的教材 PDF 及其页图、片段索引，版权归各教材作者与出版社所有，仅用于学习研究用途的检索问答；本项目仓库**不包含**教材全文文件。
- 文献速递仅展示 PubMed 公开题录与摘要，不存储、不分发论文全文；「开放获取信息」弹层中提供的 Sci-Hub 网址仅为文字提示，本应用不内置自动抓取、不代理下载。
- 用户上传到「我的资料库」的文件仅保存在用户本机，不上传云端，由用户自行确保其合法来源。

# MED小屋 APP（med-cabin-app）

MED小屋的「完整 AI 版」客户端：**医学教材知识库问答 / 刷题小游戏 / 文献速递 / 实验**。
一套代码基于 **uni-app（Vue 3 + Vite）**，当前提供三种形态：**H5 网页**、**Windows 桌面端（Electron 壳）**、**Android APK（WebView 壳）**，共用同一套 CloudBase 云函数与云端教材数据。

> 背景：微信个人主体小程序不开放「深度合成 · AI 问答」类目，因此微信小程序走**无 AI 的 lite 版**（文献速递 + 个人知识库）；全部生成式 AI 能力（知识库问答、AI 标题翻译、图片识字、AI 出题兜底）放在本 APP 中实现。

---

## 下载安装（直接用，不用自己编译）

GitHub 仓库：<https://github.com/Simonnary/med-cabin-app> ｜ 安装包下载：<https://github.com/Simonnary/med-cabin-app/releases>

| 版本 | 下载文件 | 怎么装 |
| --- | --- | --- |
| Windows 桌面端（x64，便携版） | `med-cabin-desktop-win-x64-v0.4.9.zip`（约 110 MB） | 解压到任意目录 → 双击 `MED小屋.exe`。程序未做代码签名，若 Windows 弹「已保护你的电脑」，点「更多信息 → 仍要运行」；绿色便携，免安装、不改注册表；支持应用内自动更新（v0.2.0 起，v0.3.1 起有自动更新开关；v0.4.6 起位于「我的 → 自动更新」独立页） |
| 安卓端（Android 7.0 / API 24 及以上） | `med-cabin-android-v0.4.9.apk`（约 661 KB，包内只有界面与逻辑，教材 / 题库 / 页图联网从云端读取） | 把 APK 传到手机后点击安装，首次需在系统里允许「安装未知来源应用」 |
| 网页版（H5，免安装） | <https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/> | 浏览器直接打开（微信 / QQ 内置浏览器会拦截该域名，请复制到系统浏览器） |

> 三个版本是同一套代码。安装后**刷题 / 教材知识库 / 实验 / 文献检索打开即用**；**AI 问答、标题翻译、AI 解读**有两种用法：填入你自己的大模型 API Key（`我的 → API 设置 → AI 模型设置`，火山方舟 / 智谱 / DeepSeek 均可）直连；或游客模式选择智谱免费模型（`GLM-4.7-Flash` / `GLM-4.6V-Flash`）且 API Key 留空，使用作者提供的云端免费额度（「云端代理」功能已下线）。

**v0.4.9 更新（2027-01-02，结构化题库接入与 OCR 清洗 + 三端同步）**——① 接入 7 本 PASS 结构化习题集并完成 OCR 错字清洗（合并后 `quizbank/qbank.json` 8,221 题 / 36 本，剔除 50 道结构损坏题）；刷题页显示「学科 · 章节」，原书无解析题显示「原书未提供解析，正确答案已在上方标出。」（H5 / Windows / 安卓三端代码同步，数据从云端统一读取）。② H5 补充 `favicon.ico` 消除 404，并重新部署线上 0.4.9。③ Windows 桌面端重建（`v0.4.9`）并通过 GitHub Release / CloudBase 国内镜像发布；Android 正式签名 APK `v0.4.9`（versionCode 409）同步发布，桌面与安卓更新清单 `updates/desktop/latest.json` 字段完整。`npm test` 82/82 通过。

**v0.4.5 更新（2027-01-01，四端学习记录同步 + 云端代理下线）**——APP 刷题作答与每局结算写入每日学习活动并同步四端；拉取/合并/写回小程序端的要点收藏与掌握、间隔复习、病例/技能成绩、学习活动与考试目标（与小程序端同组 12 个本机键同格式，丢弃任何密钥/未知字段）；「我的」新增「学习记录（四端同步）」只读卡片展示统计与考试目标倒计时。**云端代理（统一代理口令）功能已下线**：设置页移除「云端代理」开关与代理口令输入，「我的」不再显示代理状态，旧版本保存的 `cloudProxy` / `proxyToken` 启动时自动清零并被忽略；`cloudfunctions/medAi` 仅保留游客免费通道（`guestFree`），非游客请求返回 `PROXY_DISABLED`（`medAi` 已同步部署）；`npm test` 77/77 通过。

**v0.4.6 更新（2027-01-01，登录体验与「我的」页布局优化）**——① **登录过期提示 + 邮箱预填**：云端登录状态失效时弹出「登录已过期」提示并可一键「去登录」（本机资料与设置不受影响）；本机保存上次登录邮箱 `med_last_login_email_v1`（不参与同步），会话过期 / 退出 / 游客登录页自动预填邮箱。② **「我的」页布局**：数据概览 → 学习记录（四端同步）→ 账号与同步 → AI 问答 / 刷题小游戏 → **API 设置**（原「设置」改名，专门配置账号与同步、AI 模型、期刊指标等 API 与同步功能）→ **自动更新**（桌面端 / 安卓端更新卡片从设置页移出为独立页面 `pages/update/update`，位于 API 设置与知识库之间；网页版显示“网页版自动保持最新”）→ 知识库 → 关于 → 清空问答记录。③ 包含 v0.4.5 的四端学习记录 `study_progress` 同步与云端代理下线。`npm test` 78/78。

**v0.4.7 更新（2027-01-01，章节题库 + 全局搜索）**——① **章节题库**：新增 `pages/quiz-bank/quiz-bank.vue` 与刷题首页「章节题库」入口；从小程序端移植 `data/quiz-bank.js`（11 学科 / 22 章节 / 66 道原创自测题），支持学科筛选、按章节开始答题；刷题页 `onLoad` 接收 `source=chapter`，按章节抽题（最多 50 题）、自动判分，错题/收藏保留 `chapterName` 并计入学习活动与四端同步，章节答错自动入错题本。② **全局搜索**：知识库首页新增搜索入口，新增 `pages/search/search.vue`，移植 `utils/global-search.js` 与 `utils/library-search.js`，一次搜索核心学科要点、临床思维病例、生物实验、技能自测、我的资料库；要点/病例/技能可展开看原文，实验跳转实验详情，资料片段可弹窗查看并「去问答」；支持多词 AND 匹配、本地最近搜索历史（`med_subject_search_history_v1`，仅本机）与分组结果计数。`npm test` 81/81 通过。

**v0.4.4 更新（安卓更新清单防缓存）**：安卓真机验证发现 CloudBase 清单带 `Cache-Control: max-age=300`，安卓 WebView 会缓存旧清单 5 分钟，导致刚发布新版本时「检查更新」可能短时间查不到；现对 CloudBase 更新清单请求附加 `_t` 时间戳强制取最新（GitHub API 不受影响）。其余功能同 v0.4.3（安卓应用内更新 + 多端自动拉取）。

**v0.4.3 更新（安卓端应用内更新）**：安卓 APP 设置页新增「安卓端更新」卡片——应用内检查新版本（CloudBase 镜像优先、GitHub Release 兜底）、后台下载 APK 并校验文件大小与 SHA-256、校验通过后调起系统安装器覆盖安装（同一正式签名可直接升级，无需卸载）；Android 8+ 首次使用会引导在系统设置中允许「安装未知应用」。更新清单 `updates/desktop/latest.json` 新增 `androidUrl` / `androidMirrorUrl` / `androidSha256` / `androidSize` 字段；APK 同步上传 CloudBase `updates/android/` 国内镜像。

**v0.4.2 更新（多端自动拉取）**：登录账号后 APP 三端（H5 / Windows 桌面 / 安卓）每 45 秒轻量检查云端 `user_sync` 的 `module + updated_at` 签名（只拉小字段，不拉取大片段），并在窗口聚焦 / 页面重新可见 / 网络恢复 / App 切回前台时立即检查（5 秒节流）；只有云端确实变化才执行完整同步（拉取→合并→写回→上传本机差异），合并后把 `remoteSig` 存入本机同步状态避免自己上传触发重复拉取；远端变更写回后通知知识库、实验、文献速递、我的、刷题页面自动刷新，无需重启或手动点「立即同步」。

**v0.4.1 更新（四端实验日程同步 + 桌面端自动更新修复）**：① 四端同步新增实验日程三模块：`schedule_custom`（自建流程卡片）、`schedule_days`（每日日程）、`schedule_settings`（提醒/自动下一步/震动设置），与资料库、错题/收藏/战绩/每日笔记、非敏感设置一起四端互通（小程序 0.9.6 + 本版 APP 三端；本机活动计时不同步）。② **修复桌面端自动更新点击「立即重启」后不重启、版本不更新**：Electron 退出时会回收直接 spawn 的子进程导致 PowerShell 更新脚本被终止；现改为经 `cmd.exe /c start` 启动独立 PowerShell 进程，并增加 `robocopy` 返回码检查与 `%TEMP%/medcabin-update.log` 失败日志。③ 桌面端需手动覆盖安装一次本版（v0.3.1/v0.4.0 旧客户端的更新脚本本身有缺陷），之后版本可正常自动更新。

**v0.4.0 更新（四端个人资料库同步：小程序绑定码）**：微信小程序「我的资料库」现在也能和网页 / 桌面 / 安卓共用同一份个人资料库。① 在 APP「我的 → 设置 → 账号与同步」登录邮箱账号后，点「生成小程序绑定码」得到一个 6 位一次性绑定码（10 分钟内有效，重新生成会作废旧码）；② 在小程序资料库顶部云同步条点「同步 → 绑定邮箱账号（四端同步）」，输入绑定码即可绑定；③ 绑定后小程序通过云函数 `medSync` 读写该账号在 CloudBase PG `user_sync` 表中的 `docs` 与 `doc:<id>` 模块，资料元数据与文字片段与 APP 三端双向合并，删除资料会写墓碑并在四端同步删除；④ 小程序以前上传过云存储原文件的资料，换手机仍可恢复原文件；APP / 网页 / 安卓上传的原文件不在跨端同步范围（只同步元数据 + 文字片段，原文件仍留在本机）；⑤ 未绑定邮箱账号时保留旧版微信云端备份入口（上传 / 恢复全部资料到微信云开发），原有本地资料不受影响。本版同时把账号同步页的「绑定微信小程序」区块、配对码纯逻辑（`generatePairCode`）纳入回归测试。**同时新增「API 配置加密同步」**：登录后设置一次「同步密码」，即可把本机已有的 AI API Key / 云端代理口令 / EasyScholar Key 用 AES-256-GCM 端到端加密后同步（云端只存密文）；换机或重装安卓 APP 后登录并输入一次同步密码即可自动恢复 API 配置，无需重新填写。安卓端从 v0.2.0 起 APK 使用同一正式签名证书，后续版本可直接覆盖安装升级（v0.1.x 旧版需卸载一次）。

**v0.3.2 更新（应用名称统一为 MED小屋）**：所有页面（学习/知识库、实验、文献速递、我的、问答、刷题、设置、实验详情、安排实验日程）的顶部标题、浏览器标签页标题与桌面窗口标题统一显示为「**MED小屋**」，不再随打开模块变成「知识库」「我的」等；桌面端主进程锁定窗口标题为「MED小屋」。

**v0.3.1 更新（桌面端自动更新开关 + 问答 JSON 容错）**：Windows 桌面端「我的 → 设置 → 桌面端更新」卡片新增「**自动更新**」开关（默认开启，状态保存在本机 `update-state.json`）：开启后每次启动（及运行中每 6 小时）自动检查更新，发现新版本会**弹窗提示并同时后台自动下载**，下载/校验/解压完成后弹窗提示「稍后重启 / 立即重启」；关闭后不再自动检查，只能手动点「检查更新」。选择「稍后重启」会保存待安装更新，下次启动直接复用已下载的安装包不重复下载，并再次提示重启。**问答修复**：模型偶发返回不严格 JSON（字符串内未转义换行、尾随逗号、输出截断、代码块包裹等）时，此前会把原始 JSON 直接当答案显示；现 `qa.parseAnswer` 支持容错修复与 `answer` 字段兜底提取（不再向用户展示原始 JSON），提示词要求严格合法 JSON，智谱直连也开启 `response_format: json_object`。网页版刷新即最新、安卓端暂不支持应用内自动更新（需手动安装新 APK）。

**v0.3.0 更新（账号与同步）**：① **游客模式**：不登录即可使用，数据只保存在本机（首屏不加载 CloudBase Auth SDK）。② **正式账号（邮箱验证码免密码）**：在「我的 → 设置 → 账号与同步」输入邮箱 → 收 6 位验证码 → 登录，首次登录自动注册，网页 / 电脑 / 安卓共用同一 CloudBase UID。③ **三端互通**：登录后同步「我的资料库（元数据 + 文字片段，不含原文件）」、「问答历史」、「错题 / 收藏 / 刷题战绩」、「每日笔记」、「问答反馈」、「非敏感设置」；首次登录会把游客期间的本机数据合并上云；**API Key / 代理口令 / EasyScholar Key 永不上云**；云端同步表 `user_sync` 开启 PG 行级权限（仅本人可读写）。④ 桌面端本地服务改为固定端口段（48921–48928），保证 `http://127.0.0.1:<port>` 来源稳定，登录态 / 资料库 / 设置可跨次启动持久保存。⑤ **AI 模型配置更易用**：设置页每个服务商下方新增「配置方法」分步指引与控制台地址一键复制；**游客模式**选择智谱免费模型（GLM-4.7-Flash / GLM-4.6V-Flash）且 API Key 留空时，默认使用作者提供的云端智谱免费额度（云函数 `medAi` 的 `guestFree` 通道，服务端代理、**密钥不下发到客户端也不在界面显示**）；填入自己的 API Key 则优先用自己的 Key，登录账号后不启用游客通道。

**v0.2.0 更新**：① **桌面端自动更新**：Windows 桌面端启动 5 秒后自动检查新版本（「我的 → 设置 → 桌面端更新」也可手动检查），弹窗确认后下载 zip、校验 SHA-256、解压到临时目录，点「立即重启」由隐藏 PowerShell 脚本在本进程退出后覆盖程序目录并启动新版本；更新源优先 CloudBase 静态托管 `updates/desktop/latest.json`，未部署时自动回退 GitHub Releases 最新发布 API。② `scripts/port-core.mjs` 保护 APP 定制核心文件（`llm.js` / `qa.js` / `store.js`），重跑同步小程序核心时不再覆盖云端代理口令与反馈纠正记忆（候选写到 `scripts/port-candidates/` 供手动合并）。③ 安卓构建脚本支持正式签名参数（`-Keystore` / `-StorePass` / `-KeyAlias` / `-KeyPass` 或 `MED_ANDROID_*` 环境变量），默认仍为 debug 证书；本 Release 的 APK 已改用正式签名证书签名（证书 SHA-256 指纹 `57:B5:1C:4F:…:B7:96`），此前 debug 签名版需先卸载再安装。④ 同步小程序端文献速递新增的「文章类型 / 期刊名」筛选核心逻辑（`src/core/utils/literature.js`）。

**v0.1.3 更新**：① **问答反馈**：每条回答下方新增「👍 有用 / 👎 没帮助 / ✉️ 反馈给作者」——点「没帮助」可填写纠正说明，保存在本机并在后续相似提问时作为「纠正记忆」提醒 AI；点「反馈给作者」会把问题、回答摘要与说明提交到云端供作者查看（不含 API Key / 代理口令等隐私信息）。② **云端代理（免自备 Key）**：设置页 AI 模型设置新增「云端代理」开关与「代理口令」输入框——关注作者公众号并发送「小程序API」获取口令，即可通过云端 `medAi` 使用问答与标题翻译；口令由云函数校验，错误或未配置时给出明确提示，旧版本无口令的代理设置会自动关闭。③ 文献速递中文关键词自动转英文检索式（PubMed 不收录中文，避免返回与输入无关的文献）。④ 底部导航改为四模块 **知识库 / 实验 / 文献速递 / 我的**，移植小程序的实验功能（日程表、流程卡片、实验知识、实验详情、安排实验日程）并补齐 4 组 tabBar 图标。

**v0.1.2 更新**：设置页去掉「云端接入（CloudBase）」卡片——环境 ID、网关与 CloudBase Publishable Key 都已内置在安装包里，普通用户不需要（也没必要）改动；只有从源码自行构建、未设置 `VITE_MED_CLOUDBASE_KEY` 的版本才会显示该卡片供手动填写。设置页现在只剩「AI 模型设置」和「期刊指标（EasyScholar）」两项。

**v0.1.1 更新**：① 修复电脑端 APP 提问报「当前微信基础库不支持云开发 AI」——APP 端设置页只保留可用的服务商（火山方舟 / 智谱 / DeepSeek / 自定义），旧版本存下的「成长计划 / 云端代理」设置启动时自动迁移为火山方舟直连，问答页与文献页未配置 Key 时会提示并直达设置；② 文献速递对齐小程序完整功能：独立「↻ 刷新最新」按钮与每日自动刷新、标题中文翻译（带本地缓存）、AI 中文亮点解读、时间/中科院分区/影响因子筛选与当前筛选摘要、检索结果缓存、右上角「!」开放获取信息弹层、「加入知识库」三级链路（OA PDF 转存 → OA 全文 → 题录摘要）、「复制 PMID 链接」。

---

## 功能一览

| 页面 | 路径 | 能力 |
| --- | --- | --- |
| 问答 | `src/pages/chat/chat.vue` | 选择检索范围（全部知识库 / 59 本云端教材 / 我的资料）；云端教材 + 本地资料库合并检索；调用大模型（火山方舟 / 智谱 / DeepSeek / 自定义 OpenAI 兼容接口）；回答附引用原文——云端教材为**原 PDF 对应页的直接截图**，本地资料为上传原图或原文片段；思维导图大纲；**回答反馈**（👍 有用 / 👎 没帮助 + 纠正说明作为本机「纠正记忆」参与后续相似提问 / ✉️ 反馈给作者提交云端）；本机问答历史 |
| 知识库 | `src/pages/kb/kb.vue` | 云端教材 59 本（约 9.6 万个原文片段）浏览、搜索、直接问答；顶部**全局搜索入口**（跳转全局搜索页）；「我的资料库」上传 PDF / Word(docx) / 文本(txt、md) / 图片（jpg、png、webp，单文件 ≤ 100MB），本地解析切片、删除 |
| 全局搜索 | `src/pages/search/search.vue` | 一次搜索核心要点（学科要点原文可展开）、临床思维病例（病史/查体/辅助检查可展开）、生物实验（跳转实验详情）、技能自测（评分清单与失分点可展开）、我的资料库（片段弹窗可去问答）；多词空格分隔按 AND 匹配，本地最近搜索历史与分组计数 |
| 刷题 | `src/pages/quiz/quiz.vue` | 刷题模式（点选项先高亮，点「确认提交」判分）/ 考试模式（点选项立即判分）；6 个题源：云端教材（预生成题库）、医学题库（预生成题库）、内置课本（261 要点）、我的资料库、错题复习、我的收藏；**章节题库入口**（跳转章节题库页，按学科/章节练习本地原创题）；30s 倒计时、🔥 连击、战绩（局数 / 最高连击 / 打卡天数 / 总正确率）；错题本（答对 2 次移出）与收藏；每题作答与每局结算计入每日学习活动（`study_progress`）并自动同步四端 |
| 章节题库 | `src/pages/quiz-bank/quiz-bank.vue` | 11 学科 / 22 章节 / 66 道本地原创自测题（离线可用），学科筛选；点击章节跳转刷题页答题，答错自动入错题本 |
| 实验 | `src/pages/exp/exp.vue` 等 | 底部四模块之一，参考小程序移植：实验日程表与提醒开关、流程卡片（13 张教学流程 + 自建卡片、分类筛选与搜索）、实验知识、实验详情、安排实验日程 |
| 文献速递 | `src/pages/lit/lit.vue` | PubMed 检索（近 7 / 30 / 90 天 / 1 年）+ 独立「↻ 刷新最新」按钮 + 每日自动刷新；标题中文翻译（需 AI Key，本地缓存 300 条）；中科院分区、影响因子展示与筛选 + 「当前筛选」摘要；AI 中文亮点解读；检索结果缓存；右上角「! 开放获取信息」弹层（OA 候选链接、复制 DOI、复制 Sci-Hub 网址提示）；「加入知识库」三级链路（OA PDF 转存并生成页图 → PMC 开放获取全文 → 题录摘要兜底）；「复制 PMID 链接」 |
| 我的 | `src/pages/me/me.vue` | 数据概览（云端教材 / 片段 / 我的资料 / 问答记录 / 刷题局数 / 错题 / 收藏）、**学习记录（四端同步）**卡片（收藏/已掌握要点、复习卡片、学习天数、病例/技能记录、考试目标倒计时，与小程序端同步）、**账号与同步**卡片（位于学习记录与 AI 问答之间；游客模式 / 登录已过期提示 / 已登录邮箱 + 三端同步状态，点击进 API 设置）、AI 问答 / 刷题小游戏 / API 设置 / 自动更新 / 知识库等菜单入口、当前模型与 Key 状态（API Key 已配置 / 游客免费通道 / 未配置） |
| API 设置 | `src/pages/settings/settings.vue` | 专门配置账号同步与各类 API：账号与同步（游客模式说明、邮箱输入 + 发送验证码 + 验证码登录/自动注册；已登录显示邮箱、最近同步时间、立即同步、**生成小程序绑定码**、**API 配置加密同步**（设置 / 修改同步密码、输入同步密码解锁恢复、忘记密码重置）、退出登录；会话过期提示条与邮箱预填）；AI 模型（APP 端只列火山方舟 / 智谱 / DeepSeek / 自定义：服务商、模型 ID、API Key、自定义 Base URL、保存、测试连接；「云端代理」已下线）；期刊指标 EasyScholar SecretKey；「云端接入」卡片仅在没有内置 `VITE_MED_CLOUDBASE_KEY` 的自建版本里显示；每个服务商下方展示「配置方法」分步指引与控制台地址一键复制；游客模式选智谱免费模型且 API Key 留空时自动走作者提供的云端智谱免费通道（`medAi` `guestFree`，密钥不明文暴露）；自动更新已移至独立「自动更新」页 |
| 自动更新 | `src/pages/update/update.vue` | 桌面端更新（当前版本 / 「自动更新」开关 / 检查更新 / 下载并更新）、安卓端更新（当前版本 / 检查更新 / 下载并安装更新，原生下载 + SHA-256 校验 + 调起系统安装器）；网页版显示「网页版自动保持最新」说明；入口位于「我的」→ API 设置与知识库之间 |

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
│  │  ├─ storage.js            # wx.getStorageSync / setStorageSync（localStorage 前缀 medwx:；含同步变更回调钩子）
│  │  ├─ cloud.js              # CloudBase HTTP API 客户端（网关 + Bearer 密钥）
│  │  ├─ auth.js               # 账号登录（CloudBase Auth 邮箱验证码：sendEmailCode / verifyEmailCode / getSessionState / signOut）
│  │  ├─ cloudbase-sdk.js      # @cloudbase/js-sdk 包装（按需动态 import，生成合法异步 chunk 名）
│  │  ├─ wx-shim.js            # 注入 globalThis.wx（request / cloud.callFunction / cloud.downloadFile / 文件系统 / storage / toast …）
│  │  ├─ app-env.js            # APP 端环境适配：过滤仅小程序可用的 AI 服务商，启动时迁移旧设置（成长计划 → 火山方舟直连）
│  │  └─ boot.js               # 启动：先装 shim，再迁移旧设置，再 hydrate 虚拟文件系统
│  ├─ services/                # 与界面无关的业务服务
│  │  ├─ query.js              # 问答：范围 → 检索 → 组装 prompt → 解析回答 → 引用页图解析
│  │  ├─ library.js            # 资料导入（选文件、解析、切片、落盘）、删除、用量
│  │  ├─ literature.js         # 文献检索、期刊指标、翻译、OA 查询、加入知识库
│  │  ├─ feedback.js           # 作者反馈提交（medImport feedback action）
│  │  ├─ sync-core.js          # 账号同步纯逻辑：快照整理、合并（资料/片段/问答/错题收藏/战绩/笔记/反馈/设置）、墓碑、片段 gzip、密钥过滤
│  │  └─ sync.js               # 账号同步运行时：CloudBase 会话、PG REST 拉取/合并/上传、自动防抖上传与状态通知
│  ├─ core/utils/feedback.js   # 本地问答反馈存储、相似问题匹配与「纠正记忆」生成
│  └─ pages/                   # 12 个页面（kb / search / exp / exp-detail / schedule-add / lit / me / chat / quiz / quiz-bank / settings / update）
├─ scripts/port-core.mjs       # 从小程序端 miniprogram/utils + data 生成 src/core（CJS → ESM；APP 定制文件受保护不覆盖）
├─ desktop/                    # Windows 桌面端（Electron 壳：本地 HTTP 服务托管 H5 + BrowserWindow）
│  ├─ main.js                  # 主进程（单实例锁、外链走系统浏览器、自动更新检查/下载/重启、更新 IPC、MED_SELFTEST_OUT 自检模式）
│  ├─ preload.js               # 预加载桥：向页面暴露 window.medDesktopUpdate（isDesktop / getVersion / check / install）
│  ├─ updater.cjs              # 自动更新核心（版本比较、清单解析、下载、SHA-256、解压、覆盖重启脚本；纯 Node，可被 tests 引入）
│  ├─ pack.mjs                 # 把 dist/build/h5 与 electron 运行时合成便携版目录并打 zip，同时生成 latest.json 更新清单
│  └─ package.json
├─ android/                    # 安卓端（Android WebView 壳，不用 Gradle / Android Studio）
│  ├─ AndroidManifest.xml      # package=com.medcabin.app，minSdk 24 / targetSdk 34
│  ├─ src/com/medcabin/app/MainActivity.java   # WebView 拦截 https://localhost 从 assets/www 提供页面
│  ├─ res/                     # 图标与 app_name=MED小屋
│  ├─ tools/make_icon.py       # 用 Pillow 生成启动图标
│  └─ build.ps1                # 一键构建 + 签名 + 校验 → dist/android/med-cabin-android-v<版本>.apk
├─ deploy/cloudbase-policy.rego # CloudBase 网关匿名只读策略（见「首次使用配置」）
├─ deploy/user-sync.sql        # 账号云同步 PG 表 user_sync + GRANT + RLS 策略（逐条执行，见「账号与同步」）
├─ deploy/user-sync-pairing.sql # 小程序绑定码表 sync_pair_codes、绑定关系 sync_bindings、分片暂存 sync_stage + RLS
├─ tests/run.mjs               # Node 离线回归测试（78 项）
├─ tests/fixtures/sample-note.txt
├─ vite.config.js              # 开发代理（/__proxy/<host> → https://<host>，绕过浏览器跨域）
└─ package.json
```

### 架构要点

1. **core 层与小程序同源**：`scripts/port-core.mjs` 把 `../miniprogram/utils`、`../miniprogram/data` 的 CommonJS 模块改写成 ESM，业务逻辑一行不改——小程序端修 bug 后重跑 `node scripts/port-core.mjs` 即可同步。**注意**：`llm.js`、`qa.js`、`store.js` 在 APP 仓库里有小程序端没有的定制改动（`feedbackGuidance` 纠正记忆注入、APP 端环境/迁移适配等；云端代理已下线），脚本默认只把小程序版本写到 `scripts/port-candidates/`（不入库）而不覆盖，需人工比对合并到 `src/core/utils/`。
2. **wx 兼容层**：core 里原有的 `wx.*` 调用保持原样，由 `src/platform/wx-shim.js` 在浏览器 / App 里注入等价实现（虚拟文件系统、storage、`wx.request` → `uni.request`、`wx.cloud.callFunction` → CloudBase HTTP API）。
3. **平台差异收敛在 `platform/` 与 `services/`**，页面只写 Vue 3 `<script setup>`。
4. **引用原文 = 原文件对应页的直接截图**：云端教材经 `cloudKb.ensurePage()`（云函数 `renderPage` 按 `packs/<docId>.pack` 渲染并上传页图）→ `pageImages.resolve()`；本地资料用上传原图或原文片段。
5. **账号与同步（v0.3.0）**：游客模式本地优先；正式账号用 CloudBase Auth 邮箱验证码登录拿到 `access_token`，通过 CloudBase PG REST（`/v1/rdb/rest/user_sync`，RLS 仅本人可读写）按模块拉取/合并/上传，客户端逻辑在 `src/services/sync-core.js`（纯函数）与 `sync.js`（运行时）；本地写操作经 `platform/storage.js` 的变更钩子 2.5 秒防抖自动上传，启动时自动拉取合并。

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

# 运行 Node 离线回归测试（63 项）
npm test
```

### 打包 Windows 桌面端（Electron）

```powershell
npm run build:h5                # 先生成 dist/build/h5
cd desktop
npm install                     # 国内网络：npm install --registry=https://registry.npmmirror.com
                                # 若 Electron 二进制下载慢：$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
npm run pack                    # → dist/desktop/med-cabin-desktop-win-x64-v0.2.0.zip 与 latest.json（含 SHA-256）
npm start                       # 可选：不打包，直接起 Electron 看效果
```

- 桌面端**不是**用 `file://` 打开网页（CloudBase 网关会拒 `Origin: null`），而是 `main.js` 在 `127.0.0.1` 固定端口段（48921–48928，被占用才顺延 / 回退随机端口）起一个本地 HTTP 服务托管 `web/`，再用 `BrowserWindow` 加载 `http://127.0.0.1:<port>/index.html` —— 所以网关的 CORS 预检能通过，且固定来源能让 localStorage / IndexedDB（登录态、资料库、设置）跨次启动持久化。
- 目前只提供 Windows x64 打包脚本（`pack.mjs` 用 PowerShell 的 `Compress-Archive` 打 zip）；macOS / Linux 未打包，理论上把 `web/` 交给 `electron-builder` 即可。

### 桌面端自动更新（Windows，v0.2.0 新增）

- **触发方式**：`我的 → 自动更新` 卡片显示当前版本、「自动更新」开关、手动「检查更新」与「下载并更新」（H5 / 安卓不显示该卡片，桥由 `desktop/preload.js` 注入 `window.medDesktopUpdate`：`getVersion / getAutoUpdate / setAutoUpdate / check / install`）。「自动更新」开关默认开启（保存在 `userData/update-state.json` 的 `autoUpdate`）：开启时每次启动 5 秒后自动检查、运行中每 6 小时再查一次；关闭后不做自动检查，只保留手动检查。在设置里刚开启时会立即检查一次。
- **更新流程**：拉取更新清单 → 发现新版本时弹窗提示（版本 / 大小 / 更新说明）并**同时后台自动下载** zip（任务栏进度条）→ 校验 SHA-256 → PowerShell `Expand-Archive` 解压到系统临时目录 → 弹窗「更新已就绪」确认「稍后重启 / 立即重启」→ 隐藏 PowerShell 脚本等待当前进程退出后用 `robocopy` 覆盖程序目录并启动新版本，自动清理临时文件。选「稍后重启」会把已下载的 `pendingUpdate` 写入 `update-state.json`，下次启动/检查直接复用该安装包再提示重启，不重复下载；手动「检查更新 / 下载并更新」流程同样可用。
- **更新源**（依次尝试）：① 环境变量 `MED_UPDATE_MANIFEST_URL`（自测 / 自建镜像，可逗号分隔多个）；② CloudBase 静态托管 `https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/updates/desktop/latest.json`（把 `dist/desktop/latest.json` 部署到 `updates/desktop/` 即启用，未部署时 404 自动跳过）；③ GitHub Releases 最新发布 API（读取 tag 与 `med-cabin-desktop-win-x64-v<版本>.zip` 附件，无需额外维护清单）。
- **可选国内镜像**：把 zip 与 latest.json 上传到 CloudBase 静态托管（`tcb hosting deploy ./dist/desktop/med-cabin-desktop-win-x64-v0.2.0.zip updates/desktop/med-cabin-desktop-win-x64-v0.2.0.zip -e med-cabin-d4ge2uvfy41e2e806 --verify`，`latest.json` 同理），并在打包时设 `MED_UPDATE_MIRROR_URL=https://med-cabin-d4ge2uvfy41e2e806-1584943889.tcloudbaseapp.com/updates/desktop/med-cabin-desktop-win-x64-v0.2.0.zip` 让清单优先走镜像。
- **发版步骤**：升级版本号（根目录与 `desktop/` 的 `package.json`，并同步 `src/manifest.json`、`src/pages/me/me.vue`、`android/AndroidManifest.xml`、`android/build.ps1` 默认 `-Version`）→ `npm run build:h5` → `cd desktop && npm run pack`（生成 zip + `latest.json`，`latest.json` 含 `version / url / sha256 / size / publishedAt / notes`，可用 `MED_UPDATE_NOTES` 写更新说明）→ 上传 zip 与 `latest.json` 到 GitHub Release（tag `v<版本>`）→ **必须同时上传 CloudBase 国内镜像（桌面 zip 到 `updates/desktop/`，Android APK 到 `updates/android/`，并在 `updates/desktop/latest.json` 写入 `androidUrl/androidMirrorUrl/androidSha256/androidSize`）并部署镜像优先清单**：`tcb hosting deploy ./dist/desktop/med-cabin-desktop-win-x64-v<版本>.zip updates/desktop/med-cabin-desktop-win-x64-v<版本>.zip -e med-cabin-d4ge2uvfy41e2e806 --verify`，再部署 `updates/desktop/latest.json`，其中 `url` = CloudBase 镜像 zip、`mirrorUrl` = GitHub Release zip（v0.4.0 曾因漏传镜像 + 清单指向 GitHub 导致桌面端下载更新失败，2027-01-01 已补传修复；后续发版勿漏）。
- **限制**：程序需放在有写入权限的目录（如解压到用户目录）；更新期间请勿移动程序目录；暂不支持 macOS / Linux；不自动回退旧版本（离线验证可用 `MED_UPDATE_MANIFEST_URL` 指向本地清单，`MED_UPDATE_CURRENT_VERSION` 覆盖当前版本号，`MED_UPDATE_DISABLE_AUTO=1` 关闭启动自动检查）。

### 打包安卓端（Android WebView 壳，无需 Gradle）

```powershell
npm run build:h5                # 先生成 dist/build/h5
pwsh -File android/build.ps1    # 可加 -Version 0.2.0
```

- 依赖（二选一）：设置 `JAVA_HOME`（JDK 17）与 `ANDROID_HOME`（含 `build-tools\34.0.0` 和任一 `platforms\android-3x`）；或把它们放到**仓库父目录**的 `.toolchain\jdk17\jdk-17.x\` 与 `.toolchain\android-sdk\`（脚本会自动找）。
- 脚本流程：`aapt2 compile` → `aapt2 link` → `javac` → `d8` 生成 `classes.dex` → 用 .NET `ZipArchive` 把 `assets/www/`（H5 产物）与 `classes.dex` 打进 APK → `zipalign` → `apksigner sign`（缺省用 `android/keystore/debug.keystore`，不存在会自动用 keytool 生成，密码 `android`，**该证书不入库**）→ `apksigner verify` → `aapt2 dump badging`。
- **正式签名（可选，v0.2.0 支持）**：默认 debug 证书只适合 GitHub Release 分发；正式上架前先生成并妥善保管自己的证书（`android/keystore/` 已 gitignore，不会入库）：
  ```powershell
  keytool -genkeypair -keystore android/keystore/release.jks -alias medcabin -keyalg RSA -keysize 2048 -validity 10000
  powershell -File android/build.ps1 -Version 0.2.0 -Keystore android/keystore/release.jks -StorePass <密钥库密码> -KeyAlias medcabin -KeyPass <密钥密码>
  ```
  也可用环境变量 `MED_ANDROID_KEYSTORE` / `MED_ANDROID_STORE_PASS` / `MED_ANDROID_KEY_ALIAS` / `MED_ANDROID_KEY_PASS`；脚本结束会 `apksigner verify --print-certs` 打印证书信息。注意：更换签名证书后已安装的旧版本无法覆盖安装；证书或密码丢失将无法给已安装用户升级。
- 两个 Windows 坑（脚本已绕过）：① `aapt2` 打不开带中文的路径 → 所有编译都在 `%TEMP%\medcabin-android-build`（纯英文）里做；② `aapt2 link -A` 在 Windows 上写出的 zip 条目名是 `assets\www\...`（反斜杠），Android 读不到 → assets 改由 `ZipArchive` 以正斜杠写入。
- 安卓端通过 `WebViewClient.shouldInterceptRequest` 把 `https://localhost/*` 映射到 `assets/www/*`（系统 WebView 的 `file://` 同样有 Origin 问题，所以用 https 伪源）；支持返回键后退、文件选择器（`onShowFileChooser`）、站外链接跳系统浏览器。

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

1. **AI 模型**（`我的 → API 设置 → AI 模型设置`）——页面会按当前服务商显示「配置方法」分步指引，并在下方提供服务商控制台地址一键复制；三种用法任选其一：
   - **自己的 API Key**：服务商选火山方舟（默认 `doubao-seed-evolving`）/ 智谱 / DeepSeek / 自定义（OpenAI 兼容 Base URL），填入自己的 API Key（只保存在本机）→ 点「保存」「测试连接」。
   - **云端代理（已下线，2027-01-01 起不可用）**：设置页不再提供「云端代理」开关与代理口令输入，旧配置的 `cloudProxy` / `proxyToken` 启动时自动清零并被忽略。请填写自己的 API Key 直连（火山方舟 / DeepSeek / 智谱），或游客模式选择智谱免费模型且 API Key 留空使用作者提供的云端免费通道（`medAi` `guestFree`）。
   - **游客模式 · 智谱免费通道（免注册、免填 Key）**：未登录账号（游客模式）时，服务商选「智谱 BigModel」、模型选免费模型（`GLM-4.7-Flash` / `GLM-4.6V-Flash`）且 API Key 留空 → 自动使用作者提供的云端智谱免费额度：客户端只发送 `guestFree:true` + 模型名，**不携带任何密钥**；云函数 `medAi` 仅允许这两个免费模型（单实例 40 次/分钟基础限流），使用云函数环境变量 `ZHIPU_API_KEY` 代调，密钥只存云端，不写进客户端代码 / 仓库 / 安装包 / 界面。填入自己的 API Key 保存后优先用自己的 Key 直连；登录账号后不启用游客通道。若云端未配置 `ZHIPU_API_KEY` 或额度用尽，会提示暂不可用并引导填写自己的 Key。
     - **运维配置（不随客户端分发）**：把智谱 Key 写入本机 `cloudfunctions/medAi/secrets.local.json` 的 `ZHIPU_API_KEY` 字段，并同步到 gitignored 的 `cloudfunctions/medAi/cloudbaserc.json` 的 `functions[0].envVariables.ZHIPU_API_KEY`（保留 `ARK_API_KEY` / `PROXY_PASSCODE`），再 `tcb fn deploy medAi --cwd cloudfunctions/medAi --dir cloudfunctions/medAi -e med-cabin-d4ge2uvfy41e2e806 --force`；可用 `tcb fn invoke medAi --params '{"action":"ping"}'` 查看 `guestFree:true`。
2. **云端接入**（普通用户无需操作）
   - 环境 ID `med-cabin-d4ge2uvfy41e2e806`、网关 `https://med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com` 与 **Publishable Key** 已内置在 Release 的安装包 / 线上网页里，设置页不再显示「云端接入」卡片。
   - **自行从源码构建时**：把 `VITE_MED_CLOUDBASE_KEY=<Publishable Key>` 写入不提交的 `.env.production.local` 再 `npm run build:h5`（CloudBase 控制台 → 身份认证 → API Key 管理 → 创建 Publishable Key，匿名、可在客户端使用）；若未设置该变量，设置页会自动出现「云端接入」卡片供手动填入。
   - **云端匿名访问策略**：本环境是 PostgreSQL 版 CloudBase，匿名调用云函数默认被网关 OPA 策略拒绝（403 `ACCESS_DENIED`）。已在云端写入最小策略，源文件见 `deploy/cloudbase-policy.rego`：放通匿名访问 `/v1/functions/medImport`（只读接口与作者反馈写入）、`/v1/functions/medAi`（仅游客免费通道 `guestFree`，仅允许智谱免费模型并有基础限流；云端代理口令校验已下线，非 `guestFree` 请求一律返回 `PROXY_DISABLED`）、以及 `/v1/storages/object/…` 读共享页图；**不放通** `medReminders` 等其他函数。应用：`tcb gateway policy set -f deploy/cloudbase-policy.rego -e med-cabin-d4ge2uvfy41e2e806 --yes`；撤销：`tcb gateway policy reset -e med-cabin-d4ge2uvfy41e2e806 --yes`。
   - **页图匿名只读 RLS**：`storage.objects` 新增策略 `pages_select_shared_anon`（`TO anon` 的 `SELECT`，仅限 `bucket_id='default' AND owner_id='' AND name LIKE 'pages/%' AND right(name,4)='.jpg'`），没有它匿名 GET 页图会 404。
3. **期刊指标**（可选）：`API 设置 → 期刊指标（EasyScholar）` 填自己的 SecretKey；不填则使用云端共享密钥。

---

## 账号与同步（v0.3.0 新增：游客模式 + 邮箱验证码正式账号）

### 两种模式

- **游客模式（默认）**：不登录直接使用，资料库、问答历史、刷题战绩/错题/收藏、每日笔记、设置等只保存在本机；首屏不加载 CloudBase Auth SDK。游客数据不会上传云端。
- **正式账号（邮箱验证码免密码）**：`我的 → API 设置 → 账号与同步` 输入邮箱 → 点「发送验证码」→ 填入邮箱收到的验证码 → 点「登录 / 注册」。首次登录的邮箱会自动创建账号，不需要设置密码；网页 / 电脑 / 安卓登录同一邮箱即共用同一 CloudBase UID。登录成功会自动把本机游客数据合并上云并拉取该账号在其它端的记录；之后本地数据变化 2.5 秒防抖自动上传、启动时自动拉取合并，也可点「立即同步」；「退出登录」回到游客模式，本机数据保留。

### 同步范围与合并规则

| 模块 | 内容 | 合并规则 |
|---|---|---|
| `docs` + `doc:<id>` | 资料元数据 + 解析出的文字片段（片段用 fflate gzip + base64 存压缩块） | 资料按 id 并集（同 id 本地优先）；删除资料记墓碑（`med_sync_tombstones_v1`），墓碑时间 ≥ 资料创建时间则删除并移除云端 `doc:<id>` 行 |
| `qa` | 问答历史（最多 60 条） | 按 id 并集保留较新、按创建时间升序；「清空问答记录」写 `qaClearedAt` 墓碑过滤旧记录 |
| `quiz_wrong` / `quiz_fav` | 错题本（≤200）/ 收藏题（≤300） | 按题干 question 并集保留 createdAt 较新；本地删除经上次同步快照对比写入墓碑 |
| `quiz_stats` | 刷题战绩 | 各计数取最大值、打卡日期并集（最多 365 天） |
| `study_progress` | 学习记录（要点收藏/掌握、间隔复习卡片与设置、病例/技能成绩、学习活动、考试目标；与小程序端同组 12 个本机键同格式） | 要点快照 updatedAt 较新胜（相同取并集）；复习卡片逐 key 较新胜 + removed 墓碑 + clearedAt；病例/技能按 id 较新胜 + 删除墓碑；活动按日逐指标取最大值；目标按 updatedAt 较新胜；远端不存在且本机为空时不上传空模块 |
| `journal` | 每日笔记 | 按日期并集，同一天保留更长文本 |
| `feedback` | 本地问答反馈 / 纠正记忆 | 按 id 并集取 `updatedAt` 较新 |
| `settings` | **仅非敏感设置**：provider / model / homeModules / moduleOrder / updatedAt | 取 updatedAt 较新一侧；写入本机时保留本机 apiKey / keys / proxyToken / cloudProxy / baseUrl |

**普通同步模块绝不同步**：API Key、密钥表 `keys`、旧云端代理口令字段 `proxyToken`（功能已下线，仅保留兼容）、EasyScholar SecretKey、云端接入密钥、资料原文件（PDF/图片）、页图/预生成题库等缓存、实验日程与计时状态。这些字段不会出现在上面的同步快照与云端记录中（有单测断言）。

**多端自动拉取（2027-01-01 新增）**：登录后 APP 三端每 45 秒轻量查询 `user_sync` 的 `module + updated_at` 签名（只取小字段，不拉取大片段），并在窗口聚焦 / 页面重新可见 / 网络恢复 / App 切回前台时立即检查（5 秒节流）；只有云端签名与上次同步不一致才执行完整拉取合并，合并写回本机后将 `remoteSig` 存入 `med_sync_state_v1`，避免自己上传引起的 `updated_at` 变化触发重复拉取；远端数据写回后通过 `uni.$emit('med-sync-remote-applied')` 通知知识库 / 实验 / 文献速递 / 我的 / 刷题页面刷新。

**学习记录 `study_progress`（2027-01-01 新增，四端同步）**：APP 三端（H5 / 桌面 / 安卓）已接入；本机沿用与小程序端完全相同的 12 个存储键（`med_point_favs_v1`、`med_point_mastered_v1`、`med_study_sync_meta_v1`、`med_review_cards_v1`、`med_review_settings_v1`、`med_review_meta_v1`、`med_case_records_v1`、`med_case_sync_meta_v1`、`med_skill_records_v1`、`med_skill_sync_meta_v1`、`med_study_activity_v1`、`med_study_goals_v1`），拉取/合并/写回与 `medSync` 服务端白名单格式一致并丢弃任何密钥/未知字段。APP 端刷题作答（`quiz`）与每局结算（`quizRound`）写入每日学习活动，自动进入 `study_progress.activity` 并同步；要点收藏/掌握、间隔复习、病例/技能成绩、学习活动与考试目标由小程序端产生并同步到 APP，APP「我的 → 学习记录（四端同步）」只读展示统计与考试目标；APP 暂未提供这些学习工具编辑 UI，后续新增工具可直接读写同组本机键参与四端同步。

**API 配置加密同步（同步密码端到端加密）**：AI 服务商 / 模型 / Base URL / API Key / 多服务商 `keys` / EasyScholar SecretKey（`api_creds` 载荷仍保留旧 `cloudProxy` / `proxyToken` 字段以兼容旧版，新配置恒为 false/空）走独立的 `api_creds` 模块——上传前在本机用用户设置的「同步密码」经 PBKDF2-SHA256（120,000 次迭代 + 随机 16 字节 salt）派生 AES-256-GCM 密钥加密，云端只保存 `{ v, alg, kdf, iter, salt, iv, ct, updatedAt }` 密文，不保存明文，详见下文「API 配置加密同步」。

### API 配置加密同步（API 配置跨设备自动恢复）

- **首次在一台设备设置一次**：登录账号后，在「我的 → API 设置 → 账号与同步 → API 配置加密同步」。若本机已有 API 配置而云端还没有，会提示设置「同步密码」（至少 6 位）；设置后自动把本机 API 配置加密上传。
- **其它设备（换机 / 重装安卓 APP）**：登录同一邮箱后，该区块显示「云端已有加密的 API 配置」，输入一次同步密码即解密恢复到本机并记住派生密钥（按账号 UID 隔离存在本机 `med_sync_creds_key_v1`，不保存同步密码原文）；之后每次登录 / 启动自动拉取合并，无需再次输入，也无需重新配置 API Key。
- **自动同步**：本机保存 API 配置（AI 模型保存、EasyScholar 保存 / 清除）后 2.5 秒防抖自动加密上传；启动、登录、手动「立即同步」时先拉取云端密文，远端较新则先解密写回本机设置再参与其余合并；时间戳较新的一侧胜出（首次无同步记录时用 `settings.updatedAt` 对比，避免旧游客配置覆盖云端新配置）；本机清空全部 API 配置会加密上传空快照，让其它设备登录后同步清空。
- **修改 / 忘记同步密码**：已解锁状态可点「修改同步密码」（新 salt 重新加密覆盖云端，其它设备需输入新密码解锁）；忘记密码可在解锁界面点「忘记密码？」，用本机当前 API 配置 + 新密码重置覆盖云端（本机未配置 API Key 时会先警告将清空云端配置）。
- **安全边界**：同步密码不通过网络发送、不落盘，只在本机用于派生密钥；云端 PG（即使有 RLS 仅本人可读写）与开发者都只看到密文；传输走 HTTPS，应用层再叠加 AES-256-GCM 认证加密；普通同步模块 `settings` 仍只含 provider / model / homeModules / moduleOrder / updatedAt，不含任何密钥；本机设置仍按原方式在本地保存 API 配置以便离线使用。实现见 `src/services/cred-crypto.js`、`sync-core.js`（`collectSecrets` / `hashSecrets` / `decideCredsAction`）与 `sync.js`（`setupCreds` / `unlockCreds` / `reconcileCreds`）。

### 云端配置（重建环境时执行）

1. 开启邮箱登录并启用 email provider（本环境已完成）：

   ```bash
   npx --yes --package @cloudbase/cli@3.10.1 tcb env login set -e med-cabin-d4ge2uvfy41e2e806 --email-login true
   npx --yes --package @cloudbase/cli@3.10.1 tcb api tcb ModifyProvider --body '{"EnvId":"med-cabin-d4ge2uvfy41e2e806","Id":"email","On":"TRUE","EmailConfig":{"On":"TRUE","SmtpConfig":{}}}'
   ```

   `EmailConfig.On: TRUE` 走腾讯云内置邮件通道；如内置通道不可用，可改为自定义 SMTP（`EmailConfig.On: FALSE` + `SmtpConfig` 账号/授权码/服务器）。

2. 创建同步表与 RLS（`deploy/user-sync.sql`，`tcb db execute` 一次只能执行一条语句，需逐条执行；表结构 `(user_id, module, data jsonb, updated_at)`，主键 `(user_id, module)`；`authenticated` 角色按 `user_id = auth.uid()` 只能读写自己的行，`anon` 无权限）。当前环境已建好并验证：匿名 GET 返回 401，伪造 `user_id` 写入被 RLS 403 拒绝。
   小程序四端绑定还依赖 `deploy/user-sync-pairing.sql` 中的三张辅助表（当前环境已建好）：`sync_pair_codes`（一次性 6 位绑定码，`authenticated` 只能按 `user_id = auth.uid()` 读写自己的码，10 分钟过期）、`sync_bindings`（微信 openid ↔ 账号 UID，仅云函数 service_role 读写）、`sync_stage`（大于 400KB 的资料片段分片暂存，仅 service_role 读写）。云函数 `cloudfunctions/medSync` 负责兑换绑定码与代读写 `user_sync`，详见该目录 README。
3. 客户端无需新增云函数或网关策略：登录后的 `access_token` 直接访问 `/v1/rdb/rest/user_sync`（PostgREST 风格，`Authorization: Bearer <access_token>`）；未登录 / 游客仍只走原来的匿名放通接口。

### 小程序绑定（v0.4.0 新增）

1. 在 APP（网页 / 桌面 / 安卓任一端）用邮箱验证码登录：`我的 → API 设置 → 账号与同步` → 点「**生成小程序绑定码**」，页面显示 6 位大写字母数字码（如 `K7M2QX`），10 分钟内有效；再次点击「重新生成」会作废旧码。
2. 打开微信小程序 `我的资料库`，点顶部云同步条右侧「同步」→「绑定邮箱账号（四端同步）」，输入 6 位码确定；绑定成功后云条显示「四端同步 · 已绑定 邮箱」与上次同步时间。
3. 绑定后的同步规则与 APP 三端一致：资料元数据 + 文字片段双向合并；小程序本地新增的资料上传到 `user_sync` 的 `docs` / `doc:<id>` 模块，APP 三端上传的资料也会在小程序下次进入资料库（或手动点同步）时拉取并保存到本机片段文件；删除资料会在 `docs.deleted` 写墓碑并删除云端 `doc:<id>`，四端同步移除。
4. 边界：APP / 网页 / 安卓上传的资料在其它端**只有元数据与文字片段**，原文件不跨端（原文件只留在上传设备）；小程序以前通过微信云存储上传过原文件的资料，若记录里有 `cloudPath`，小程序换设备时会尝试从云存储恢复原文件。APP 端上传的资料在小程序恢复后没有原文件路径，但本地检索仍可用文字片段。
5. 解绑：小程序云同步条「同步」→「解绑邮箱账号」，只解除小程序与该账号的绑定，本机已下载资料保留，云端数据不动；同一账号重新生成绑定码可绑定到新设备。若小程序原本未绑定邮箱账号，云条菜单仍是旧版微信云端备份（上传 / 恢复全部资料到微信云开发）。

> **P1 四端同步扩展（2027-01-01，QoderCN）**：绑定后小程序与 APP 三端的同步范围扩展至 `quiz_wrong` / `quiz_fav` / `quiz_stats` / `journal`（错题本、我的收藏、刷题战绩、每日笔记），与 APP `src/services/sync-core.js` 同名同格式的合并/墓碑规则；`medSync` 需部署新版（已放行这四个模块并支持 `putModulePart` 分片）；`qa` / `feedback` / `settings` / `api_creds` 仍仅 APP 三端同步。

### 安全与边界

- 账号密码/验证码由 CloudBase Auth 管理，客户端不保存密码；会话由 `@cloudbase/js-sdk` 保存在本机（`credentials_<envId>` 等键），退出登录即 `signOut` 并清除同步状态。
- 同步是「拉取 → 合并 → 写回本地 → 上传差异」，不是实时逐条同步；同一账号多端同时离线编辑同一条目可能后写入者覆盖部分内容（并集类数据不受影响）。
- 首次登录会把**本机游客数据**合并到该账号；如果在公共设备登录过，退出登录不会清空本机数据（保留为游客数据），请注意。
- 邮箱验证码依赖云端邮件通道送达率；收不到时先查垃圾箱，必要时更换发信通道/自定义 SMTP。

---

## 与云端 / 小程序端的关系

- 云函数 `medImport` 支持的 action：`kbSearch`、`renderPage`、`bankSample`、`quizFetch`、`journalRank`、`oaSearch`、`oaFetchPdf`、`oaFullText`、`oaCleanup`、`parse`、`render`、`merge`、`cleanup`、`feedback`、`ping`。
- 云函数 `medAi` 支持的 action：`ping`、`chat`；**云端代理已下线**，`chat` 仅接受游客免费通道 `guestFree:true`（仅智谱免费模型 `glm-4.7-flash` / `glm-4.6v-flash`，服务端限流），非 `guestFree` 请求一律返回 `PROXY_DISABLED`；API Key 保存在云函数环境变量中，不进入客户端代码、也不返回客户端。
- 云端存储桶 `default`：`pages/<pageSet>/p<N>.jpg`（教材页图）、`packs/<docId>.pack`（教材压缩包）、`kb/`（知识库索引）、`feedback/<YYYYMMDD>/<时间戳>-<id>.json`（用户「反馈给作者」的记录，仅服务端可写，匿名读被 RLS 拦截）等。
- 「我的资料库」原文件存在本机（H5 为内存 + IndexedDB，前缀 `medwx:` 的 localStorage 存元数据），不上传云端，与小程序端数据不互通；登录账号后会把资料元数据与解析出的文字片段同步到自己的云端同步空间（网页/电脑/安卓三端互通，不含原文件）。云端教材、预生成题库、期刊指标两边共享。

---

## 已知限制 / 后续待办

- **资料文件选择**：`services/library.js` 的 `pickFile()` 走 H5 的 `uni.chooseFile`；安卓 WebView 壳的 `MainActivity` 已实现 `onShowFileChooser` / `onActivityResult` 文件选择回调（待真机验证）；若自行用 HBuilderX 原生打包（`npm run build:app`），需接入 `plus.io` 原生文件选择器。
- **AI 问答有两种方式**：① 填自己的模型 API Key（直连火山方舟 / 智谱 / DeepSeek / 自定义接口）；② 游客模式选择智谱免费模型（`GLM-4.7-Flash` / `GLM-4.6V-Flash`）且 API Key 留空，使用作者提供的云端免费额度（`medAi` `guestFree`）。未配置时会在问答页、文献页顶部提示并给出「去设置」入口。**「云端代理」（统一代理口令）功能已下线**，旧 `cloudProxy` / `proxyToken` 配置启动自动清理并被忽略。
- **`wx.cloud.extend.AI` 免 Key 通道（成长计划）仅微信小程序可用**：APP 端设置页不列出该服务商，AI 配置为自备 API Key 直连或游客模式智谱免费通道；旧版本存下的成长计划 / 云端代理设置会在启动时自动迁移为「火山方舟（豆包）+ `doubao-seed-evolving`」并关闭、清空旧代理字段与口令。
- **游客模式 · 智谱免费通道的边界**：仅对「未登录账号」+「服务商智谱」+「免费模型 GLM-4.7-Flash / GLM-4.6V-Flash」+「本机 API Key 留空」生效；智谱服务商的可见模型只有这两个免费模型，自填其他模型 ID 不会走免费通道；免费额度受智谱账号限流（常见 429/1305 访问量过大）与云函数单实例 40 次/分钟限流约束，额度用尽会提示稍后再试或填写自己的 Key；登录更早的版本不会使用该通道。
- **游客数据仅本机 / 账号同步边界**：游客模式数据只存本机；登录邮箱账号后仅同步「资料库元数据+文字片段、问答历史、错题/收藏/战绩、每日笔记、反馈记录、非敏感设置」，不含资料原文件与任何密钥；同步为启动/手动/写入后 2.5 秒防抖触发的批量合并，不是实时逐条同步；多端同时离线修改同一设置项或同一天笔记时以后合并/较长文本为准；暂无账号注销/换绑邮箱界面（需在 CloudBase 控制台处理）。
- **网页版匿名调用云函数**：为使网页免登录可用，网关 OPA 对匿名放通了 `medImport`（只读接口 + 反馈写入）与共享页图读取，意味着拿到网页地址的人也能查教材知识库 / 题库 / 期刊指标；`medAi` 虽放通网关匿名访问，但仅允许游客免费通道（`guestFree`，仅智谱免费模型 + 服务端限流），云端代理（代理口令）已下线，非 `guestFree` 请求一律拒绝。如需收紧，执行 `tcb gateway policy reset` 撤销并改用登录态。
- **问答反馈的边界**：AI 反馈（👍/👎 + 纠正说明）保存在本机 `med_feedback_v1`，只对词元匹配的相似问题生效，作为 prompt 里的「纠正记忆」提醒模型；它不能替代检索到的原文依据（资料片段不足时模型仍不会编造）。作者反馈写入云端 `feedback/<日期>/`，目前需在 CloudBase 控制台 / CLI 查看，APP 内未做作者后台。
- **桌面端 / 安卓端都是「壳 + 同一套 H5」**：界面与能力与网页版完全一致；桌面端只打包了 Windows x64 便携版（无安装器、未做代码签名，SmartScreen 会提示；v0.2.0 起支持应用内自动更新，见上文）；安卓端构建脚本默认用 debug 证书签名（可安装，但不适合直接上架应用商店），v0.2.0 起可用 `-Keystore` 传入正式证书；**v0.2.0 Release 的 APK 已用正式签名证书签名**（证书 SHA-256 指纹 `57:B5:1C:4F:…:B7:96`，证书与密码只保存在本机不入库），此前 debug 签名版需卸载后重装；**v0.2.0 起所有版本 APK 均使用同一正式签名证书、同一包名 `com.medcabin.app` 且 versionCode 递增（200 → 300 → 301 → 302 → 400）**，因此从 v0.2.0 / v0.3.x 升级可直接覆盖安装（无需卸载、本机数据保留），仅从 v0.1.x（debug 签名，证书指纹 `43:86:…`）升级到正式签名版需卸载一次；**尚未在真机 / 模拟器上实测**（构建环境无 Android 设备，仅验证了 APK 结构、签名、资源与静态资源条目）。
- **安卓端权限**：只申请了 `INTERNET` 与 `ACCESS_NETWORK_STATE`；不读本地存储、不申请相机 / 麦克风。
- **iOS 未打包**：需要 macOS + Xcode（或 HBuilderX 云打包），且上架 App Store 需要 Apple 开发者账号（$99/年）与备案；当前只交付 Windows 桌面端 + Android APK + H5。
- **上架应用商店的资质**：国内安卓商店上架一般需要企业主体、软件著作权、ICP 备案等，个人开发者可先用 GitHub Release 分发；当前版本未做隐私政策弹窗（上架前需补）。

---

## 第三方与许可

本项目代码采用 MIT 许可（见 `LICENSE`）。内嵌与依赖的第三方组件、外部服务见 `THIRD_PARTY_NOTICES.md`。

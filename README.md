# StudyFlow AI · 智学伴

> 面向大学生的极简多端 AI 学习闭环助手
> 2026 TRAE AI 全国大学生创造力大赛 · 学习科研赛道 参赛作品

StudyFlow AI 把“选学科 → 定进度 → 摸底诊断 → 定制课表 → 错题复盘 → 课堂吸收 → 手写考测”串成一条不断反哺掌握度的闭环，并同时提供浏览器、PWA 主屏幕与 Windows 桌面客户端三种形态。全部架构、代码、调试与打包均在 TRAE CN 中从 0 到 1 完成。

---

## 一、核心学习闭环（7 步全景）

```text
选择学科（金融学 / 高等数学 / 英语）
        ↓
填写本科 / 研究生年级 + 在大纲中勾选当前已学章节
        ↓
定向摸底（只对已学范围出 5 题）→ 生成个人知识点掌握度画像
        ↓
定制专属课表（修补已学薄弱点 + 顺延推进未学新章节）→ 每日打卡记录学习节奏，配合针对性练习实时更新五态掌握度
        ↓
错题试卷识图分析（Qwen-VL / 演示批改）→ 自动扣减对应知识点掌握度
        ↓
课堂字幕 / 讲义 / 视频文本 → 核心大纲 + 公式速查卡 + 高频考点
        ↓
出题考考我（3 档难度）→ 平板触屏笔手写推导 → 逐行批改 → 掌握度再次联动
        ↓
Supabase 跨端同步 / 离线 .studyflow.json 备份迁移 → 电脑排课、平板批改无缝衔接
```

| 模块 | 功能 | 关键能力 |
| --- | --- | --- |
| 模块 1 | 极简应用骨架与双模型配置 | 桌面侧栏 / 平板分栏 / 手机底部导航；游客模式、本地多账号与独立 7 天示例学习档案；DeepSeek 与 Qwen-VL 独立配置与连通性测试 |
| 模块 2 | 三大学科大纲与定向摸底 | 内置金融学 8 章、高等数学 9 章、英语 CET-4 / CET-6 / IELTS 13 个章节组；强制本 / 研年级；知识点级“老师今天讲到这里”；5 题摸底生成掌握度画像 |
| 模块 3 | 动态排课与学习概览 | 五态无约分掌握度模型与个人知识掌握地图；考试倒计时、星期差异时长、15 分钟快刷与任务顺延；打卡记录学习节奏，真实作答驱动掌握度更新；到期复习零额度 |
| 模块 4 | 错题试卷分析与课堂总结 | 错题图片走 Qwen-VL 识图（未配置 Key 时自动走高保真演示批改）；6 大错因手改确认与针对错因再练；字幕 / 讲义提炼公式速查卡与高频考点；B 站官方播放器边看边记 |
| 模块 5 | 出题考考我与触屏笔批改 | 跨题学习特征摘要与 AI 老师三层引导（提示我 / 引导我 / 讲给我听）；原生 Canvas 触屏笔防误触画板与逐行批改；争议题纠错撤分、防打断草稿恢复与专注答题护眼纸底 |
| 模块 6 | Supabase 云端账号与跨端同步 | 内置官方邮箱云同步；单表 JSONB 脱敏快照；登录拉取 + 1.5 秒防抖自动推送 + 立即同步；`.studyflow.json` 离线备份迁移；公共代理失败自动回滚额度 |
| 模块 7 | 多端形态与参赛交付 | PWA 主屏幕安装与离线 App Shell；Electron 桌面客户端与 Windows NSIS 安装包；极简品牌素材与全套合规文档 |

### B 站网课边看边记（V1.2.4 增量）

- 课堂总结页支持粘贴 B 站完整链接、App 分享文案或纯 BV 号，直接嵌入 B 站官方 16:9 播放器，支持分 P 切换、时间点笔记标记与定位播放，并提供“在浏览器打开原视频”兜底按钮。
- 知识掌握地图详情抽屉、每日课表任务卡、错题卡与考考我答错解析均提供“看对应 B 站讲解”精准推荐，优先命中自己存过的同章节视频，其次直达 B 站站内检索。
- 全部推荐只使用 B 站官方外链与站内检索，不爬取音视频流 / 字幕接口、不编造 BV 号、不引入任何视频下载依赖，且不消耗 AI 额度。

---

## 二、评委 3 分钟免登录体验路线（零门槛）

**直接打开线上体验地址**：<https://studyflow-ai-9k4.pages.dev> （Cloudflare Pages，公共免费真 AI 通道已开启，路演 / 评委暗号可无限畅用；也可本地 `npm run dev` 运行）。

无需配置任何 API Key，也无需注册 Supabase，打开即进入游客体验模式：

1. **学习概览**（默认首页）：直接进入预置的 7 天示例学习档案，看到五态掌握地图、薄弱知识点、错题、课堂公式卡与今日课表，公式均以 KaTeX 真实渲染；顶部横幅可一键重置示例状态，创建自己的学习账号后从零开始，两套数据互不干扰。
2. **学科与摸底**：选择高等数学 → 选择本科大二 → 把进度勾选到“不定积分” → 生成 5 题定向摸底 → 提交后立即得到掌握度画像与逐题解析。
3. **每日课表**：调整天数与每日时长，一键生成兼顾薄弱点复盘与新课推进的课表，点击任务可打卡记录进度（掌握度严格由真实作答证据派生，不因打卡虚增）。
4. **错题与课堂总结**：加载示例错题图体验识图分析与错因诊断；粘贴一段课堂讲义文本，一键提炼大纲与公式速查卡，并可直接“根据本节讲义出 3 道巩固题”。课堂总结页还可粘贴 B 站链接嵌入官方播放器，边看边记时间点笔记。
5. **出题考考我**：生成一组题，用鼠标或触屏笔在画板上手写推导，导出手写图后获得逐行批改与得分；对可疑题目可展开“对本题有疑问 / 纠错”，标记争议后该次作答立即从掌握度与复习排期中排除。
6. **设置与模型配置**：查看双模型配置项、视觉演示模式说明与多端安装入口；未填 Key 时所有 AI 能力自动走高质量本地演示，公共免费通道每次调用前都会提示剩余额度，失败不扣减。

> 若想体验真实大模型能力，可在“设置与模型配置”中填入自己的 DeepSeek API Key（文本任务）与阿里云百炼 Qwen-VL API Key（识图与手写批改）。

---

## 三、本地开发与构建

环境要求：Node.js 20 及以上。

```bash
npm install          # 安装依赖
npm run dev          # 启动开发服务器（默认 http://localhost:5173）
npm run build        # 类型检查 + 生产构建（tsc -b && vite build）
npm run preview      # 预览生产构建
npm run lint         # oxlint 静态检查（当前 0 error、0 warning）
```

### 桌面端与安装包

```bash
npm run electron:dev         # 启动 Vite 开发服并打开 Electron 桌面预览
npm run electron:build:dir   # 构建并生成免安装目录（release/win-unpacked）
npm run electron:build:win   # 构建 Windows NSIS 安装包（release/StudyFlow-AI-Setup-1.0.0.exe）
npm run icons                # 重新生成多端 PNG 图标（public/icon-*.png、build/icon.png）
```

国内网络拉取 Electron 二进制较慢时，可临时指定镜像：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
```

`release/` 与 `dist-electron/` 已加入 `.gitignore`，安装包不会进入 Git 仓库。

---

## 四、云端同步与环境变量

**在线版（studyflow-ai-9k4.pages.dev）与 Windows 桌面安装包均已内置官方免费云同步服务**：进入“设置与模型配置 → 云端账号与跨端同步”，直接输入**邮箱 + 密码**注册 / 登录，即可在电脑、平板、手机之间自动同步学习进度、掌握度画像、课表与错题，无需任何配置。免登录游客模式与离线 `.studyflow.json` 备份迁移仍然可用。

如果你要换成自己搭建的 Supabase 项目（可选，属于高级用法）：

1. 复制 `.env.example` 为 `.env.local`，填入自己的 Supabase 项目信息后重新构建：

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

2. 在 Supabase 控制台的 SQL Editor 执行 `docs/supabase_schema.sql`，创建 `public.user_study_snapshots` 单表快照与 RLS 策略。
3. 也可不改环境变量，直接在设置页云端卡片的“高级选项：切换自定义 Supabase 服务器”中填写 Project URL 与 Anon Key（仅保存在本机，可随时恢复内置官方服务）。
4. 未配置任何云端服务时，全站零报错降级为仅本地模式，游客模式与全部功能不受影响。

---

## 五、安全与合规声明

- **API Key 只在本机**：DeepSeek 与 Qwen-VL 的 API Key 经轻量加密后保存在本机 LocalStorage，随账号隔离。
- **绝不上云**：上传 Supabase 或导出 `.studyflow.json` 前会执行强制脱敏，物理剥离 `encryptedApiKey`；从云端或文件恢复时 100% 保留本机已有加密 Key，绝不被空值覆盖。
- **零硬编码**：源码、配置与 Git 历史中不含任何真实 API Key、Supabase 凭据。
- **零外部知识库**：不引入 `pdfjs-dist`、本地大模型或重型 Python 依赖，仅内置三大学科结构化大纲。
- **数据本地优先**：账号档案与学习数据存于 LocalStorage，错题原图存于 IndexedDB，零后端即可完整运行。
- **公共额度透明**：服务端代理在上游异常、超时或空回复时自动回滚计数，失败不扣免费体验额度；前端在调用前展示剩余次数，额度用尽时仍可免费复盘历史错题与练习。
- **B 站合规联动**：仅嵌入 B 站官方外链播放器与站内检索直达链接，不抓取音视频流 / 字幕接口、不绕过登录态与防盗链、不编造 BV 号，也不引入任何视频下载或解析依赖。

---

## 六、目录结构

```text
electron/              Electron 主进程与预加载脚本（CommonJS）
scripts/               图标生成与 Electron 开发启动脚本
public/                PWA manifest、Service Worker、Logo、多端图标、学科插画
src/components/        通用组件与布局（导航、账号切换、手写画板、公式渲染、B 站网课推荐）
src/data/              内置学科大纲、默认配置、各模块演示题库与 B 站口碑网课快搜库
src/lib/               存储、加密、快照脱敏、图像压缩、PWA、排课诊断算法与 B 站链接解析
src/pages/             学习概览、学科摸底、每日课表、错题与课堂总结、出题考考我、设置
src/services/          统一 AI 调用层（aiClient）与云端同步服务（cloudSync）
src/store/             AppContext 全局状态与云同步状态机
src/types/             核心数据契约（study.ts）与全局类型声明
docs/                  Supabase SQL、协作任务单与阶段报告、关键截图
```

---

## 七、开源协议与素材说明

| 资源 | 协议 / 来源 |
| --- | --- |
| React、React DOM、React Router | MIT |
| Vite、Tailwind CSS、KaTeX、Supabase JS、Electron、electron-builder | MIT |
| lucide-react 图标 | ISC |
| idb | ISC |
| 品牌 Logo、学科封面与空状态插画 | 由 Nano Banana（Google AI 生图模型）定制生成，经本机轻量压缩后接入（`public/` 内 PNG / JPG）；**仅用作视觉装饰，未用于拼装任何可交互 UI** |
| DeepSeek / 阿里云百炼 Qwen-VL / Supabase | 用户自带账号与 API Key，遵循各自服务条款 |

完整依赖清单、素材授权与逐阶段开发记录见 `PROJECT_NOTES.md`。

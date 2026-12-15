# V1.2.4 任务单：B 站网课合法联动（边看边记）+ 全闭环精准推荐对应 B 站学习视频

> **基线提交**：`3044a78`（V1.2.3 双端对齐已验收通过）
> **省积分建议（3500 积分预算）**：本次为中等体量模块化增量（新增 3 个独立轻量文件 + 4 处页面挂载，不改动核心掌握度算法与代理逻辑），建议**新开干净 TRAE 会话 + 主力强编程档模型**一次做完并同步重打 PC 桌面包，避免反复返工。
> **绝对合规与防死链红线**：
> 1. **严禁爬取 B 站音视频流/字幕接口、严禁绕过登录态或防盗链、严禁引入第三方视频下载/解析库**；仅使用 B 站官方标准外链嵌入播放器与合法站内搜索跳转。
> 2. **严禁让 AI 凭空编造 BV 号**（防止出现 404 死链或张冠李戴）；推荐全部采用“用户已存真实 B 站视频优先 + 纯前端确定性精准站内检索直达（0 AI 额度消耗、100% 永不死链）”。
> 3. 全仓（含 `PROJECT_NOTES.md`、`TRAE_REPORT.md`、`README.md`）严格 **0 直角引号**、**0 硬编码私有 API Key**、不引入 `pdfjs-dist`、不做全局深色模式。

---

## 模块 A：纯前端 B 站链接解析与精准推荐引擎（零外部依赖、0 AI 额度）

### A1. 扩展数据结构（`src/types/study.ts` + `src/lib/snapshot.ts`）
- 新增类型 `BilibiliVideoRef`：
  - `bvid: string`（标准 `BV` + 10 位字母数字）
  - `page: number`（分集号，默认 `1`）
  - `startSeconds?: number`（起始播放秒数，可选）
  - `url: string`（规范化的 B 站原页链接 `https://www.bilibili.com/video/${bvid}?p=${page}`，有 `startSeconds` 时带 `&t=${startSeconds}`）
  - `embedUrl: string`（官方标准外链嵌入地址 `https://player.bilibili.com/player.html?bvid=${bvid}&page=${page}&high_quality=1&danmaku=0&autoplay=0`，有 `startSeconds` 时带 `&t=${startSeconds}`）
  - `title?: string`（学生自填或从分享文案提取的标题，可选）
- 在 `LectureNote` 中新增可选字段 `bilibiliVideo?: BilibiliVideoRef`；
- 核对 `src/lib/snapshot.ts`：`lectureNotes` 随快照完整保留 `bilibiliVideo`，旧快照缺失时完全向后兼容，严守 API Key 零上云。

### A2. 新增纯函数工具 `src/lib/bilibili.ts`
1. `parseBilibiliInput(raw: string)`：
   - 兼容粘贴场景：
     - 完整网页链接 `https://www.bilibili.com/video/BV1...`（支持解析 `?p=2&t=125`）；
     - 移动端链接 `https://m.bilibili.com/video/BV1...`；
     - B 站 App 复制出来的整段分享文案（如 `【宋浩高等数学】函数极限 https://www.bilibili.com/video/BV1...`，同时可顺手提取 `【...】` 内的参考标题并去除直角引号，注意正则不要在代码里写死直角引号字面量，可用 Unicode 转义 `\u3010...\u3011`）；
     - 直接粘贴纯 BV 号（如 `BV1xx411c7mD`）；
   - 识别 `b23.tv` 短链时，返回清晰友好的中文错误提示：“检测到 B 站短链，请先在浏览器打开后复制地址栏中的完整 bilibili.com/video/BV... 链接（或直接粘贴 BV 号）”；
   - 格式不合法时返回温和中文提示，绝不抛未捕获异常。
2. `buildBilibiliSearchUrl(keyword: string)`：
   - 返回标准安全的 B 站搜索链接：`https://search.bilibili.com/all?keyword=${encodeURIComponent(keyword.trim())}&order=totalrank`；
3. `parseTimestampText(text: string): number | null` 与 `formatTimestamp(seconds: number): string`：
   - 支持 `05:20`、`1:02:15`、`125`（秒）与 `mm:ss` 双向转换，供课堂笔记时间戳标记与一键定位播放器使用。

### A3. 新增学科口碑网课与错因驱动推荐库 `src/data/bilibiliCourses.ts`
1. `getSubjectBilibiliPlaylists(subjectId, direction)`：
   - 为三大内置学科（高等数学、金融学、英语 CET-4 / CET-6 / IELTS）分别提供 3~4 条大学生高频优质 B 站公开课直达检索卡片（含课程名、适配人群/特色短句、搜索关键词与直达链接，明确标注“B 站站内直达检索，免死链”），例如：
     - 高等数学：宋浩老师高等数学系统课、微积分重点题型精讲、高数期末速成与易错题梳理；
     - 金融学：高校金融学系统公开课（货币银行与利率）、公司金融 NPV/IRR/WACC 计算精讲、投资学 CAPM 与债券定价；
     - 英语（按 CET-4 / CET-6 / IELTS 分别定制）：对应级别听力/阅读/写作/翻译高分技巧与真题精讲；
2. `recommendBilibiliForKnowledge(args)`（输入 `subjectId / direction / chapterTitle? / knowledgeName / errorType? / savedNotes?`）：
   - **第一优先（个人已存真实视频）**：从当前账号已保存的 `savedNotes`（`LectureNote[]`）中匹配关联同一章节（或标题/大纲包含该知识点名）且带有 `bilibiliVideo` 的记录，优先展示为“我存过的对应 B 站课堂（可一键回到课堂回看）”；
   - **第二优先（精准知识点 + 错因直达检索，零死链、0 AI 额度）**：生成 2 条精准 B 站学习推荐：
     - 第 1 条（基础/原理补课）：结合学科名 + 知识点名（如高等数学自动拼“高等数学 函数极限 概念精讲”，金融学拼“金融学 净现值 NPV 讲解”，英语四级拼“英语四级 阅读理解 技巧”）；
     - 第 2 条（错因专项对症视频，若传入 `errorType` 则按 6 大错因精准定制后缀）：
       - `concept_gap` → 概念原理与反例辨析
       - `formula_error` → 核心公式推导与适用条件
       - `strategy_missing` → 解题思路拆解与典型例题
       - `calculation_error` → 经典计算题带刷与避坑
       - `reading_error` → 审题关键词与高频陷阱题
       - `prerequisite_gap` → 前置基础补习与入门串讲
       - 无 `errorType` 时默认生成“典型例题与期末考法精讲”。

---

## 模块 B：课堂总结页“B 站网课联动 + 边看边记 + 时间戳”（`src/pages/Mistakes.tsx`）

在 `Mistakes.tsx` 的 **“课堂总结”Tab**（支持路由查询参数 `/mistakes?tab=lecture&bvid=...&p=...&t=...&chapter=...` 直达）中升级：

1. **顶部轻量“本学科高频 B 站网课推荐”条**：
   - 展示当前学科（含英语子方向）的 3~4 张紧凑快搜卡片，点击新窗口打开 B 站选课，附一句轻引导：“在 B 站找到想看的网课后，复制链接贴到下方即可边看边记笔记、一键提炼公式卡并出 3 题”。
2. **“导入 B 站学习视频（边看边记）”卡片（位于课堂文本导入区上方或同卡合并，保持极简清爽）**：
   - 输入框支持粘贴 B 站链接 / 分享文案 / BV 号 + “加载视频”按钮；
   - 解析成功后展示简洁的 **16:9 嵌入式 B 站官方播放器 `<iframe>`**（`src={video.embedUrl}`、`referrerPolicy="no-referrer"`、`allowFullScreen`、`loading="lazy"`）；
   - 播放器控制条提供：
     - 当前 `BV 号` 与分集切换（`第 P 集` 微调按钮，切换即更新播放器）；
     - 显眼的兜底按钮 **“在浏览器打开原视频 ↗”**（防个别 UP 主关闭外链嵌入时 1 秒直达原页，绝不白屏尴尬）；
     - “移除关联视频”按钮；
   - **时间戳笔记联动**：
     - 在下方笔记文本区工具栏新增轻量 **“插入时间点”**（输入如 `05:20` 点击即可在笔记末尾插入 `[05:20] ` 标记，同时支持填个时间点直接让播放器从该秒开始定位重播）；
   - **与课堂总结 & 出 3 题闭环联动**：
     - 点击“提炼课堂总结与公式卡片”时，自动把当前 `bilibiliVideo` 写入保存的 `LectureNote`（若未手填标题且解析出分享标题，可作为辅助上下文）；
     - 若用户只贴了视频链接还没写笔记，温和提示粘贴网课字幕或手记要点后再点击提炼；
     - 在“历史课堂总结”列表中，关联了 B 站视频的条目显示醒目小视频徽章（如 `B站 · BV1... P1`），点击历史条目查看总结时同步恢复上方 B 站视频播放器，并可继续一键点击 **“根据本节讲义出 3 道巩固题 →”**。

---

## 模块 C：全闭环多点“推荐对应 B 站视频”（新增 `src/components/BilibiliRecommend.tsx`）

创建统一、克制、极简浅色风格的可复用组件 `src/components/BilibiliRecommend.tsx`（清晰标明“免费直达 B 站学习 · 不消耗 AI 额度”，绝无广告感），自然挂载在 **3 个核心学习卡点**（与模块 B 课堂总结页共同构成 4 点全闭环）：

1. **个人知识掌握地图详情抽屉（`src/components/KnowledgeMap.tsx`）**：
   - 点击任意知识点打开详情抽屉时，在底部展示紧凑的“配套 B 站网课推荐”区域（优先展示该章节已保存的自用 B 站视频并支持一键跳回课堂总结播放，下方展示 2 条精准知识点直达链接 + “导入 B 站视频边看边记”跳转按钮）。
2. **每日课表任务卡（`src/pages/DailyPlan.tsx`）**：
   - 在“推进新课”与“复盘薄弱点”任务卡中增加克制轻量外链按钮 **“看 B 站网课 ↗”**（直达该章节/知识点精准 B 站搜索页）。
3. **错题本卡片与做题页答错复盘（`src/pages/Mistakes.tsx` + `src/pages/QuizMe.tsx`）**：
   - 在错题本每道错题的“针对这个错误再练一道”旁，以及 `QuizMe.tsx` 答错/解析区下方，结合当前知识点 + 学生确认的 `errorType` 展示 1~2 条紧凑的 **“看对应 B 站讲解 ↗”** 推荐（优先自存视频，其次错因对症直达搜索）。

---

## 模块 D：双端适配、PWA 缓存升级与重新打包（让网页端与 PC 桌面端一步到位）

1. **PWA 缓存升级（`public/sw.js`）**：
   - 将 `SHELL_CACHE` 升为 `'studyflow-shell-v4'`、`RUNTIME_CACHE` 升为 `'studyflow-runtime-v3'`；确保跨域请求（含 `bilibili.com`、`player.bilibili.com`）继续走 Network-Only 绝不进缓存。
2. **Electron 桌面端核对与重新封包**：
   - 确认 `electron/main.cjs` 的 `setWindowOpenHandler` 已放行 `https://search.bilibili.com` / `https://www.bilibili.com` 到系统默认浏览器，且不降低安全隔离等级；
   - 仅通过命令行环境变量（严禁写入源码或提交 `.env.local`）同时注入 3 个公开前端配置：
     - `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`
     - `VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`
     - `VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`
   - 使用仓库 Electron Node 运行时（加 `ELECTRON_NO_ASAR=1`）重新构建并重打 Windows NSIS 安装包 `release/StudyFlow-AI-Setup-1.0.0.exe` 与免安装 `release/win-unpacked/StudyFlow AI.exe`，核验 `app.asar` 包含新功能文案（如 `导入 B 站学习视频`、`看对应 B 站讲解`、`studyflow-shell-v4`）且启动非白屏。

---

## 自检与交接标准

1. `tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警（如 `index` 接近 450 kB 请顺手做轻量拆包或路由懒加载，保持零 chunk 体积告警）；
2. 临时校验脚本（跑完即删，把断言结果如实写入 `TRAE_REPORT.md`）：
   - `parseBilibiliInput` 覆盖 5 种输入（标准 URL + `p`/`t`、移动端 URL、带标题分享文案、纯 BV 号、`b23.tv` 短链友好提示、非法输入）；
   - `recommendBilibiliForKnowledge` 覆盖高数 / 金融 / 英语 CET-4 & CET-6 & IELTS + 6 大错因对症关键词 + 命中自存 `LectureNote.bilibiliVideo` 优先排序；
   - `parseTimestampText` 与 `formatTimestamp` 边界测试；
3. 全仓（含 `PROJECT_NOTES.md`、`docs/collab/TRAE_REPORT.md`、`README.md`）严格 **0 直角引号**、**0 硬编码私有 Key**、无 `pdfjs-dist`、无全局深色模式、`.env.local` 与 `release/` 未入库；
4. 更新 `docs/collab/TRAE_REPORT.md`（记录新安装包体积与 SHA256）、`PROJECT_NOTES.md` 与 `README.md`，提交清晰 commit（如 `feat(v1.2.4): bilibili video embed notes and closed-loop course recommendations`）并 `git push origin main`。

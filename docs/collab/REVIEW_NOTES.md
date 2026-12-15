# V1.2.4 B 站网课合法联动与全闭环推荐只读审查记录（REVIEW_NOTES）

- 审查时间：2026-12-15
- 审查对象：`641d948`（`feat(v1.2.4): bilibili video embed notes and closed-loop course recommendations`）
- 总体结论：**V1.2.4 验收完全通过（零缺陷、全线合规、网页端与 PC 桌面端均已实测同步生效）**。

---

## 一、核验通过项

1. **合规与防死链红线全部零违规**：
   - 全仓扫描确认零 B 站流媒体/字幕爬取 `fetch`（`BILI_SCRAPE_FETCH=NONE`）；
   - `src/data/bilibiliCourses.ts` 中零硬编码虚假/易死链 BV 号（`HARDCODED_BV_IN_COURSES=NONE`）；
   - 仅使用官方标准外链播放器嵌入（`player.bilibili.com`）+ 站内搜索直达（`search.bilibili.com/all?keyword=...&order=totalrank`）+ 学生自存真实 `LectureNote.bilibiliVideo` 优先推荐；
   - 全仓严格 **0 直角引号**、**0 硬编码私有 API Key**、无 `pdfjs-dist`、无全局深色模式、未新增任何第三方 npm 依赖。
2. **四大模块完整落地**：
   - **模块 A**：`src/lib/bilibili.ts`（链接/分享文案/纯 BV/分 P/时间戳解析 + `b23.tv` 友好提示 + `sanitizeBilibiliVideoRef` 快照防脏链清洗）与 `src/data/bilibiliCourses.ts`（三大学科 + 英语三方向快搜卡 + 6 大错因对症推荐，0 AI 额度）；
   - **模块 B**：`src/pages/Mistakes.tsx` 课堂总结 Tab 顶部高频名师快搜 + 官方 16:9 播放器（`referrerPolicy=no-referrer`、分 P 切换、插入/定位时间点笔记、“在浏览器打开原视频 ↗”兜底）+ 历史总结回看视频并一键出 3 题 + 深链 `/mistakes?tab=lecture&bvid=...`；
   - **模块 C**：`src/components/BilibiliRecommend.tsx` 清晰标明“免费直达 · 不消耗 AI 额度”，完整挂载于 `KnowledgeMap.tsx` 详情抽屉、`DailyPlan.tsx` 课表任务卡、`Mistakes.tsx` 错题卡与 `QuizMe.tsx` 答错解析区 4 处闭环；
   - **模块 D**：`public/sw.js` 升至 `studyflow-shell-v4` / `studyflow-runtime-v3`（线上已实测生效）；PC 桌面包同步注入 3 个公开变量重打，SHA256 `12525DD487E8DABFB1DE8B1972B8E40F34E35B1CB3A51984F6A24C0020722DC3`，`app.asar` 全特征命中、DevTools 实测非白屏，且已同步更新至本机下载目录与桌面/开始菜单快捷方式。
3. **工程质量**：`tsc -b` 0 error、`oxlint` 0 error & 0 warning（58 文件）、`vite build` 无 >500 kB 告警（最大 428.78 kB）、36 项纯函数断言全过。

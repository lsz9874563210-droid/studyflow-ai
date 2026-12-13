# V1.2.2 + V1.2.3 线上热修与双端同步封包审查记录（REVIEW_NOTES）

- 审查时间：2026-12-13
- 审查对象：`ea44531`（V1.2.2 全学科 AI 容错与通行码无限次展示）→ `de4c177`（清理报告 8 处直角引号）→ **`3044a78`（V1.2.3 通行码全链路根治、PWA 缓存刷新与 PC 桌面端全量对齐重封包）**
- 总体结论：**验收完全通过（零缺陷、全仓 0 直角引号、0 硬编码 Key，线上网页版与 PC 桌面版已 100% 同步对齐）**。

---

## 一、核心核验清单

1. **服务端代理通行码加固（`functions/api/ai-proxy.ts` & `api/ai-proxy.ts`）**：
   - `isPasscodeValid` 已改为忽略大小写与首尾空白匹配；
   - `GET ?action=status` 已新增非敏感自诊断字段 `passcodeConfigured` 与 `passcodeExpectedLength`（线上实测已生效，返回 `passcodeConfigured: true, passcodeExpectedLength: 8`）；
   - `deepseek.maxTokens` 已提升至 `4096`，`bypass === true` 全程跳过 `bump` 且恒定返回满额与 `X-AI-Bypass: true`。
2. **前端状态机根因清零（`src/lib/publicQuota.ts` & `src/services/aiClient.ts`）**：
   - `refreshPublicQuota(force = false)` 引入递增 `requestSeq` + `cache: 'no-store'`，彻底消除并发 `inflight` 竞态覆盖新通行码；
   - `setDemoPasscode` 同步重置 `passcodeUnlocked` 并注册跨标签页 `storage` 监听；
   - 新增 `parseHeaderInt` 根治缺失响应头 `Number(null) === 0` 误刷零；
   - `resolvePublicChannel`、`useAiRunSource`、`aiClient.ts` 三处余量归零拦截均已对解锁态直放。
3. **设置页透明真校验（`src/pages/Settings.tsx`）**：
   - `savePasscode` 已改为 `async` 并 `await refreshPublicQuota(true)`，按真实结果分绿/红/灰三色提示（失败明确报“你输入了 X 位，服务端配置为 Y 位”），彻底消除假绿勾；
   - 通行码输入框新增明文/密文小眼睛与回车保存；设置页“文本推理 / 视觉识图”两张小卡与说明文字在解锁态均切为“通行码已解锁 · 无限次使用（不消耗公共额度）”。
4. **网页端与 PC 桌面端 100% 同步封包**：
   - `public/sw.js` 缓存版本升至 `studyflow-shell-v3` / `studyflow-runtime-v2`；
   - PC 桌面端已通过构建时环境变量同步注入线上代理地址与官方 Supabase 公开配置，重打最新 Windows 安装包 `release/StudyFlow-AI-Setup-1.0.0.exe`（128,119,738 字节，SHA256 `43F8B483...2362BCA`）与免安装版 `release/win-unpacked/StudyFlow AI.exe`，`app.asar` 核验全部特征命中，实机启动非白屏；
   - 本机已同步删除 `Downloads` 中的旧版应用目录与旧安装包（保留 `.studyflow.json` 备份），桌面与开始菜单快捷方式均已绑定最新 V1.2.3 `StudyFlow AI.exe`。
5. **工程质量与安全红线**：
   - `tsc -b` 0 error、`oxlint` 0 error & 0 warning（55 文件）、`vite build` 无 >500 kB 告警（最大 409.08 kB）；
   - 16 项 V1.2.3 专项断言 + 98 项 V1.2.2 全学科断言全通过；全仓严格 0 直角引号、0 硬编码私有 Key、`release/` 与 `.env.local` 未入库。

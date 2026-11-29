# 第 6 课起点：配置层已经存在，缺的是测试与边界

2026-11-30 记录。用户在第 5 课后直接问「可以开始下一课了吗」，**仍未报告第 1–5 课任何破坏性实验的结果**。

## 用户当前的实际状态

- 第 5、6 课文档分别提交在分支 `docs/lesson-5-context-window`（commit `a2af310`）与 `docs/lesson-6-config-management`，尚未合回 main。
- 2026-11-29 的 commit `8765993`（`fix(mini-agent): restore runnable architecture with layered config`）把第 5 课的 `context.ts` / `context.test.ts` 并入了主分支，同时**提前实现了原本属于第 6 课的配置管理**：
  - `src/config.ts`：`ModelParams` / `ModelConfig` / `AgentConfig` / `MiniAgentConfig`、`defineConfig`、`readConfig`、`validateConfig`；
  - `mini-agent.config.ts`：从环境变量取 key / baseURL，集中模型参数与 agent 策略；
  - `src/model.ts`：client 与 params 收进闭包，请求体只展开 `params`；
  - `src/index.ts`：启动时 `readConfig()`，再组装 model / session；
  - `src/tool.ts`：工具显式注入，不再依赖模块级注册表。
- 当前基线：**30 个测试全绿**；`tsc --noEmit` 与 ESLint 干净。
- **`src/config.test.ts` 不存在**：配置层没有任何测试。

## 本课的教学切入点

不重复写 `config.ts`（它已经是实际修复的产物），而是把它当审计对象：

1. **所有权分层**：传输层（apiKey / baseURL） vs 请求参数（ModelParams） vs Agent 策略（maxTurns / maxContextTokens / tools）。
2. **类型边界**：`ModelParams = Omit<..., 'messages' | 'tools'>` 把「每次请求变化的东西」挡在静态配置之外。
3. **真实 bug 作教材**：commit message 记录了 `...this` 把 `apiKey` 和 `completion` 展开进请求体。用它讲「可读的模型表面」≠「可发送的请求体」。
4. **启动校验**：`defineConfig` 只管编译期；`validateConfig` 管运行时；校验必须发生在建 client 之前。
5. **测试接线**：13 个 `validateConfig` 单元测试 + 5 个 `readConfig` 集成测试，缺一不可。

## 已验证的事实（临时副本，未改用户代码）

- 用户仓库基线：30 个测试全绿，`tsc --noEmit`、ESLint 干净。
- 临时副本新增 `config.test.ts`（18 个测试）后：**48 个测试全绿**（约 0.25 秒），`tsc --noEmit` 与 ESLint 通过；目录不含 `.env`，且清空 `DEEPSEEK_*` / `OPENAI_*` 环境变量后同样全绿。
- 四个破坏性实验（实测）：
  - A. 删掉 `readConfig` 里的 `validateConfig(config)` → **1/48** 变红（只有集成测试）。
  - B. 删掉 `maxTurns` 的 `Number.isInteger` 校验 → **2/48**（`1.5`、`NaN`）。
  - C. 删掉 `maxContextTokens` 的 `Number.isFinite` 校验 → **2/48**（`Infinity`、`NaN`）。
  - D. 反转 `CONFIG_FILES` 顺序 → **1/48**（JSON/TS 优先级测试）。
- **未对真实 DeepSeek API 发请求。**

## 尚未证实的

- 用户是否理解「单元测试测规则、集成测试测接线」，还是只按课件敲完测试。
- 真实服务端收到泄漏的 `apiKey` 等未知字段时，是忽略还是返回 400。
- `estimateTokens()` 与真实 `usage.prompt_tokens` 的偏差；用户尚未同意用 key 跑校准实验。
- 第 5 课的三个破坏性实验、第 6 课的四个实验，用户是否亲手做过。

## Implications

- 阶段 2 的七项机制都已有代码与测试；课件只提醒用户按 ROADMAP 规则自检后勾选，**没有替用户勾选**。
- 下一课进入阶段 3：Pi 源码追踪。要求先 clone `badlogic/pi-mono`、记录 commit，从 `packages/agent/src/agent-loop.ts` 的入口与循环开始，对照用户的 `runAgent()`。
- 用户持续跳过手动实验，后续继续把实验压缩成测试里的确定性场景；课件中的手动实验保留为选做。
- 第 5、6 课文档分别提交在 `docs/lesson-5-context-window`（`a2af310`）与 `docs/lesson-6-config-management`，均未合回 main。`ROADMAP.md` 的阶段 2 复选框由用户自己勾选，已随第 6 课文档提交。

# 第 5 课起点：历史只增不减，开始做上下文预算

2026-11-02 记录。用户在第 4 课外加做了终端渲染器和交互式 REPL（commit `0b28ee5`，新增 `terminal.ts` / `terminal.test.ts`），当前 **21 个测试全绿**。随后直接问「可以开始下一课了吗」，**仍未报告第 1–4 课任何破坏性实验的结果**。

## 用户当前的实际代码

- `session.ts`：`createSession` 持有 `context.history`，`send()` 先 trim + 空消息守卫，再 push user 消息，然后调用 `runAgent`。
- `agent.ts`：`runAgent(context, options)` 的循环里每次 `model.completion(history)` 直接发送完整历史。
- `model.ts`：deepseek adapter + `createFakeModel`（记录 `calls`）+ `reply` / `toolCall`；client 已懒加载。
- `terminal.ts`：banner / prompt / notice / user / assistant / tool / toolResult / finish / error；默认只在 dev 下显示工具细节。
- 21 个测试：agent 7、session 6、terminal 8；`tsc --noEmit` 与 ESLint 干净。

## 本课的教学切入点

第 4 课解决了「历史活多久、属于谁」；第 5 课解决「历史该带多少」。核心不是写循环，而是两个所有权/边界判断：

1. **记录 vs prompt**：裁剪只作用于每次请求的 `messages`，`session.history` 保持完整。这是本课的新设计决定，也是后续摘要、持久化的前提。
2. **轮次 vs 条数**：裁剪的最小单位是 user 起始的完整轮次。按条裁剪会拆散 `assistant(tool_calls)` 与 `tool`，破坏第 1 课建立的协议不变式。

用户大概率会先想到「保留最近 N 条」，所以课件先把这种实现会产生的不合法历史画出来，再用测试锁定「预算只够半个工具轮时必须整轮丢弃」。

## 已验证的事实（本机临时副本，未改用户代码）

- 新增 `context.ts` / `context.test.ts`，改 `agent.ts` / `session.test.ts` / `index.ts` 后，`tsc --noEmit` 与 ESLint 通过。
- **30 个测试全绿**（约 0.2 秒）；在无 `.env`、`DEEPSEEK_API_KEY` / `OPENAI_API_KEY` 都 unset 时同样全绿。
- 三个破坏性实验（实测）：
  - A. 按条切分（`if (true)`）→ **2/30** 变红：工具轮次原子性、至少保留最新一轮。大部分测试的预算刚好落在消息边界，碰巧不受影响。
  - B. 原地裁剪（`history.splice`）→ **4/30** 变红：两个「原历史不变」断言、工具原子性（同一历史被裁两次）、session 集成测试。
  - C. 去掉「至少保留一轮」条件 → **1/30** 变红。
- DeepSeek 官方文档核对（2026-11-02）：deepseek-flash 上下文 **1M tokens**、最大输出 384K；cache miss 输入 $0.15 / 1M（非高峰）、$0.3 / 1M（高峰）；token 比例：英文 0.3 / 字符，中文 0.6 / 字符，实际以 usage 为准。
- **未对真实 DeepSeek API 发请求。**

## 尚未证实的

- 用户是否理解「裁剪 prompt 不等于丢失记录」，还是只照着课件敲完。
- `estimateTokens()` 与真实 `usage.prompt_tokens` 的偏差有多大。需要一次真实请求才能校准；用户尚未同意动用 key。
- 超预算请求在真实服务端的具体表现（400 的报错文本、是否接受以 tool 消息开头的历史）仍未实测。

## Implications

- 阶段 2 只剩「配置管理」：把模型名、maxTurns、maxContextTokens、key/baseURL 收进显式配置，并在启动时校验。完成后阶段 2 结束，进入阶段 3 的 Pi 源码追踪。
- 用户持续跳过破坏性实验，后续继续把实验压缩成测试里的确定性场景，课件中的手动实验保留为选做。
- 若用户报告真实请求的 usage，可把「估算 vs 实际」做成一个小实验，正好衔接配置管理里的可观测性。

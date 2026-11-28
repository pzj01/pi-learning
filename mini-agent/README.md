一个最小而精简的智能体结构，用于学习 agent 开发。

## 配置

启动时会按顺序查找 `mini-agent.config.json` / `.ts` / `.js`，并在加载后校验配置：

- `model.apiKey` / `model.baseURL`：默认从 `DEEPSEEK_API_KEY` / `DEEPSEEK_API_BASE` 读取（`.env` 由 `dotenv` 加载）。
- `model.params`：直接透传给 Chat Completions 的请求参数（模型名、`reasoning_effort` 等）。
- `agent.maxTurns` / `agent.maxContextTokens` / `agent.tools`：Agent 的循环上限、上下文预算和可用工具。

配置文件缺失或校验失败时，启动会立即报错，而不是等到第一次请求。

## 运行

```bash
pnpm start                    # 交互式对话
pnpm start "6 乘以 3 等于几"   # 单次提问后退出
pnpm start --debug            # 额外输出工具调用、工具结果、finish_reason 等调试日志
```

调试日志也可以通过环境变量打开：`MINI_AGENT_DEBUG=1 pnpm start`。

交互模式下支持：

- `/clear`：清空对话历史
- `/exit` 或 `/quit`：退出

一个最小而精简的智能体结构，用于学习 agent 开发。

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

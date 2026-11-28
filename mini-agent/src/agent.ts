import type {
  ChatCompletionToolMessageParam,
} from 'openai/resources/chat/completions'
import type { ChatModel } from './model'
import type { SessionContext } from './session'
import type { Terminal } from './terminal'
import type { ToolDefinition } from './tool'
import { trimHistory } from './context'
import { executeTool } from './tool'

export interface AgentOptions {
  model: ChatModel
  tools: ToolDefinition[]
  maxTurns?: number
  /** 每次请求最多携带的估算 token 数；默认 64k，是成本与延迟预算，不是模型上限 */
  maxContextTokens?: number
  terminal?: Terminal
}

export async function runAgent(context: SessionContext, options: AgentOptions): Promise<string> {
  const { history } = context
  const {
    model,
    maxTurns = 5,
    maxContextTokens = 64_000,
    terminal,
    tools,
  } = options

  if (history.length === 0) {
    terminal?.error(new Error('No history found'))
    return ''
  }

  // 记录当前对话是第几轮
  let turn = 0

  // agent loop
  while (turn < maxTurns) {
    try {
      // 裁剪的是「发给模型的历史」，不是 session 自己保存的完整记录。
      // 放在循环里而不是 send() 中：一次提问内可能多次请求，每轮都会追加新消息。
      const { messages, removed, estimatedTokens } = trimHistory(history, maxContextTokens)
      if (removed > 0)
        terminal?.notice(`上下文超出预算，已省略最早的 ${removed} 条消息（约 ${estimatedTokens} tokens）`)

      const completion = await model.completion(messages, tools)

      const { message, finish_reason } = completion.choices[0]
      history.push(message)

      const toolCalls = message.tool_calls || []

      // 判据只建在「模型这一轮有没有要求我干活」上。
      // finish_reason 的取值域由服务器决定，穷举不完；它只用于报告停止原因，不决定是否停止。
      if (toolCalls.length === 0) {
        terminal?.assistant(message)
        terminal?.finish(finish_reason)
        return message.content ?? '无内容'
      }

      // 有工具调用时执行工具，并把每个结果都回传成 tool 消息，保证每个 tool_call_id 的账是平的
      for (const toolCall of toolCalls) {
        terminal?.tool(toolCall)
        const result = await executeTool(tools, toolCall)

        const toolMessage: ChatCompletionToolMessageParam = {
          role: 'tool',
          content: '',
          tool_call_id: toolCall.id,
        }

        if (result.ok) {
          toolMessage.content = result.content
        }
        else {
          toolMessage.content = `Error executing tool: ${result.error.message}`
        }

        terminal?.toolResult(toolMessage)
        history.push(toolMessage)
      }
    }
    catch (error) {
      // 抛出的值不一定是 Error；terminal.error 接受 Error | string
      terminal?.error(error instanceof Error ? error : String(error))
      throw error
    }
    turn++
  }

  terminal?.error('Max turns reached')
  return ''
}

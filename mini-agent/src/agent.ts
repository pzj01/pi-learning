import type {
  ChatCompletionToolMessageParam,
} from 'openai/resources/chat/completions'
import type { ChatModel } from './model'
import type { SessionContext } from './session'
import type { Terminal } from './terminal'
import { executeTool } from './tool'

export interface AgentOptions {
  model: ChatModel
  maxTurns?: number
  terminal?: Terminal
}

export async function runAgent(context: SessionContext, options: AgentOptions): Promise<string> {
  const { history } = context
  const {
    model,
    maxTurns = 5,
    terminal,
  } = options

  if (context.history.length === 0) {
    terminal?.error(new Error('No history found'))
    return ''
  }

  // 记录当前对话是第几轮
  let turn = 0

  // agent loop
  while (turn < maxTurns) {
    try {
      const completion = await model.completion(history)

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
        const result = await executeTool(toolCall)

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

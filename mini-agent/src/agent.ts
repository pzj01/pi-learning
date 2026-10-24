import type {
  ChatCompletionToolMessageParam,
} from 'openai/resources/chat/completions'
import type { Logger } from './log'
import type { ChatModel } from './model'
import type { SessionContext } from './session'
import defaultLogger from './log'
import { executeTool } from './tool'

export interface AgentOptions {
  model: ChatModel
  maxTurns?: number
  logger?: Logger
}

export async function runAgent(context: SessionContext, options: AgentOptions): Promise<string> {
  const { history } = context
  const {
    model,
    maxTurns = 5,
    logger = defaultLogger,
  } = options

  if (context.history.length === 0) {
    logger.error(new Error('No history found'))
    return ''
  }

  // 记录当前对话是第几轮
  let turn = 0

  logger.setup({
    messages: history,
    ...model,
  })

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
        logger.finish(finish_reason)
        return message.content ?? '无内容'
      }

      // 有工具调用时执行工具，并把每个结果都回传成 tool 消息，保证每个 tool_call_id 的账是平的
      for (const toolCall of toolCalls) {
        logger.tool(toolCall)
        const result = await executeTool(toolCall)
        const message: ChatCompletionToolMessageParam = {
          role: 'tool',
          content: '',
          tool_call_id: toolCall.id,
        }
        if (result.ok) {
          message.content = result.content
        }
        else {
          message.content = `Error executing tool: ${result.error.message}`
        }
        history.push(message)
      }

      logger.assistant(message)
    }
    catch (error) {
      logger.error(error as Error)
      throw error
    }
    turn++
  }

  logger.error('Max turns reached')
  return ''
}

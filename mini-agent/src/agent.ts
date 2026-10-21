import type {
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionToolMessageParam,
} from 'openai/resources/chat/completions'
import type { Logger } from './log'
import type { ChatModel } from './model'
import defaultLogger from './log'
import { executeTool, tools } from './tool'

interface AgentOptions {
  model: ChatModel
  maxTurns?: number
  logger?: Logger
}

export async function run(userMessage: string, options: AgentOptions): Promise<string> {
  const {
    model,
    maxTurns = 5,
    logger = defaultLogger,
  } = options

  if (userMessage.length === 0) {
    logger.error(new Error('User message is empty'))
    return ''
  }

  const context: ChatCompletionCreateParamsNonStreaming = {
    // 上下文消息列表，包含用户输入和助手的回复
    messages: [
      {
        role: 'user',
        content: userMessage,
      },
    ],
    model: 'deepseek-flash',
    reasoning_effort: 'high',
    tool_choice: 'auto',
    stream: false,
    tools,
  }

  // 记录当前对话是第几轮
  let turn = 0

  logger.setup(context)

  // agent loop
  while (turn < maxTurns) {
    try {
      const completion = await model.create(context)

      const { message, finish_reason } = completion.choices[0]
      context.messages.push(message)

      const toolCalls = message.tool_calls || []

      // 判据只建在「模型这一轮有没有要求我干活」上。
      // finish_reason 的取值域由服务器决定，穷举不完；它只用于报告停止原因，不决定是否停止。
      if (toolCalls.length === 0) {
        logger.finish(finish_reason)
        return message.content ?? ''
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
        context.messages.push(message)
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

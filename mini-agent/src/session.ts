import type { ChatCompletionMessageParam } from 'openai/resources'
import type { AgentOptions } from './agent'
import { runAgent } from './agent'
import defaultLogger from './log'

export interface SessionContext {
  id: string
  /**
   * 对话历史消息
   */
  history: ChatCompletionMessageParam[]
}

export interface Session {
  context: SessionContext
  send: (userMessage: string) => Promise<string>
  getHistory: () => readonly ChatCompletionMessageParam[]
}

export function createSession(options: AgentOptions): Session {
  const logger = options.logger ?? defaultLogger
  const context: SessionContext = {
    id: Date.now().toString(),
    history: [],
  }

  async function send(userMessage: string) {
    // 空消息没有语义，却会污染历史并白白请求一次模型；在写入前拒绝
    if (userMessage.length === 0) {
      logger.error(new Error('User message is empty'))
      return ''
    }

    // 追加而不是替换：第二轮请求必须能看到第一轮留下的全部历史
    context.history.push({ role: 'user', content: userMessage })
    return runAgent(context, options)
  }

  return {
    context,
    send,
    getHistory: () => context.history,
  }
}

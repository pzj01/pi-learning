import type { ChatCompletionMessageParam } from 'openai/resources'
import type { AgentOptions } from './agent'
import { runAgent } from './agent'

export interface SessionContext {
  id: string
  /**
   * 对话历史消息，是会话状态的唯一数据源。
   * 发送给模型前会由 trimHistory() 生成裁剪后的视图，这里始终保留完整记录。
   */
  history: ChatCompletionMessageParam[]
}

export interface Session {
  context: SessionContext
  send: (userMessage: string) => Promise<string>
  getHistory: () => readonly ChatCompletionMessageParam[]
  /** 清空对话历史，模型配置保持不变 */
  clear: () => void
}

export function createSession(options: AgentOptions): Session {
  const context: SessionContext = {
    id: Date.now().toString(),
    history: [],
  }

  options.terminal?.banner(options.model)

  async function send(userMessage: string) {
    // 先 trim 再判断：只含空白的消息同样没有语义，却会污染历史并白白请求一次模型
    const content = userMessage.trim()
    if (!content) {
      options.terminal?.error(new Error('User message is empty'))
      return ''
    }

    const message = { role: 'user', content } as const
    // 追加而不是替换：第二轮请求必须能看到第一轮留下的全部历史
    context.history.push(message)
    options.terminal?.user(message)
    return runAgent(context, options)
  }

  return {
    context,
    send,
    getHistory: () => context.history,
    clear: () => {
      // 原地清空，保持 context.history 的引用不变
      context.history.length = 0
    },
  }
}

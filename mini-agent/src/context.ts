import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'

// 每条消息除了正文，还要带上 role、分隔符等结构信息。
// 4 token 是经验值，宁可高估：超预算的代价是请求失败，低估的代价只是少带几轮历史。
const MESSAGE_OVERHEAD_TOKENS = 4

/**
 * 估算单条消息的 token 数。
 *
 * 这是给「发请求之前」用的预算工具，不是精确计数：
 * 真实值以响应里的 usage.prompt_tokens 为准。误差主要来自代码、JSON、emoji 这类特殊文本。
 */
export function estimateTokens(message: ChatCompletionMessageParam): number {
  const text = messageText(message)
  let cjk = 0
  let other = 0

  for (const char of text) {
    if (isCjk(char))
      cjk++
    else
      other++
  }

  // DeepSeek 文档的比例：汉字 0.6 token/字，其他字符 0.3 token/字。
  // 文档同时提醒实际值以 API 返回为准，所以这里只做预算。
  return MESSAGE_OVERHEAD_TOKENS + Math.ceil(cjk * 0.6 + other * 0.3)
}

export function estimateMessagesTokens(messages: readonly ChatCompletionMessageParam[]): number {
  return messages.reduce((sum, message) => sum + estimateTokens(message), 0)
}

export interface TrimmedHistory {
  /** 要发给模型的消息；是一个新数组，不会改动传进来的历史 */
  messages: ChatCompletionMessageParam[]
  /** 被省略的消息条数 */
  removed: number
  /** 估算的 token 数（只含消息，不含 tools schema 等固定开销） */
  estimatedTokens: number
}

/**
 * 按 token 预算裁剪历史，返回新的 messages 数组，不修改原历史。
 *
 * 规则：
 * 1. 开头的 system / developer 消息永远保留；
 * 2. 从最新一轮往前保留完整轮次，轮次以 user 消息为边界；
 * 3. 至少保留最新一轮 —— 连当前问题都发不出去，裁剪就没有意义。
 *
 * 只在 user 消息处切分，是为了不拆散 assistant(tool_calls) 和对应的 tool 消息。
 */
export function trimHistory(
  history: readonly ChatCompletionMessageParam[],
  maxTokens: number,
): TrimmedHistory {
  // system / developer 是 agent 的「人格与规则」，丢掉它们等于换了一个 agent
  let prefixCount = 0
  while (
    prefixCount < history.length
    && (history[prefixCount].role === 'system' || history[prefixCount].role === 'developer')
  ) {
    prefixCount++
  }

  const turns: ChatCompletionMessageParam[][] = []
  for (const message of history.slice(prefixCount)) {
    // 每条 user 消息开启新一轮；同一轮里的 assistant / tool 消息跟着它走
    if (message.role === 'user' || turns.length === 0)
      turns.push([])
    turns[turns.length - 1].push(message)
  }

  const prefix = history.slice(0, prefixCount)
  let estimatedTokens = estimateMessagesTokens(prefix)
  let firstKeptTurn = turns.length

  // 从最新一轮向前收，预算不够就停在轮次边界上
  for (let index = turns.length - 1; index >= 0; index--) {
    const turnTokens = estimateMessagesTokens(turns[index])
    if (firstKeptTurn < turns.length && estimatedTokens + turnTokens > maxTokens)
      break
    estimatedTokens += turnTokens
    firstKeptTurn = index
  }

  const messages = [...prefix, ...turns.slice(firstKeptTurn).flat()]
  return {
    messages,
    removed: history.length - messages.length,
    estimatedTokens,
  }
}

/** 抽出消息里会被模型读到的文本：正文、工具名与参数、tool_call_id */
function messageText(message: ChatCompletionMessageParam): string {
  const parts = [contentText((message as { content?: unknown }).content)]

  if (message.role === 'assistant' && message.tool_calls) {
    for (const toolCall of message.tool_calls) {
      if (toolCall.type === 'function')
        parts.push(toolCall.function.name, toolCall.function.arguments)
    }
  }

  if (message.role === 'tool')
    parts.push(message.tool_call_id)

  return parts.join('\n')
}

function contentText(content: unknown): string {
  if (typeof content === 'string')
    return content
  if (!Array.isArray(content))
    return ''

  return content
    .map((part) => {
      // 图片、音频等非文本 part 不按字数估算；当前项目只有文本消息
      if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string')
        return part.text
      return ''
    })
    .join('')
}

// 用码点范围判断，避免在源码里放不可见的全角字符。
// 覆盖 CJK 标点、扩展 A、基本区、兼容汉字和全角字符。
function isCjk(char: string): boolean {
  const code = char.codePointAt(0) ?? 0
  return (
    (code >= 0x3000 && code <= 0x303F)
    || (code >= 0x3400 && code <= 0x4DBF)
    || (code >= 0x4E00 && code <= 0x9FFF)
    || (code >= 0xF900 && code <= 0xFAFF)
    || (code >= 0xFF00 && code <= 0xFFEF)
  )
}

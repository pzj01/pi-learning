import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'
import { describe, expect, it } from 'vitest'
import { estimateMessagesTokens, estimateTokens, trimHistory } from './context'

function threeTurns(): ChatCompletionMessageParam[] {
  return [
    { role: 'user', content: '第一问' },
    { role: 'assistant', content: '第一答' },
    { role: 'user', content: '第二问' },
    { role: 'assistant', content: '第二答' },
    { role: 'user', content: '第三问' },
    { role: 'assistant', content: '第三答' },
  ]
}

describe('context', () => {
  it('估算：同样长度，中文比英文更贵', () => {
    const chinese = estimateTokens({ role: 'user', content: '你好你好你好' })
    const english = estimateTokens({ role: 'user', content: 'hellohello' })

    expect(chinese).toBeGreaterThan(english)
  })

  it('估算：assistant 的工具名与参数也计入', () => {
    const short = estimateTokens({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_abc',
          type: 'function',
          function: { name: 'calculator', arguments: '{"a":1}' },
        },
      ],
    })
    const long = estimateTokens({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_abc',
          type: 'function',
          function: {
            name: 'calculator',
            arguments: '{"operation":"multiply","a":123456,"b":654321}',
          },
        },
      ],
    })

    expect(long).toBeGreaterThan(short)
  })

  it('未超预算：原样返回，并且不改动传进来的历史', () => {
    const history = threeTurns()

    const result = trimHistory(history, 10_000)

    expect(result.messages).toEqual(history)
    // 必须是新数组：session 的完整历史不能被裁剪逻辑改写
    expect(result.messages).not.toBe(history)
    expect(result.removed).toBe(0)
    expect(history).toHaveLength(6)
  })

  it('超预算：从最旧的一轮开始丢弃，只留最新完整轮次', () => {
    const history = threeTurns()
    const lastTurn = history.slice(4)

    const result = trimHistory(history, estimateMessagesTokens(lastTurn))

    expect(result.messages).toEqual(lastTurn)
    expect(result.removed).toBe(4)
    expect(result.estimatedTokens).toBe(estimateMessagesTokens(lastTurn))
    // 原历史仍是 6 条
    expect(history).toHaveLength(6)
  })

  it('工具轮次是原子的：不会留下孤立的 tool 消息或悬空的 tool_calls', () => {
    const history: ChatCompletionMessageParam[] = [
      { role: 'user', content: '旧问题' },
      { role: 'assistant', content: '旧回答' },
      { role: 'user', content: '算一下' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_abc',
            type: 'function',
            function: { name: 'calculator', arguments: '{"a":1,"b":2}' },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'call_abc', content: '3' },
      { role: 'assistant', content: '3' },
      { role: 'user', content: '新问题' },
      { role: 'assistant', content: '新回答' },
    ]

    // 预算够两轮：工具轮整轮保留
    const fits = trimHistory(history, estimateMessagesTokens(history.slice(2)))
    expect(fits.messages).toEqual(history.slice(2))
    expect(fits.messages.map(message => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
      'assistant',
    ])

    // 预算只够「半个」工具轮：必须整轮丢弃，不能留下悬空的 tool_calls 或 tool 消息
    const doesNotFit = trimHistory(history, estimateMessagesTokens(history.slice(3)))
    expect(doesNotFit.messages).toEqual(history.slice(6))
    expect(doesNotFit.messages.every(message => message.role !== 'tool')).toBe(true)
  })

  it('至少保留最新一轮：预算为 0 也不能把当前问题裁掉', () => {
    const history = threeTurns()

    const result = trimHistory(history, 0)

    expect(result.messages).toEqual(history.slice(4))
    expect(result.removed).toBe(4)
  })

  it('system 消息永远保留，即使预算已经被它用光', () => {
    const history: ChatCompletionMessageParam[] = [
      { role: 'system', content: '你是一个计算器助手' },
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '第一答' },
      { role: 'user', content: '第二问' },
      { role: 'assistant', content: '第二答' },
    ]
    const lastTurn = history.slice(3)
    const budget = estimateMessagesTokens([history[0], ...lastTurn])

    const result = trimHistory(history, budget)

    expect(result.messages).toEqual([history[0], ...lastTurn])
    expect(result.removed).toBe(2)
  })

  it('空历史：返回空结果', () => {
    expect(trimHistory([], 100)).toEqual({
      messages: [],
      removed: 0,
      estimatedTokens: 0,
    })
  })
})

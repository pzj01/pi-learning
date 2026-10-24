import type { ChatCompletionToolMessageParam } from 'openai/resources/chat/completions'
import { describe, expect, it } from 'vitest'
import { createFakeModel, reply, toolCall } from './model'
import { createSession } from './session'

describe('session', () => {
  it('连续两问：第二轮请求包含第一轮的完整历史', async () => {
    const model = createFakeModel([
      reply('8', 'stop'),
      reply('16', 'stop'),
    ])
    const session = createSession({ model })

    const first = await session.send('5 + 3 等于几')
    const second = await session.send('再乘以 2')

    expect(first).toBe('8')
    expect(second).toBe('16')
    expect(model.calls).toHaveLength(2)

    // 第二轮请求发出去时，第一轮的 user 和 assistant 都必须在历史里；
    // assistant 的回答漏写回，模型就不知道上一轮自己答了什么
    expect(model.calls[1].messages).toEqual([
      { role: 'user', content: '5 + 3 等于几' },
      { role: 'assistant', content: '8', refusal: null },
      { role: 'user', content: '再乘以 2' },
    ])
  })

  it('第一轮有工具调用：第二轮提问时协议历史仍然完整', async () => {
    const model = createFakeModel([
      toolCall('calculator', '{"operation":"multiply","a":5,"b":3}'),
      reply('15', 'stop'),
      reply('30', 'stop'),
    ])
    const session = createSession({ model })

    await session.send('5 乘以 3')
    await session.send('再乘以 2')

    // 第三次请求：第一轮的 user / assistant(tool_calls) / tool / assistant 全部保留
    const history = model.calls[2].messages
    expect(history.map(message => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ])

    const toolMessage = history[2] as ChatCompletionToolMessageParam
    expect(toolMessage.tool_call_id).toBe('call_abc')
    expect(toolMessage.content).toBe('15')
  })

  it('两个 session 互不污染', async () => {
    const model = createFakeModel([
      reply('A', 'stop'),
      reply('B', 'stop'),
    ])
    const alice = createSession({ model })
    const bob = createSession({ model })

    await alice.send('问题 A')
    await bob.send('问题 B')

    // 如果历史被放到模块级，bob 的第一次请求就会看到 alice 的对话
    expect(model.calls[1].messages).toEqual([{ role: 'user', content: '问题 B' }])

    expect(alice.getHistory()).toHaveLength(2)
    expect(bob.getHistory()).toHaveLength(2)
  })

  it('空消息：不调用模型，也不写入历史', async () => {
    const model = createFakeModel([])
    const session = createSession({ model })

    const answer = await session.send('')

    expect(answer).toBe('')
    expect(model.calls).toHaveLength(0)
    expect(session.getHistory()).toHaveLength(0)
  })
})

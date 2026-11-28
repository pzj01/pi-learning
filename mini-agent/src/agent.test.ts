import type {
  ChatCompletionToolMessageParam,
  DeepseekChoice,
} from 'openai/resources/chat/completions'
import type { SessionContext } from './session'
import { describe, expect, it } from 'vitest'
import { runAgent } from './agent'
import { createFakeModel, reply, toolCall } from './model'
import { calculator } from './tool'

// 直接构造会话上下文，绕开 createSession，只测 agent loop 本身
function makeContext(userMessage: string): SessionContext {
  return {
    id: 'test-session',
    history: [{ role: 'user', content: userMessage }],
  }
}

describe('agent', () => {
  it('模型直接回答：一次请求后停止', async () => {
    const model = createFakeModel([
      reply('hello', 'stop'),
    ])

    const answer = await runAgent(makeContext('hello'), { model, tools: [calculator] })

    expect(answer).toBe('hello')
    expect(model.calls).toHaveLength(1)
    expect(model.calls[0].messages).toEqual([{ role: 'user', content: 'hello' }])
  })

  it('一次工具调用：第二轮历史里 tool 消息与 tool_call_id 对上', async () => {
    const model = createFakeModel([
      toolCall('calculator', '{"operation":"add","a":2,"b":3}'),
      reply('5', 'stop'),
    ])

    const answer = await runAgent(makeContext('2 + 3 等于几'), { model, tools: [calculator] })

    expect(answer).toBe('5')
    expect(model.calls).toHaveLength(2)

    // 第二轮请求发出去时，模型必须能看到 user → assistant(tool_calls) → tool 三段
    const history = model.calls[1].messages
    expect(history).toHaveLength(3)
    expect(history[1].role).toBe('assistant')

    const toolMessage = history[2] as ChatCompletionToolMessageParam
    expect(toolMessage.role).toBe('tool')
    expect(toolMessage.tool_call_id).toBe('call_abc')
    expect(toolMessage.content).toBe('5')
  })

  it('未知工具：回一条说明，而不是跳过', async () => {
    const model = createFakeModel([
      toolCall('get_weather', '{"city":"北京"}'),
      reply('我没有天气工具', 'stop'),
    ])

    const answer = await runAgent(makeContext('明天北京天气'), { model, tools: [calculator] })

    expect(answer).toBe('我没有天气工具')

    // 「跳过」会让带 tool_calls 的 assistant 消息悬空，下一次请求会因账不平而 400
    const history = model.calls[1].messages
    expect(history).toHaveLength(3)

    const toolMessage = history[2] as ChatCompletionToolMessageParam
    expect(toolMessage.tool_call_id).toBe('call_abc')
    expect(String(toolMessage.content)).toMatch(/Tool not found/)
  })

  it('工具参数不是合法 JSON：错误变成 tool 消息，进程不崩', async () => {
    const model = createFakeModel([
      toolCall('calculator', '{not json'),
      reply('参数格式不对，我再试一次', 'stop'),
    ])

    const answer = await runAgent(makeContext('算一下'), { model, tools: [calculator] })

    expect(answer).toBe('参数格式不对，我再试一次')

    const toolMessage = model.calls[1].messages[2] as ChatCompletionToolMessageParam
    expect(String(toolMessage.content)).toMatch(/Invalid tool call arguments/)
  })

  it('达到 maxTurns：请求次数有上界', async () => {
    const alwaysCallsTool = () =>
      toolCall('calculator', '{"operation":"add","a":1,"b":1}')
    const model = createFakeModel([
      alwaysCallsTool(),
      alwaysCallsTool(),
      alwaysCallsTool(),
    ])

    const answer = await runAgent(makeContext('一直算'), { model, tools: [calculator], maxTurns: 3 })

    expect(model.calls).toHaveLength(3)
    expect(answer).toBe('')
  })

  it('历史为空：直接返回，不请求模型', async () => {
    const model = createFakeModel([])

    const answer = await runAgent({ id: 'empty', history: [] }, { model, tools: [calculator] })

    expect(answer).toBe('')
    expect(model.calls).toHaveLength(0)
  })

  it('没见过的 finish_reason 且没有工具调用：按停止处理', async () => {
    // 模拟服务器未来新增了一个取值；判据必须建在「有没有 tool_calls」上，而不是枚举 finish_reason
    const model = createFakeModel([
      reply('', 'something_new' as DeepseekChoice['finish_reason']),
    ])

    const answer = await runAgent(makeContext('说点什么'), { model, tools: [calculator] })

    expect(model.calls).toHaveLength(1)
    expect(answer).toBe('')
  })
})

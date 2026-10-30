import type { ChatCompletionMessageToolCall, ChatCompletionToolMessageParam } from 'openai/resources/chat/completions'
import type { ChatModel } from './model'
import { describe, expect, it } from 'vitest'
import { createTerminal } from './terminal'

const model: ChatModel = {
  model: 'test-model',
  async completion() {
    throw new Error('测试中不应请求模型')
  },
}

const toolCall: ChatCompletionMessageToolCall = {
  id: 'call_abc',
  type: 'function',
  function: {
    name: 'calculator',
    arguments: '{"operation":"add","a":5,"b":3}',
  },
}

const toolMessage: ChatCompletionToolMessageParam = {
  role: 'tool',
  tool_call_id: 'call_abc',
  content: '8',
}

// 用注入的 output/errorOutput 替换 process.stdout/stderr，测试才能断言渲染结果
function capture(options: Parameters<typeof createTerminal>[0] = {}) {
  const stdout: string[] = []
  const stderr: string[] = []
  const terminal = createTerminal({
    ...options,
    output: (...parts) => stdout.push(parts.join('')),
    errorOutput: (...parts) => stderr.push(parts.join('')),
  })
  return {
    terminal,
    stdout: () => stdout.join(''),
    stderr: () => stderr.join(''),
  }
}

describe('terminal', () => {
  it('banner 输出模型信息', () => {
    const { terminal, stdout } = capture()

    terminal.banner(model)

    expect(stdout()).toContain('test-model')
  })

  it('用户消息默认带 You: 前缀和换行', () => {
    const { terminal, stdout } = capture()

    terminal.user({ role: 'user', content: '你好' })

    expect(stdout()).toContain('You: ')
    expect(stdout()).toContain('你好')
    expect(stdout()).toMatch(/\n$/)
  })

  it('echoUser 关闭时不渲染用户消息', () => {
    const { terminal, stdout } = capture({ echoUser: false })

    terminal.user({ role: 'user', content: '你好' })

    expect(stdout()).toBe('')
  })

  it('assistant 回答写入 stdout 并以换行结尾', () => {
    const { terminal, stdout, stderr } = capture()

    terminal.assistant({ role: 'assistant', content: '5 + 3 = 8' })

    expect(stdout()).toContain('5 + 3 = 8')
    expect(stdout()).toMatch(/\n$/)
    expect(stderr()).toBe('')
  })

  it('notice 走注入的 output 并换行，不会和下一个提示符粘在一起', () => {
    const { terminal, stdout } = capture()

    terminal.notice('上下文已清空')

    expect(stdout()).toContain('上下文已清空')
    expect(stdout()).toMatch(/\n$/)
  })

  it('prompt 使用 signs.prompt，默认带尾随空格', () => {
    const { terminal } = capture()

    expect(terminal.prompt()).toContain('❯ ')
  })

  it('dev 关闭时不输出工具调用，打开时输出', () => {
    const quiet = capture()
    quiet.terminal.tool(toolCall)
    quiet.terminal.toolResult(toolMessage)
    quiet.terminal.finish('stop')
    expect(quiet.stdout()).toBe('')

    const verbose = capture({ dev: true })
    verbose.terminal.tool(toolCall)
    verbose.terminal.toolResult(toolMessage)
    verbose.terminal.finish('stop')
    expect(verbose.stdout()).toContain('calculator')
    expect(verbose.stdout()).toContain('8')
    expect(verbose.stdout()).toContain('stop')
  })

  it('error 写入 stderr 而不是 stdout', () => {
    const { terminal, stdout, stderr } = capture()

    terminal.error(new Error('出错了'))

    expect(stderr()).toContain('出错了')
    expect(stdout()).toBe('')
  })
})

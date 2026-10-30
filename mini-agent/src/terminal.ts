import type {
  ChatCompletionAssistantMessageParam,
  ChatCompletionMessageToolCall,
  ChatCompletionToolMessageParam,
  ChatCompletionUserMessageParam,
  DeepseekChoice,
} from 'openai/resources/chat/completions'
import type { ChatModel } from './model'
import process from 'node:process'
import { isFunctionToolCall } from './tool'

export interface Terminal {
  /** 交互式会话开头的模型信息与操作提示 */
  banner: (model: ChatModel) => void
  /** 带颜色的输入提示符 */
  prompt: () => string
  /** 面向用户的普通提示，不写入对话历史 */
  notice: (text: string) => void
  user: (message: ChatCompletionUserMessageParam) => void
  assistant: (message: ChatCompletionAssistantMessageParam) => void
  tool: (message: ChatCompletionMessageToolCall) => void
  toolResult: (message: ChatCompletionToolMessageParam) => void
  finish: (finishReason: DeepseekChoice['finish_reason']) => void
  error: (error: Error | string) => void
}

export interface TerminalOptions {
  dev?: boolean
  /**
   * 是否额外渲染用户消息。
   * TTY 下 readline 已经把输入回显在提示符后，再渲染一次会重复；
   * 管道输入不会自动回显，需要靠渲染器补上。
   */
  echoUser?: boolean
  output?: (...parts: string[]) => void
  errorOutput?: (...parts: string[]) => void
  signs?: {
    user: string
    prompt: string
    notice: string
    assistant: string
    tool: string
    toolResult: string
    finish: string
    error: string
  }
}

function out(...parts: string[]) {
  process.stdout.write(parts.join(''))
}

function err(...parts: string[]) {
  process.stderr.write(parts.join(''))
}

const ESC = '\x1B['
const separator = ';'
const ANSI = {
  fg: {
    black: 30,
    red: 31,
    green: 32,
    yellow: 33,
    blue: 34,
    magenta: 35,
    cyan: 36,
    white: 37,
    brightBlack: 90,
    brightRed: 91,
    brightGreen: 92,
    brightYellow: 93,
    brightBlue: 94,
    brightMagenta: 95,
    brightCyan: 96,
    brightWhite: 97,
  },
  bg: {
    black: 40,
    red: 41,
    green: 42,
    yellow: 43,
    blue: 44,
    magenta: 45,
    cyan: 46,
    white: 47,
    brightBlack: 100,
    brightRed: 101,
    brightGreen: 102,
    brightYellow: 103,
    brightBlue: 104,
    brightMagenta: 105,
    brightCyan: 106,
    brightWhite: 107,
  },
  style: {
    reset: 0,
    bold: 1,
    dim: 2,
    italic: 3,
    underline: 4,
    inverse: 7,
    strikeThrough: 9,
  },
} as const

function style(text: string, ...codes: number[]) {
  return `${ESC}${codes.join(separator)}m${text}${ESC}${ANSI.style.reset}m`
}

function indent(n: number) {
  return ' '.repeat(n)
}

export function createTerminal(options: TerminalOptions = {}): Terminal {
  const {
    dev = false,
    echoUser = true,
    output = out,
    errorOutput = err,
    signs = {
      user: 'You: ',
      prompt: '❯ ',
      notice: 'notice:',
      assistant: '● ',
      tool: 'tool: ',
      toolResult: 'toolResult: ',
      finish: 'finishReason: ',
      error: 'error: ',
    },
  } = options

  const banner = (model: ChatModel) => {
    const {
      model: modelName,
      reasoning_effort,
      tool_choice,
    } = model

    output('-'.repeat(30), '\n')
    output(style('# Mini-Agent', ANSI.fg.magenta), '\n')
    output('model: ', style(modelName, ANSI.fg.blue), '\n')
    output('reasoning_effort: ', style(reasoning_effort || 'none', ANSI.fg.blue), '\n')
    typeof tool_choice === 'string' && output('tool_choice: ', style(tool_choice, ANSI.fg.blue), '\n')
    output('-'.repeat(30), '\n')
  }

  const prompt = () => style(signs.prompt, ANSI.fg.green)

  const notice = (text: string) => output(style(text, ANSI.fg.brightYellow), '\n')

  const user = (message: ChatCompletionUserMessageParam) => {
    if (!echoUser)
      return

    const { content } = message

    if (Array.isArray(content)) {
      for (const part of content) {
        switch (part.type) {
          case 'file':
            output(style(part.file.filename || '文件不存在', ANSI.fg.brightCyan))
            break

          case 'image_url':
            output(style(part.image_url.url || '图片不存在', ANSI.fg.brightCyan))
            break

          case 'input_audio':
            output(style(part.input_audio.format || '音频不存在', ANSI.fg.brightCyan))
            break

          case 'text':
          default:
            output(style(part.text, ANSI.fg.brightCyan))
            break
        }
      }
    }
    else {
      output(style(signs.user, ANSI.style.dim), content, '\n')
    }
  }

  const assistant = (message: ChatCompletionAssistantMessageParam) => {
    const { content } = message

    if (Array.isArray(content)) {
      for (const part of content) {
        // 表示模型拒绝的回答回复
        if (part.type === 'refusal') {
          errorOutput(style(part.refusal, ANSI.fg.brightRed))
        }
        else {
          output(style(part.text, ANSI.fg.brightCyan))
        }
      }
    }
    else {
      output(
        style(signs.assistant, ANSI.fg.blue),
        style(content || '无回复', ANSI.fg.blue),
        '\n',
      )
    }
  }

  const tool = (message: ChatCompletionMessageToolCall) => {
    if (!dev)
      return

    if (isFunctionToolCall(message)) {
      output(indent(2), '└── ')
      output(signs.tool, style(message.function.name, ANSI.fg.yellow), ' (', message.function.arguments, ')')
    }
    else {
      output(signs.tool, style(message.custom.name, ANSI.fg.yellow), ' (', message.custom.input, ')')
    }
    output('\n')
  }

  const toolResult = (message: ChatCompletionToolMessageParam) => {
    if (!dev)
      return

    if (Array.isArray(message.content)) {
      for (const part of message.content) {
        output(indent(4), '└── ')
        output(signs.toolResult, style(part.text, ANSI.fg.brightCyan))
      }
    }
    else {
      output(indent(4), '└── ')
      output(signs.toolResult, style(message.content, ANSI.fg.brightCyan))
    }
    output('\n')
  }

  const finish = (finishReason: DeepseekChoice['finish_reason']) => {
    if (!dev)
      return
    output(indent(2), '└── ', signs.finish, style(finishReason, ANSI.fg.cyan), '\n')
  }

  const error = (error: Error | string) => {
    errorOutput(
      style(signs.error, ANSI.fg.brightRed),
      style(typeof error === 'string' ? error : error.message, ANSI.fg.brightRed),
    )
  }

  return {
    banner,
    prompt,
    notice,
    user,
    assistant,
    tool,
    toolResult,
    finish,
    error,
  }
}

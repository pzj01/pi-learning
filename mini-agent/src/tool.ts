import type {
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageToolCall,
  ChatCompletionTool,
} from 'openai/resources/chat/completions'

export interface Executable<T = any, R = any> {
  execute: (params: T) => Promise<R>
}

/**
 * 同时可被模型识别（ChatCompletionTool）和本地执行（Executable）的工具。
 * 数组里允许不同参数类型，所以 execute 的参数 / 返回值在这里放宽为 any。
 */
export type ToolDefinition = ChatCompletionTool & Executable

interface CalculatorParams {
  operation: 'add' | 'subtract' | 'multiply' | 'divide'
  a: number
  b: number
}

export const calculator: ChatCompletionTool & Executable<CalculatorParams, number> = {
  type: 'function',
  function: {
    name: 'calculator',
    description: 'A simple calculator tool that can perform basic arithmetic operations.',
    parameters: {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          enum: ['add', 'subtract', 'multiply', 'divide'],
          description: 'The arithmetic operation to perform.',
        },
        a: {
          type: 'number',
          description: 'The first number.',
        },
        b: {
          type: 'number',
          description: 'The second number.',
        },
      },
      required: ['operation', 'a', 'b'],
    },
  },
  async execute(params: CalculatorParams) {
    const { operation, a, b } = params
    switch (operation) {
      case 'add':
        return a + b
      case 'subtract':
        return a - b
      case 'multiply':
        return a * b
      case 'divide':
        if (b === 0) {
          throw new Error('Division by zero is not allowed.')
        }
        return a / b
      default:
        throw new Error(`Unknown operation: ${operation}`)
    }
  },
}

export function isFunctionToolCall(toolCall: ChatCompletionMessageToolCall): toolCall is ChatCompletionMessageFunctionToolCall {
  return toolCall.type === 'function'
}

export function getTool(tools: ToolDefinition[], toolCall: ChatCompletionMessageToolCall) {
  if (toolCall.type === 'function') {
    return tools.find(tool => tool.type === 'function' && tool.function.name === toolCall.function.name)
  }

  return tools.find(tool => tool.type === 'custom' && tool.custom.name === toolCall.custom.name)
}

export type ToolExecutionResult = {
  ok: true
  content: string
} | {
  ok: false
  error: Error
}

export async function executeTool(tools: ToolDefinition[], toolCall: ChatCompletionMessageToolCall): Promise<ToolExecutionResult> {
  const tool = getTool(tools, toolCall)

  if (tool) {
    let params = isFunctionToolCall(toolCall) ? toolCall.function.arguments : toolCall.custom.input
    try {
      params = JSON.parse(params)
    }
    catch (error) {
      return {
        ok: false,
        error: new Error('Invalid tool call arguments', { cause: error }),
      }
    }

    try {
      const result = await tool.execute(params)
      return {
        ok: true,
        content: result.toString(),
      }
    }
    catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error : new Error('Unknown error during tool execution'),
      }
    }
  }
  else {
    return {
      ok: false,
      error: new Error('Tool not found'),
    }
  }
}

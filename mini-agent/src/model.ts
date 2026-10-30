import type {
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
  DeepseekChatCompletion,
  DeepseekChoice,
} from 'openai/resources/chat/completions'
import process from 'node:process'
import { OpenAI } from 'openai'
import { tools } from './tool'
import 'dotenv/config'

let client: OpenAI | null = null

function getClient() {
  client ??= new OpenAI({
    apiKey: process.env.DEEPSEEK_API_KEY,
    baseURL: process.env.DEEPSEEK_API_BASE,
  })
  return client
}

export interface ChatModel extends Omit<ChatCompletionCreateParamsNonStreaming, 'messages'> {
  completion: (messages: ChatCompletionMessageParam[]) => Promise<DeepseekChatCompletion>
}

export const deepseek: ChatModel = {
  model: 'deepseek-flash',
  reasoning_effort: 'high',
  tool_choice: 'auto',
  stream: false,
  tools,
  completion(messages) {
    // 剔除 completion 自身，避免把函数字段一起展开进请求参数
    const { completion: _completion, ...params } = this
    return getClient().chat.completions.create({
      messages,
      ...params,
    })
  },
}

export interface FakeModel extends ChatModel {
  // 每次请求的深拷贝快照，测试用它断言「发出去的历史」而不只是最终答案
  calls: ChatCompletionCreateParamsNonStreaming[]
}

export function createFakeModel(responses: DeepseekChatCompletion[]): FakeModel {
  const calls: ChatCompletionCreateParamsNonStreaming[] = []
  return {
    calls,
    model: 'fake-123',
    reasoning_effort: 'high',
    tool_choice: 'auto',
    stream: false,
    tools,
    async completion(messages: ChatCompletionMessageParam[]) {
      // 只克隆 messages：params.tools 里带着 execute 函数，structuredClone 整个对象会抛 DataCloneError
      calls.push({ ...this, messages: structuredClone(messages) })
      const response = responses.shift()
      if (!response)
        throw new Error('fake model 没有更多响应了')
      return response
    },
  }
}

export function reply(content: string, finish_reason: DeepseekChoice['finish_reason']): DeepseekChatCompletion {
  return {
    id: 'chatcmpl-123',
    object: 'chat.completion',
    created: 1677651473,
    model: 'fake-123',
    choices: [
      {
        index: 0,
        logprobs: null,
        finish_reason,
        message: {
          role: 'assistant',
          content,
          refusal: null,
        },
      },
    ],
  }
}

export function toolCall(name: string, rawArguments: string): DeepseekChatCompletion {
  return {
    id: 'chatcmpl-123',
    object: 'chat.completion',
    created: 1677651473,
    model: 'fake-123',
    choices: [
      {
        index: 0,
        logprobs: null,
        finish_reason: 'tool_calls',
        message: {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_abc',
              type: 'function',
              function: { name, arguments: rawArguments },
            },
          ],
          refusal: null,
        },
      },
    ],
  }
}

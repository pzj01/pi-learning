import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
  DeepseekChatCompletion,
  DeepseekChoice,
} from 'openai/resources/chat/completions'
import type { ModelConfig, ModelParams } from './config'
import { OpenAI } from 'openai'

/**
 * 模型适配器的窄接口：只承诺「把消息和工具发出去，拿回一次补全」。
 * 继承 ModelParams 是为了让 terminal 读取 model / reasoning_effort 等展示信息；
 * 但注意：completion 实现只发送 config.params，绝不展开 this。
 */
export interface ChatModel extends ModelParams {
  completion: (
    messages: ChatCompletionMessageParam[],
    tools?: ChatCompletionTool[],
  ) => Promise<DeepseekChatCompletion>
}

export function createModel(config: ModelConfig): ChatModel {
  // 每个 model 实例持有自己的 client，换配置时不会复用旧连接
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
  })
  const params = config.params

  return {
    ...params,
    completion(messages, tools) {
      return client.chat.completions.create({
        ...params,
        messages,
        // 没有工具时不要传空数组：部分兼容实现会因此报参数错误
        ...(tools && tools.length > 0 ? { tools } : {}),
      })
    },
  }
}

/** 一次模型调用的记录，测试用它断言「发出去的历史」，而不是只看最终答案 */
export interface ModelCall {
  messages: ChatCompletionMessageParam[]
  /** 只记录工具名：工具对象上挂着 execute 函数，不能被结构化克隆 */
  toolNames: string[]
}

export interface FakeModel extends ChatModel {
  calls: ModelCall[]
}

export function createFakeModel(responses: DeepseekChatCompletion[]): FakeModel {
  const calls: ModelCall[] = []
  return {
    calls,
    model: 'fake-123',
    reasoning_effort: 'high',
    tool_choice: 'auto',
    stream: false,
    async completion(messages, tools) {
      calls.push({
        messages: structuredClone(messages),
        toolNames: tools?.map(tool => tool.type === 'function' ? tool.function.name : tool.custom.name) ?? [],
      })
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

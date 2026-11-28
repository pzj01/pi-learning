import type { ChatCompletionCreateParamsNonStreaming } from 'openai/resources/chat/completions'
import type { ToolDefinition } from './tool'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createJiti } from 'jiti'

/** 除 messages / tools 外，直接透传给 Chat Completions 的请求参数 */
export type ModelParams = Omit<ChatCompletionCreateParamsNonStreaming, 'messages' | 'tools'>

/** 传输层与模型调用参数；apiKey / baseURL 不进入请求体 */
export interface ModelConfig {
  apiKey: string
  baseURL: string
  params: ModelParams
}

/** Agent 的运行策略，与具体模型供应商无关 */
export interface AgentConfig {
  maxTurns: number
  /** 每次请求最多携带的估算 token 数；这是成本/延迟预算，不是模型上限 */
  maxContextTokens: number
  tools: ToolDefinition[]
}

export interface MiniAgentConfig {
  model: ModelConfig
  agent: AgentConfig
}

/**
 * 只做类型收窄与编辑器补全，不产生运行时副作用。
 * 配置文件必须在启动时通过 validateConfig() 校验，而不是把错误留到第一次请求。
 */
export function defineConfig(config: MiniAgentConfig): MiniAgentConfig {
  return config
}

const CONFIG_FILES = [
  'mini-agent.config.json',
  'mini-agent.config.ts',
  'mini-agent.config.js',
]

export async function readConfig(cwd = process.cwd()): Promise<MiniAgentConfig> {
  const configPath = CONFIG_FILES
    .map(file => path.resolve(cwd, file))
    .find(file => fs.existsSync(file))

  if (!configPath)
    throw new Error(`未找到配置文件，请在 ${cwd} 下创建 ${CONFIG_FILES.join('、')}`)

  const config = path.extname(configPath) === '.json'
    ? JSON.parse(fs.readFileSync(configPath, 'utf-8'))
    : (await createJiti(configPath).import<{ default: MiniAgentConfig }>(configPath)).default

  validateConfig(config)
  return config
}

export function validateConfig(config: MiniAgentConfig): void {
  const { model, agent } = config

  if (!model?.apiKey)
    throw new Error('缺少 API key：请设置 DEEPSEEK_API_KEY，或在配置文件的 model.apiKey 中提供')
  if (!model.baseURL)
    throw new Error('缺少 API baseURL：请设置 DEEPSEEK_API_BASE，或在配置文件的 model.baseURL 中提供')
  if (!model.params?.model)
    throw new Error('缺少 model.params.model：配置文件中没有指定模型名')

  if (!Number.isInteger(agent?.maxTurns) || agent.maxTurns < 1)
    throw new Error('agent.maxTurns 必须是大于 0 的整数')
  if (!Number.isFinite(agent?.maxContextTokens) || agent.maxContextTokens < 1)
    throw new Error('agent.maxContextTokens 必须是大于 0 的数字')
  if (!Array.isArray(agent?.tools))
    throw new Error('agent.tools 必须是工具数组')
}

import process from 'node:process'
import { defineConfig } from './src/config'
import { calculator } from './src/tool'
import 'dotenv/config'

export default defineConfig({
  model: {
    apiKey: process.env.DEEPSEEK_API_KEY ?? '',
    baseURL: process.env.DEEPSEEK_API_BASE ?? '',
    params: {
      model: 'deepseek-flash',
      reasoning_effort: 'high',
      tool_choice: 'auto',
      max_completion_tokens: 2048,
      stream: false,
    },
  },
  agent: {
    maxTurns: 10,
    // 1M 是 deepseek-flash 的模型上限；64k 是我们给自己定的成本/延迟预算
    maxContextTokens: 64_000,
    tools: [calculator],
  },
})

import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import { readConfig } from './config'
import { createModel } from './model'
import { createSession } from './session'
import { createTerminal } from './terminal'

const args = process.argv.slice(2)
// 除开关外的参数拼成一句话，支持 `tsx src/index.ts "6 乘以 3"` 这种单次提问
const oneShotMessage = args.filter(argument => argument !== '--debug').join(' ').trim()
const dev = args.includes('--debug') || process.env.MINI_AGENT_DEBUG === '1'

// 只有 stdin 和 stdout 都是 TTY 才算交互式；任一被重定向时 readline 都不会正确回显
const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
const terminal = createTerminal({
  dev,
  // TTY 下 readline 已经回显了输入；管道输入和单次提问的参数都没被回显过
  echoUser: !interactive || oneShotMessage !== '',
})

async function main() {
  const config = await readConfig()
  const model = createModel(config.model)

  const session = createSession({
    model,
    tools: config.agent.tools,
    maxTurns: config.agent.maxTurns,
    maxContextTokens: config.agent.maxContextTokens,
    terminal,
  })

  async function send(message: string) {
    try {
      await session.send(message)
    }
    catch {
      // 错误已经由 terminal 渲染；交互模式继续接受下一句话，只有单次提问才标记失败
      if (oneShotMessage !== '')
        process.exitCode = 1
    }
  }

  if (oneShotMessage !== '') {
    await send(oneShotMessage)
    return
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout })

  while (true) {
    let line: string
    try {
      line = await rl.question(interactive ? terminal.prompt() : '')
    }
    catch {
      break // Ctrl+D
    }

    const input = line.trim()
    if (input === '')
      continue
    if (input === '/exit' || input === '/quit')
      break
    if (input === '/clear') {
      session.clear()
      terminal.notice('上下文已清空')
      continue
    }

    await send(input)
  }

  rl.close()
}

main().catch((error: unknown) => {
  terminal.error(error instanceof Error ? error : String(error))
  process.exitCode = 1
})

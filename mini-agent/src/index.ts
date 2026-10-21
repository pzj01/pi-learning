import { run } from './agent'
import { deepseek } from './model'

run('Please calculate 5 + 3', {
  model: deepseek,
  maxTurns: 5,
}).then((answer) => {
  console.warn('Final answer:', answer)
})

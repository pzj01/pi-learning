import { deepseek } from './model'
import { createSession } from './session'

const session = createSession({
  model: deepseek,
  maxTurns: 5,
})

session.send('请计算 6 乘以 3').then(() => {
  session.send('再乘以 2 等于多少')
    .then((answer) => {
      console.warn('Final answer:', answer)
    })
})

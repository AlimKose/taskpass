// A person's prompt that comes in while a turn end is still at work runs before the prompt Auto sends there: the engine shows it to
// the plugin only after the send (measured: 0.3 s after it). Auto's prompt then waits in the queue and must stay the only one.
import { expect, test } from 'claude-code/testing'
import { AUTO, drain, engine, prompt, RUN, runWorld, sent, start, turn, typedPrompt } from './world.ts'

const answer = async ($: any, text = 'ok') => {
  await $.turn.complete({ ...turn, answer: text })
  await drain()
}

test('a step the person\'s prompt overtook is not sent again at the end of their turn; the turn after it goes on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await answer($)
  expect(sent(w).length).toBe(1)
  await typedPrompt($, 'a question only')
  await answer($)
  expect(sent(w).length).toBe(1)
  // the queued step runs now and closes its box
  w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await answer($)
  expect(sent(w).length).toBe(2)
  expect(sent(w)[1]).not.toBe(sent(w)[0])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect((w.store[RUN] as { why: string | null }).why).toBe(null)
})

test('the next step can be overtaken too, and is sent once as well', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await answer($)
  await typedPrompt($, 'one')
  await answer($)
  w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await answer($)
  expect(sent(w).length).toBe(2)
  await typedPrompt($, 'two')
  await answer($)
  expect(sent(w).length).toBe(2)
})

test('a prompt of the person that the plugin hears of before the send takes the boundary: nothing is sent behind it', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  let go = () => {}
  w.usageGate = new Promise<void>(r => (go = r))
  const end = $.turn.complete({ ...turn, answer: 'ok' })
  await drain()
  await typedPrompt($, 'a question only')
  go()
  await end
  await drain()
  expect(sent(w)).toEqual([])
  await answer($)
  expect(sent(w).length).toBe(1)
})

test('a person\'s turn that was stopped holds nothing back: the queued step\'s own end sends the next one', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await answer($)
  await typedPrompt($, 'a question only')
  await $.turn.complete({ ...turn, answer: '', reason: 'interrupted' } as any)
  await drain()
  expect(sent(w).length).toBe(1)
  w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await answer($)
  expect(sent(w).length).toBe(2)
})

test('a person who writes while the sent step already runs holds nothing back: that turn\'s end sends the next step', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await answer($)
  await prompt($, sent(w)[0]!)
  await typedPrompt($, 'one more thing')
  w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await answer($)
  expect(sent(w).length).toBe(2)
})

// A person's prompt that comes in while a turn end is still at work runs before the prompt Auto sends there: the engine shows it to
// the plugin only after the send (measured: 0.3 s after it). Auto's prompt then waits in the queue and must stay the only one.
import { expect, test } from 'claude-code/testing'
import { ASK, AUTO, drain, engine, prompt, RUN, runWorld, sent, start, stop, turn, typedPrompt } from './world.ts'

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

// the queued step starts by its own UserPromptSubmit, after the person's turn: a question asked there stops it
const REV = '❗ [reversible] Which name? Suggestion: login, because it is short'
const endOn = async ($: any, text: string) => {
  await stop($, text)
  await answer($, text)
}

test('a queued step does not start when the person\'s turn before it ended on a question; the answer\'s own turn end sends it', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, 'ok')
  const step = sent(w)[0]!
  await typedPrompt($, 'a question only')
  await endOn($, ASK('write it down'))
  expect(typeof (await prompt($, step)).block).toBe('string')
  expect(sent(w).length).toBe(1)
  expect(w.toasts.some(t => t.includes('waiting for you'))).toBe(true)
  await typedPrompt($, 'yes')
  await endOn($, 'written')
  expect(sent(w)).toEqual([step, step])
  expect((await prompt($, step)).block).toBe(undefined)
})

test('with no question in the person\'s turn the queued step starts', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, 'ok')
  await typedPrompt($, 'a question only')
  await endOn($, 'the answer')
  expect((await prompt($, sent(w)[0]!)).block).toBe(undefined)
  expect(sent(w).length).toBe(1)
})

test('with Accept on, a reversible question stops the queued step and is accepted in its place', async ($, on) => {
  const w = runWorld()
  w.store[AUTO] = { ...(w.store[AUTO] as object), accept: true }
  engine(on, w)
  await start($, w)
  await endOn($, 'ok')
  await typedPrompt($, 'a question only')
  await endOn($, REV)
  const own = w.submitted.filter(t => t !== 'a question only')
  expect(own.length).toBe(2)
  expect(own[1]).toContain('take your recommendation on each question above')
  expect(typeof (await prompt($, own[0]!)).block).toBe('string')
  expect((await prompt($, own[1]!)).block).toBe(undefined)
})

test('a prompt dropped from the queue blocks no later step', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, 'ok')
  await typedPrompt($, 'a question only')
  await endOn($, ASK('write it down'))
  // the queued step was dropped and never starts; the same step goes out again after the answer
  await typedPrompt($, 'yes')
  await endOn($, 'written')
  expect(sent(w).length).toBe(2)
  expect((await prompt($, sent(w)[1]!)).block).toBe(undefined)
})

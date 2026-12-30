// Auto acts only on an answer that ends on `Auto: go`. `Auto: stop` (the person said so) and `Auto: wait` (Claude waits) after a person's
// prompt hold it until they speak again, and an answer
// that says neither goes back once (before: no sign meant go, and Auto sent a step a second after "stop", seen 2026-12-24).
import { expect, test } from 'claude-code/testing'
import { autoWord, joined, shownWithout, turnBlock, withoutBlock } from '../src/block.ts'
import { ASK, AUTO, clears, drain, engine, goOn, LAST_SEED, LINE, nl, notify, planWorld, press, prompt, runWorld, sent, shown, slot, start, turn, typedPrompt } from './world.ts'

const stop = ($: any, last: string, again = false): Promise<any> =>
  $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: again, session_id: 's', transcript_path: 't', cwd: 'C:/repo', last_assistant_message: last })
const GO = '<!-- Auto: go -->'
const WAIT = '<!-- Auto: wait -->'
const STOP = '<!-- Auto: stop -->'

const endOn = async ($: any, text: string) => {
  await stop($, text)
  await $.turn.complete({ ...turn, answer: text })
  await drain()
}
const PAUSED = ['Yes, you can close the chat.', '', '➡️ Next step: 2. b — src/b.ts', '', LINE.replace(' -->', ' Auto: stop -->')].join(nl)
const note = (r: any) => (r.additionalContext ?? []).join(' ')

test('a person who says stop gets no next step, also not after a task that ends later; their next prompt lets Auto go on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await typedPrompt($, 'stop, are we done here? can I close the chat')
  await endOn($, PAUSED)
  expect(sent(w)).toEqual([])
  expect(w.toasts.filter(t => t.includes('you said stop')).length).toBe(1)
  // the turn of a background task that ended is not the person's word
  await notify($, 'b1')
  await endOn($, goOn('The build is green.'))
  expect(sent(w)).toEqual([])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  await typedPrompt($, 'go on')
  await endOn($, goOn('ok'))
  expect(sent(w).length).toBe(1)
})

// seen 2026-12-30: "go on" was answered with a wait because the context was full, and the row said "your stop"
test('a wait of Claude in the answer to the person holds like a stop, but is not called theirs', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await typedPrompt($, 'go on')
  await endOn($, `Done. This chat is full.${nl}${WAIT}`)
  await notify($, 'b1')
  await endOn($, goOn('The build is green.'))
  expect(sent(w)).toEqual([])
  expect(w.toasts.some(t => t.includes('you said stop'))).toBe(false)
  expect(w.toasts.filter(t => t.includes('Claude ended its answer on wait')).length).toBe(1)
  await typedPrompt($, 'go on')
  await endOn($, goOn('ok'))
  expect(sent(w).length).toBe(1)
})

test('the step already in the queue does not start either, and no other goes out in its place', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  const step = sent(w)[0]!
  await typedPrompt($, 'wait')
  await endOn($, PAUSED)
  expect(typeof (await prompt($, step)).block).toBe('string')
  expect(sent(w)).toEqual([step])
})

for (const [said, n] of [[`Yes, you can close it.${nl}${STOP}`, 0], [goOn('Done.'), 1]] as const)
  test(`past the threshold a stop holds the renewal too: ${n} with the answer "${said.slice(0, 5)}"`, async ($, on) => {
    const w = planWorld()
    engine(on, w)
    await start($, w)
    await typedPrompt($, 'stop here')
    await endOn($, said)
    expect(clears(w)).toBe(n)
    expect(w.toasts.some(t => t.includes('you said stop'))).toBe(n === 0)
  })

test('a press of Auto off and on again goes on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await typedPrompt($, 'stop')
  await endOn($, PAUSED)
  await press($, 'oto')
  await press($, 'oto')
  expect(w.submitted.filter(t => t !== 'stop').length).toBe(1)
})

test('wait in a turn Auto started holds that turn end alone; the next answer decides again', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, goOn('ok'))
  await prompt($, sent(w)[0]!)
  w.file = w.file.replace('- [ ] 2. b', '- [x] 2. b')
  await endOn($, PAUSED)
  expect(sent(w).length).toBe(1)
  expect(w.toasts.some(t => t.includes('Claude ended its answer on wait'))).toBe(true)
  await notify($, 'b1')
  await endOn($, goOn('The build is green.'))
  expect(sent(w).length).toBe(2)
})

test('an answer that says neither goes back once; the word alone then lets the step go, by the first answer\'s own Next', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  const r = await stop($, ['Done.', '', LINE].join(nl))
  // as context, not as a block: a terminal shows a block as "Stop hook reported a problem" (seen 2026-12-24)
  expect(r.block).toBeUndefined()
  expect(note(r)).toContain(GO)
  expect(note(r)).toContain(WAIT)
  expect(note(await stop($, GO, true))).toBe('')
  await $.turn.complete({ ...turn, answer: GO })
  await drain()
  expect(sent(w)).toEqual(['continue from .task/w.md: c, first ls'])
})

test('past the threshold the next chat gets the answer the person read, not the line with the word', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  expect(note(await stop($, 'Done, 5 of 5.'))).toContain(GO)
  await stop($, GO, true)
  await $.turn.complete({ ...turn, answer: GO })
  await drain()
  expect(clears(w)).toBe(1)
  const seed = (slot(w, 'handover') as { text: string }).text
  expect(seed).toContain([LAST_SEED, 'Done, 5 of 5.'].join(nl))
  expect(seed).not.toContain('Auto:')
})

test('with no word after that either Auto sends nothing, past the threshold too, stays on and says why; a press goes on', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(note(await stop($, 'Done.'))).toContain(GO)
  expect(note(await stop($, 'Done.', true))).toBe('')
  await $.turn.complete({ ...turn, answer: 'Done.' })
  await drain()
  expect(sent(w)).toEqual([])
  expect((w.store[AUTO] as { on: boolean }).on).toBe(true)
  expect(w.toasts.some(t => t.includes('did not say if Auto may go on'))).toBe(true)
  await press($, 'oto')
  await press($, 'oto')
  expect(w.submitted.length).toBe(1)
})

test('past the threshold an answer with no word renews nothing', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete({ ...turn, answer: 'Done.' })
  await drain()
  expect(clears(w)).toBe(0)
})

test('the answer goes back only where Auto would act on it: not with Auto off, with a word, or on a question for the person', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  for (const text of [goOn('ok'), `ok${nl}${WAIT}`, PAUSED, ASK('A')]) expect([text, note(await stop($, text))]).toEqual([text, ''])
  await press($, 'oto')
  expect(note(await stop($, 'ok'))).toBe('')
})

// a chat opened before an update keeps the system prompt it began with, which may not know the word
test('with Auto on a prompt of the person carries the rule of the word', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(note(await typedPrompt($, 'look at c'))).toContain(GO)
  await press($, 'oto')
  expect(note(await typedPrompt($, 'look at c'))).not.toContain('Auto:')
})

test('a question holds Auto over go', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  await endOn($, goOn(ASK('A')))
  expect(sent(w)).toEqual([])
  expect(w.toasts.some(t => t.includes('a question'))).toBe(true)
})

test('the word is read at the end alone, in the handoff line or its own comment, and never reaches the screen or the saved block', async ($, on) => {
  const inLine = LINE.replace(' -->', ' Auto: go -->')
  expect(autoWord(STOP)).toBe('stop')
  expect(withoutBlock(`x${nl}${STOP}`)).toBe('x')
  expect([GO, WAIT, `x${nl}${GO}${nl}`, inLine, `${LINE}${nl}${WAIT}`, `${GO}${nl}${LINE}`].map(autoWord)).toEqual(['go', 'wait', 'go', 'go', 'wait', 'go'])
  expect(['ok', 'Auto: go', `${GO} and more`, '<!-- Auto: maybe -->', '--> Auto: go -->', undefined].map(autoWord)).toEqual([null, null, null, null, null, null])
  expect(turnBlock(`x${nl}${inLine}`)).toEqual(turnBlock(`x${nl}${LINE}`))
  for (const t of [`x${nl}${GO}`, `x${nl}${inLine}`, `x${nl}${LINE}${nl}${GO}`, `x${nl}${GO}${nl}${LINE}`]) expect(withoutBlock(t).trim()).toBe('x')
  expect(shownWithout(`x${nl}${GO}`, false)).toBe('x')
  expect(withoutBlock(joined(`a${nl}${LINE}`, GO)).trim()).toBe('a')
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect((await shown($, `x${nl}${GO}`)).displayContent).toBe('x')
})

test('the person\'s prompt carries the rule for the line with Auto on, also where every open step is on hold; with Auto off it does not', async ($, on) => {
  const w = runWorld()
  engine(on, w)
  await start($, w)
  expect(note(await typedPrompt($, 'how long does it take'))).toContain('Auto: stop')
  w.file = w.file.replace(/- \[ \] (.*)/g, '- [ ] $1 (on hold: later)')
  expect(note(await typedPrompt($, 'and now'))).toContain('Auto: stop')
  w.store[AUTO] = { ...(w.store[AUTO] as object), on: false }
  expect(note(await typedPrompt($, 'and then'))).not.toContain('Auto: stop')
})

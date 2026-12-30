import { expect, test } from 'claude-code/testing'
import { openBoxes, openWork, paneList, readSteps, withMode } from '../src/plan.ts'
import { orderDrift } from '../src/plan-order.mjs'

test('counts the open and done steps and gives the first open step with its wrapped lines', async () => {
  const text = [
    '# plan',
    '',
    '## Steps',
    '',
    '- [x] 1. Probe the engine.',
    '- [X] 1b. Gate.',
    '- [ ] 2. Step reader: open count, done count',
    '  and the first open step, pure function.',
    '- [ ] 3. Continue.',
    '',
    'Now: step 2.',
  ].join('\n')
  expect(readSteps('runner.md', text)).toEqual({ open: 2, done: 2, next: '2. Step reader: open count, done count and the first open step, pure function.' })
})

test('a nested list counts only its outermost boxes; an open step with an open sub-box sends that sub-box, which joins no other text', async () => {
  const text = [
    '- [x] 1. Done step',
    '  - [ ] a sub-box still open',
    '- [ ] 2. Next step',
    '  - [ ] a sub-box',
    '  - [x] another',
    '- [ ] 3. Last step',
  ].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 2, done: 1, next: 'a sub-box', subOpen: 1 })
})

test('a list nested under plain bullets takes its level from the outermost box', async () => {
  const text = ['- Phase 1', '  - [x] a', '  - [ ] b', '- Phase 2', '  - [ ] c'].join('\r\n')
  expect(readSteps('p.md', text)).toEqual({ open: 2, done: 1, next: 'b' })
})

test('boxes inside code fences of either kind are not steps, and the fence ends only on its own kind', async () => {
  const text = [
    '- [x] 1. real',
    '```md',
    '- [ ] fenced',
    '~~~',
    '- [ ] still fenced: a tilde line does not close a backtick fence',
    '```',
    '~~~~',
    '- [ ] fenced too',
    '~~~',
    '- [ ] still inside: a shorter fence does not close it',
    '~~~~',
    '- [ ] 2. real',
  ].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 1, done: 1, next: '2. real' })
})

test('an unclosed fence hides everything after it', async () => {
  expect(readSteps('p.md', ['- [ ] 1. real', '```', '- [ ] fenced'].join('\n'))).toEqual({ open: 1, done: 0, next: '1. real' })
})

test('boxes quoted in a handoff block are not steps; the next heading ends the block', async () => {
  const text = [
    '## HANDOFF 2026-12-02T08:18Z · 66062c7',
    'Where: x',
    '- [ ] quoted in the block',
    '## HANDOFF 2026-11-01',
    '- [x] quoted too',
    '## Steps',
    '- [ ] 1. real',
  ].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 1, done: 0, next: '1. real' })
})

test('archive files and unsafe names have no steps at all', async () => {
  for (const file of ['handoff-archive.md', 'handoff-archive.md', 'Archive.md', '../x.md', 'a b.md', ''])
    expect(readSteps(file, '- [ ] 1. step')).toBeNull()
})

test('zero steps: no boxes, all done, or an empty file', async () => {
  expect(readSteps('p.md', '')).toEqual({ open: 0, done: 0, next: null })
  expect(readSteps('p.md', '# plan\n\n- a bullet\n- [] not a box\n-[ ] not a box\n')).toEqual({ open: 0, done: 0, next: null, loose: true })
  expect(readSteps('p.md', '- [x] 1. a\n- [x] 2. b\n')).toEqual({ open: 0, done: 2, next: null })
})

test('the step text is one line with no control characters and at most 300 characters', async () => {
  const long = 'w'.repeat(400)
  const r = readSteps('p.md', `- [ ] 1. ${long}\n  more`)
  expect(r?.next?.length).toBe(300)
  expect(r?.next?.endsWith('…')).toBe(true)
  expect(readSteps('p.md', '- [ ] 1. a\u0007b\u001b[31m red')?.next).toBe('1. a b [31m red')
})

// a step whose box line ends in (on hold: <reason>) is skipped
test('a held step is skipped for next and counted; the first held reason is kept when every open step is held', async () => {
  const text = ['- [x] 1. a', '- [ ] 2. b (on hold: G1.3)', '- [ ] 3. c', '- [ ] 4. d (On Hold:  the owner decides ) '].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 3, done: 1, next: '3. c', held: 2, hold: 'G1.3' })
  const all = ['- [x] 1. a', '- [ ] 2. b (on hold: G1.3)', '- [ ] 3. c (on hold: user)'].join('\n')
  expect(readSteps('p.md', all)).toEqual({ open: 2, done: 1, next: null, held: 2, hold: 'G1.3' })
})

test('no marker: inside inline code, mid-line, before a bracket that is not its own, or on a done box (a wrapped line holds since 2026-12-19)', async () => {
  const cases = [
    '- [ ] 2. write `(on hold: <reason>)` on the line',
    '- [ ] 2. b (on hold: G1.3) and more',
    '- [ ] 2. b (on hold: G1.3) and more (see c)',
  ]
  for (const c of cases) expect([c, readSteps('p.md', c)?.next]).toEqual([c, c.slice(6)])
  expect(readSteps('p.md', `- [ ] 2. b (on hold: ${'x'.repeat(80)})`)).toEqual({ open: 1, done: 0, next: null, held: 1, hold: 'x'.repeat(80) })
  expect(readSteps('p.md', '- [x] 1. a (on hold: G1.3)\n- [ ] 2. b')).toEqual({ open: 1, done: 1, next: '2. b' })
})

// a marker that breaks the rules of its form was no hold until 2026-12-28, and Auto sent the step the person had put off
test('a marker with a long, empty or bracketed reason, or a bracket left open, still holds its step', async () => {
  const cases: [string, string][] = [
    [`(on hold: ${'x'.repeat(81)})`, `${'x'.repeat(79)}…`],
    ['(on hold: )', 'no reason given'],
    ['(on hold: a (b))', 'a (b)'],
    ['(on hold: a (b (c)) d)', 'a (b (c)) d'],
    ['(on hold: a (b)', 'a (b'],
    ['(see c) (on hold: a (b))', 'a (b)'],
  ]
  for (const [mark, hold] of cases) {
    expect([mark, readSteps('p.md', `- [ ] 2. b ${mark}\n- [ ] 3. c`)]).toEqual([mark, { open: 2, done: 0, next: '3. c', held: 1, hold }])
    expect([mark, readSteps('p.md', `- [ ] 2. b\n  wrapped ${mark}`)?.next]).toEqual([mark, null])
  }
  const [row] = paneList('- [ ] 2. b (see c) (on hold: a (b))').steps
  expect([row?.text, row?.hold]).toEqual(['2. b (see c)', 'a (b)'])
})

// the three modes of a step: only [ask] keeps Auto from it
const ASKS = 'your yes, it is marked [ask]'
test('a step marked [ask] is not next, wherever the mark stands in the box; [do], [tell] and no mark are', async () => {
  for (const line of ['2. b [ask]', '2. [ASK] b', '**2. b** [ask]. Check: c', '2. b [do] [ask]', '2. b\n  wrapped [ask]', '2. b [ask] [from=2027-01-05]'])
    expect([line, readSteps('p.md', `- [ ] ${line}\n- [ ] 3. c`)]).toEqual([line, { open: 2, done: 0, next: '3. c', held: 1, hold: ASKS }])
  for (const line of ['2. b [do]', '2. b [tell]', '2. write `[ask]` on the line', '2. see [ask](a.md)', '2. b [asks]', '2. b [ ask ]'])
    expect([line, readSteps('p.md', `- [ ] ${line}`)?.next]).toEqual([line, line])
})
test('[ask] counts for all that is in the step, for one sub-step and for a finding; a hold says its own reason', async () => {
  const next = (...lines: string[]) => [readSteps('p.md', lines.join('\n'))].map(s => [s?.next, s?.hold])[0]
  expect(next('- [ ] 2. b [ask]', '  - [ ] 2a. x [do]', '- [ ] 3. c')).toEqual(['3. c', ASKS])
  expect(next('- [ ] 2. b', '  - [ ] 2a. x [ask]', '  - [ ] 2b. y')).toEqual(['2b. y', undefined])
  expect(next('- [ ] 2. b', '  - [ ] 2a. x [ask]')).toEqual([null, ASKS])
  expect(next('- [x] 1. a', '## Findings', '- [ ] F1. x [ask]', '- [ ] F2. y')).toEqual(['F2. y', ASKS])
  expect(next('- [ ] 2. b [ask] (on hold: a date)')).toEqual([null, 'a date'])
})
test('the counts of the modes: each open step or finding once, no mark is do, and what is on hold apart', async () => {
  const text = ['- [x] 1. a [ask]', '- [ ] 2. b', '- [ ] 3. c [do]', '- [ ] 4. d [tell]', '- [ ] 5. e [ask]', '- [ ] 6. f [tell] (on hold: x)', '- [ ] 7. g [ask] (on hold: x)', '- [ ] 8. h', '  - [ ] 8a. i [ask]', '## Findings', '- [ ] F1. j'].join('\n')
  const { modes, held } = openWork(text)
  expect(modes).toEqual({ do: 3, tell: 1, ask: 3, hold: 1 })
  expect(held.map(h => [h.text, h.mode, h.hold])).toEqual([['5. e', 'ask', ASKS], ['6. f', 'tell', 'x'], ['7. g', 'ask', 'x'], ['8. h', 'ask', ASKS]])
})

// the board lists every open step by its mode, and a press there writes the mark into the plan
test('every open step and finding is listed once, under the mode that counts it', async () => {
  const text = ['- [x] 1. a', '- [ ] 2. b', '- [ ] 3. c [tell]', '- [ ] 4. d [ask]', '- [ ] 5. e [tell] (on hold: x)', '- [ ] 6. f', '  - [ ] 6a. g [ask]', '## Findings', '- [ ] F1. h'].join('\n')
  const list = openBoxes(text)
  expect(list.map(b => [b.text, b.tile, b.mode, b.hold, b.finding])).toEqual([
    ['2. b', 'do', undefined, undefined, undefined], ['3. c', 'tell', 'tell', undefined, undefined], ['4. d', 'ask', 'ask', ASKS, undefined],
    ['5. e', 'hold', 'tell', 'x', undefined], ['6. f', 'ask', 'ask', ASKS, undefined], ['F1. h', 'do', undefined, undefined, true]])
  // a mark in a sub-step cannot be loosened from the step around it
  expect(list.map(b => typeof b.key)).toEqual(['number', 'number', 'number', 'number', 'undefined', 'number'])
})
test('a step whose lines stand twice in the plan has no key, so no mark is written', async () => {
  expect(openBoxes('- [ ] a\n- [ ] a\n- [ ] b').map(b => typeof b.key)).toEqual(['undefined', 'undefined', 'number'])
})
const set = (text: string, mode: 'do' | 'tell' | 'ask', at = 0) => withMode(text, openBoxes(text)[at]?.key ?? -1, mode)?.text
test('a mark goes to the end of the step, before its hold; the one that stood there goes, and Do has none', async () => {
  expect(set('- [ ] 1. a', 'ask')).toBe('- [ ] 1. a [ask]')
  expect(set('- [ ] 1. a [ask]', 'tell')).toBe('- [ ] 1. a [tell]')
  expect(set('- [ ] 1. a [ask] b [do]. Check: c', 'do')).toBe('- [ ] 1. a b. Check: c')
  expect(set('- [ ] 1. a (on hold: after s4 (b))', 'tell')).toBe('- [ ] 1. a [tell] (on hold: after s4 (b))')
  expect(set('- [ ] 1. a\n  more\n  (on hold: x)\n\ntext', 'ask')).toBe('- [ ] 1. a\n  more [ask]\n  (on hold: x)\n\ntext')
  expect(set('- [ ] 1. a (on hold: x)\n  more', 'ask')).toBe('- [ ] 1. a [ask] (on hold: x)\n  more')
  expect(set('- [ ] 1. a\n  [ask]\n  more', 'do')).toBe('- [ ] 1. a\n  more')
  expect(set('- [ ] 1. write `[ask]`, see [ask](a.md)', 'tell')).toBe('- [ ] 1. write `[ask]`, see [ask](a.md) [tell]')
})
test('nothing else of the plan changes, line ends included, and the new key takes the mark back', async () => {
  const text = '\ufeff# p\r\n\r\n- [x] 1. a\r\n- [ ] 2. b  \r\n  more\r\n  - [ ] 2a. c\r\n\r\n## Findings\r\n- [ ] F1. d\r\n\r\n## HANDOFF 2026-12-27T10:00Z · abc\r\nNext: - [ ] 2. b'
  const out = withMode(text, openBoxes(text)[0]?.key ?? -1, 'ask')
  expect(out?.text).toBe(text.replace('  more\r', '  more [ask]\r'))
  expect(withMode(out?.text ?? '', out?.key ?? -1, 'do')?.text).toBe(text)
  expect(set(text, 'tell', 1)).toBe(text.replace('F1. d', 'F1. d [tell]'))
})
test('a mark is refused when the step is closed, changed or gone, when it stands twice, and when the plan would read it otherwise', async () => {
  const key = openBoxes('- [ ] 1. a')[0]?.key ?? -1
  for (const now of ['- [x] 1. a', '- [ ] 1. a b', '- [ ] 1. a\n  more', '- [ ] 1. a\n- [ ] 1. a', '- [ ] 1. a\n  - [ ] x [ask]', '', '```\n- [ ] 1. a\n```']) expect([now, withMode(now, key, 'ask')]).toEqual([now, null])
  // no text would be left; and a mark behind an open `, which the rest of the line closes, is code
  expect(set('- [ ] [ask]', 'do')).toBeUndefined()
  expect(set('- [ ] a\n- [ ] a [ask]', 'do', 1)).toBeUndefined()
})

// the first open box is the run order, so a prose line that disagrees with the boxes is a file error
const INCIDENT = [
  '# plan',
  '',
  'Order (first round): P1.0, P1.3, P1.1, P1.5, P1.2; P1.4 only before the second',
  '',
  '- [x] P1.0 a',
  '- [x] P1.3 b',
  '- [x] P1.1 c',
  '- [ ] P1.4 d',
  '- [ ] P1.5 e',
  '- [ ] P1.2 f',
].join('\n')

test('an order line that disagrees with the open boxes is reported as "<box above> before <box it must follow>"', async () => {
  expect(orderDrift(INCIDENT)).toBe('P1.4 before P1.5')
  expect(readSteps('p.md', INCIDENT)).toEqual({ open: 3, done: 3, next: 'P1.4 d', orderDrift: 'P1.4 before P1.5' })
})

test('the plan with the P1.4 box moved under the line it names has no drift and no field', async () => {
  const fixed = INCIDENT.replace('- [ ] P1.4 d\n', '').replace(/$/, '\n- [ ] P1.4 d')
  expect(orderDrift(fixed)).toBeNull()
  expect(readSteps('p.md', fixed)).toEqual({ open: 3, done: 3, next: 'P1.5 e' })
})

test('Order, bullets, bold, indent and a section all count as an order line; the first drift wins across several lines', async () => {
  const boxes = ['- [ ] F3.2 a', '- [ ] F3.1 b']
  for (const line of ['Order: F3.1, F3.2', '## Run', '- Order: F3.1 then F3.2', '**Order**: F3.1, F3.2', '  > Order F3.1 -> F3.2', 'ORDER: F3.1, F3.2'])
    expect([line, orderDrift([line, ...boxes].join('\n'))]).toEqual([line, line.startsWith('##') ? null : 'F3.2 before F3.1'])
  const two = ['Order: F3.2, F3.1', 'Order: F3.1, F3.2', ...boxes].join('\n')
  expect(orderDrift(two)).toBe('F3.2 before F3.1')
  const section = ['## Notes', '', 'Order: F3.1, F3.2', '', '## Steps', ...boxes].join('\n')
  expect(orderDrift(section)).toBe('F3.2 before F3.1')
})

test('lines that only look like an order line are no order line: Next, Next, a mid-sentence word, a fence, a handoff block', async () => {
  const boxes = ['- [ ] F3.2 a', '- [ ] F3.1 b']
  const quiet = [
    'Next: F3.1, F3.2',
    'Next: F3.1, F3.2',
    'Orders: F3.1, F3.2',
    'This order: F3.1, F3.2',
    '```',
    'Order: F3.1, F3.2',
    '```',
    '## HANDOFF 2026-12-19T09:00Z · abc1234',
    'Order: F3.1, F3.2',
    'Order: F3.1, F3.2',
  ]
  expect(orderDrift([...quiet, ...boxes].join('\n'))).toBeNull()
})

test('only open top-level boxes take part: done boxes, ids no box carries, sub-boxes and a lone id are not drift', async () => {
  expect(orderDrift(['Order: F3.1, F3.2, F3.3', '- [x] F3.2 done', '- [ ] F3.3 c', '- [ ] F3.1 b'].join('\n'))).toBe('F3.3 before F3.1')
  expect(orderDrift(['Order: F3.1, F3.2', '- [x] F3.2 done above', '- [ ] F3.1 b'].join('\n'))).toBeNull()
  expect(orderDrift(['Order: F3.1, F9.9, F3.2', '- [ ] F3.1 a', '- [ ] F3.2 b'].join('\n'))).toBeNull()
  expect(orderDrift(['Order: F3.1, F3.2', '- [ ] F3.1 a', '  - [ ] F3.2 sub', '  - [ ] F3.1 sub'].join('\n'))).toBeNull()
  expect(orderDrift(['Order: F3.2', '- [ ] F3.1 a', '- [ ] F3.2 b'].join('\n'))).toBeNull()
  // F3.2 and F3.2g are two boxes; a prose id never matches a longer or shorter one
  expect(orderDrift(['Order: F3.2, F3.2g', '- [ ] F3.2g b', '- [ ] F3.2 a'].join('\n'))).toBe('F3.2g before F3.2')
  expect(orderDrift(['Order: F3.2', '- [ ] F3.2g b', '- [ ] F3.2 a'].join('\n'))).toBeNull()
})

test('a box id is its first token, after an optional number or backtick; a held open box still counts; an id said twice counts once', async () => {
  expect(orderDrift(['Order: P2, P1', '- [ ] 7. P1 `x`', '- [ ] **P2** y'].join('\n'))).toBe('P1 before P2')
  expect(orderDrift(['Order: P1, P2', '- [ ] P2 x (on hold: G1)', '- [ ] P1 y'].join('\n'))).toBe('P2 before P1')
  expect(orderDrift(['Order: P1, P2, P1', '- [ ] P1 x', '- [ ] P2 y'].join('\n'))).toBeNull()
  // a box that names another id later in its text is still its own id
  expect(orderDrift(['Order: P1, P2', '- [ ] P1 before P2 here', '- [ ] P2 y'].join('\n'))).toBeNull()
})

test('no order line, no ids, or no boxes: null; steps keep every other field', async () => {
  expect(orderDrift('')).toBeNull()
  expect(orderDrift('Order: soon\n- [ ] P1 a\n- [ ] P2 b')).toBeNull()
  expect(orderDrift('- [ ] P2 a\n- [ ] P1 b')).toBeNull()
  expect(readSteps('p.md', 'Order: P1, P2\n- [ ] P2 a (on hold: G1)\n- [ ] P1 b')).toEqual({ open: 2, done: 0, next: 'P1 b', held: 1, hold: 'G1', orderDrift: 'P2 before P1' })
  expect(readSteps('handoff-archive.md', INCIDENT)).toBeNull()
})

test('an id longer than 12 characters is no id on either side', async () => {
  const big = `P${'1'.repeat(30)}`
  expect(orderDrift(['Order: P2, ' + big, '- [ ] ' + big + ' a', '- [ ] P2 b'].join('\n'))).toBeNull()
})

// an open parent with closed, open and held sub-boxes: the work is its first open, unheld sub-box
const sweepPlan = (b2: string) => [
  '# local full sweep',
  '',
  '## Steps',
  '',
  '- [x] P1.10 gate 3 ran.',
  '- [ ] P2.1 3 parts, `sample.json` first, part by part.',
  '  - [x] P2.1a run 1 done.',
  '  - [x] P2.1b tr probe closed.',
  `  - [${b2}] P2.1b2 X-S14 root cause + fix: read xs14-*.log,`,
  '    settles = harness artifact, stays Checking = ext defect.',
  '  - [ ] P2.1c Run 2 (es gb mx se). (on hold: captcha budget, earliest 2026-12-20)',
  '  - [ ] P2.1d Run 3 (br ie nl). (on hold: one run per day)',
  '- [ ] P1.4 `faults.mjs` AOD fault injection.',
  '',
  '## HANDOFF 2026-12-19T16:29Z · 51c89ec02',
  'Where: run 1 done',
  'Next: P2.1b2 read xs14-*.log',
  'Pitfall: -',
  'Open question: -',
].join('\n')

test('an open parent with sub-boxes is a container: the first open, unheld sub-box is sent, with its wrapped line (P2.1 -> P2.1b2)', async () => {
  expect(readSteps('big-sweep-2026-12-18.md', sweepPlan(' '))).toEqual({
    open: 2,
    done: 1,
    next: 'P2.1b2 X-S14 root cause + fix: read xs14-*.log, settles = harness artifact, stays Checking = ext defect.',
    subOpen: 3,
  })
})

test('a container whose open sub-boxes are all held is skipped and counted as held, with the first sub-box reason', async () => {
  expect(readSteps('p.md', sweepPlan('x'))).toEqual({
    open: 2,
    done: 1,
    next: 'P1.4 `faults.mjs` AOD fault injection.',
    held: 1,
    hold: 'captcha budget, earliest 2026-12-20',
    subOpen: 2,
  })
})

test('a plan whose only open box is a container with every open sub-box held sends nothing and names the hold', async () => {
  const text = ['- [x] 1. done', '- [ ] 2. Runs', '  - [x] 2a. run 1', '  - [ ] 2b. run 2 (on hold: tomorrow)'].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 1, done: 1, next: null, held: 1, hold: 'tomorrow', subOpen: 1 })
})

test('a container whose sub-boxes are all checked sends the parent itself: closing it is the work left', async () => {
  const text = ['- [ ] 2. Runs', '  - [x] 2a. run 1', '  - [x] 2b. run 2', '- [ ] 3. Next'].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 2, done: 0, next: '2. Runs' })
})

test('sub-boxes nest: the first open unheld leaf is sent; sub-boxes under a checked parent are not counted', async () => {
  const text = [
    '- [x] 1. Done step',
    '  - [ ] a leftover sub-box under a closed step',
    '- [ ] 2. Phase',
    '  - [ ] 2a. Part (on hold: waits)',
    '  - [ ] 2b. Part',
    '    - [x] 2b1. first',
    '    - [ ] 2b2. second',
    '  - [ ] 2c. Part',
  ].join('\n')
  expect(readSteps('p.md', text)).toEqual({ open: 1, done: 1, next: '2b2. second', subOpen: 4 })
})

// the marker can sit at the end of the box's second line
test('a hold marker at the end of a wrapped box holds it; one at the end of its first line still does', async () => {
  const wrapped = ['- [ ] 4. Merge the branch once plan-order is in', '  main, rerun the check. (on hold: foreign hunks in main)', '- [ ] 5. Live run'].join('\n')
  expect(readSteps('p.md', wrapped)).toEqual({ open: 2, done: 0, next: '5. Live run', held: 1, hold: 'foreign hunks in main' })
  const first = ['- [ ] 4. Merge (on hold: foreign hunks)', '  Band check all pass, then merge.', '- [ ] 5. Live run'].join('\n')
  expect(readSteps('p.md', first)).toEqual({ open: 2, done: 0, next: '5. Live run', held: 1, hold: 'foreign hunks' })
})

// findings are the boxes under a heading named Findings, Bulgular or Kusurlar (levels 1..4, any case) up to the next heading of
// the same or a higher level; every other box is a step
test('boxes under a Findings heading are findings, not steps; steps after the section count again', async () => {
  const text = [
    '## Steps',
    '- [x] 1. a',
    '- [ ] 2. b',
    '## Findings',
    '- [ ] X-S1 first finding',
    '- [x] X-S2 fixed one',
    '- [ ] X-S3 third',
    '## More steps',
    '- [ ] 3. c',
  ].join('\n')
  expect(readSteps('p.md', text)).toEqual({
    open: 2,
    done: 1,
    next: '2. b',
    findings: { open: 2, total: 3, items: [{ done: false, text: 'X-S1 first finding' }, { done: true, text: 'X-S2 fixed one' }, { done: false, text: 'X-S3 third' }] },
  })
})

test('an open finding above the steps never becomes next', async () => {
  const text = ['# Findings', '- [ ] X-S1 x', '# Steps', '- [ ] 1. a'].join('\n')
  expect(readSteps('p.md', text)?.next).toBe('1. a')
})

test('heading levels 1..4 and the Turkish names count in any case; level 5, a longer name or a mid-line word does not', async () => {
  for (const head of ['# Findings', '## findings', '### FINDINGS', '#### Findings', '## Findings:', '## Findings ##'])
    expect(readSteps('p.md', `- [ ] 1. a\n${head}\n- [ ] f`)).toEqual({ open: 1, done: 0, next: '1. a', findings: { open: 1, total: 1, items: [{ done: false, text: 'f' }] } })
  for (const head of ['##### Findings', '## Findings and fixes', '## Old findings', 'Findings', '##Findings'])
    expect(readSteps('p.md', `- [ ] 1. a\n${head}\n- [ ] f`)?.findings).toBeUndefined()
})

test('a deeper heading stays in the section; a heading of the same or a higher level ends it', async () => {
  const deeper = ['## Findings', '- [ ] f1', '### Batch 2', '- [ ] f2', '## Steps', '- [ ] 1. a'].join('\n')
  expect(readSteps('p.md', deeper)).toEqual({ open: 1, done: 0, next: '1. a', findings: { open: 2, total: 2, items: [{ done: false, text: 'f1' }, { done: false, text: 'f2' }] } })
  const higher = ['### Findings', '- [ ] f1', '# Plan', '- [ ] 1. a'].join('\n')
  expect(readSteps('p.md', higher)).toEqual({ open: 1, done: 0, next: '1. a', findings: { open: 1, total: 1, items: [{ done: false, text: 'f1' }] } })
})

test('fences and handoff blocks are still skipped: a fenced Findings heading is no heading, a quoted box is no finding', async () => {
  const fenced = ['- [ ] 1. a', '```', '## Findings', '```', '- [ ] 2. b'].join('\n')
  expect(readSteps('p.md', fenced)).toEqual({ open: 2, done: 0, next: '1. a' })
  const inside = ['# Findings', '- [ ] f1', '```', '- [ ] fenced', '```', '## HANDOFF 2026-12-20T16:23Z · dd87069', '- [ ] quoted', '# Steps', '- [ ] 1. a'].join('\n')
  expect(readSteps('p.md', inside)).toEqual({ open: 1, done: 0, next: '1. a', findings: { open: 1, total: 1, items: [{ done: false, text: 'f1' }] } })
})

test('findings count their outermost boxes; a section with no boxes, or no section, has no findings field', async () => {
  const nested = ['## Findings', '- [ ] f1', '  - [x] a sub-box', '- [x] f2'].join('\n')
  expect(readSteps('p.md', `- [ ] 1. a\n${nested}`)?.findings).toEqual({ open: 1, total: 2, items: [{ done: false, text: 'f1' }, { done: true, text: 'f2' }] })
  expect(readSteps('p.md', '- [ ] 1. a\n## Findings\nnone yet\n')).toEqual({ open: 1, done: 0, next: '1. a' })
})

test('the finding rows keep open ones first past 40, text cut at 120 characters; open and total count every finding', async () => {
  const rows = Array.from({ length: 45 }, (_, i) => `- [${i < 30 ? 'x' : ' '}] F${i} ${'w'.repeat(200)}`)
  const f = readSteps('p.md', ['- [ ] 1. a', '## Findings', ...rows].join('\n'))?.findings
  expect(f?.open).toBe(15)
  expect(f?.total).toBe(45)
  expect(f?.items.length).toBe(40)
  expect(f?.items.filter(x => !x.done).length).toBe(15)
  expect(f?.items.every(x => x.text.length <= 120)).toBe(true)
})

// findings go out only when every step is closed or held, in file order; holds apply to findings the same way
test('every step closed: the first open finding is next, with its wrapped lines', async () => {
  const text = ['- [x] 1. a', '## Findings', '- [x] X-S1 fixed', '- [ ] X-S2 open', '  wrapped', '- [ ] X-S3 later'].join('\n')
  expect(readSteps('p.md', text)).toMatchObject({ open: 0, done: 1, next: 'X-S2 open wrapped' })
})

test('every open step held: the first open finding is next and the step holds still count', async () => {
  const text = ['- [x] 1. a', '- [ ] 2. b (on hold: owner)', '## Findings', '- [ ] X-S1 x'].join('\n')
  expect(readSteps('p.md', text)).toMatchObject({ open: 1, done: 1, next: 'X-S1 x', held: 1, hold: 'owner' })
})

test('a held finding is skipped; every finding held with no step left: nothing next, the finding holds count', async () => {
  const one = ['- [x] 1. a', '## Findings', '- [ ] X-S1 x (on hold: other chat)', '- [ ] X-S2 y'].join('\n')
  expect(readSteps('p.md', one)?.next).toBe('X-S2 y')
  const all = ['- [x] 1. a', '## Findings', '- [ ] X-S1 x (on hold: other chat)', '- [x] X-S2 y'].join('\n')
  expect(readSteps('p.md', all)).toMatchObject({ open: 0, done: 1, next: null, held: 1, hold: 'other chat' })
})

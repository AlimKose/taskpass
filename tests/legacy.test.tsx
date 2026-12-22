import { expect, test } from 'claude-code/testing'
import { orderDrift } from '../src/plan-order.mjs'
import { readSteps } from '../src/plan.ts'
import { OLD_ARCHIVE, OLD_BLOCK, OLD_FINDINGS, OLD_ORDER } from '../src/legacy.mjs'

// plan files written before the rename keep their words: each reader takes both forms

test('a box quoted in an old block is no step', () => {
  expect(readSteps('p.md', ['- [ ] 1. a', '', OLD_BLOCK('- [ ] x'), '- [ ] 9. quoted'].join('\n'))).toMatchObject({ open: 1, done: 0, next: '1. a' })
})

test('the old findings headings open the findings section', () => {
  for (const head of OLD_FINDINGS) expect(readSteps('p.md', ['- [ ] 1. a', head, '- [ ] F-1 x'].join('\n'))).toMatchObject({ open: 1, findings: { open: 1, total: 1 } })
})

test('the old order line is held against the boxes', () => {
  for (const line of OLD_ORDER) expect(orderDrift([line, '- [ ] P1.4 d', '- [ ] P1.5 e'].join('\n'))).toBe('P1.4 before P1.5')
})

test('the old archive is no plan', () => {
  expect(readSteps(OLD_ARCHIVE, '- [ ] 1. a')).toBeNull()
})

import { expect, test } from 'claude-code/testing'

// engine stand-ins: a session whose Messages row holds `msg` tokens, no subagents, a .task dir only when named
function engine(on: any, msg: { value: number }, submitted: string[], taskDir?: string) {
  on('session.usage', () => ({
    value: {
      startedAt: 1,
      rateLimits: [],
      context: {
        tokens: msg.value + 50_000,
        window: 1_000_000,
        percent: Math.round(((msg.value + 50_000) / 1_000_000) * 100),
        breakdown: { categories: [{ name: 'Messages', tokens: msg.value, kind: 'used', color: 'x', isDeferred: false }] },
      },
    },
  }))
  on('agent.list', () => ({ value: [] }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('store.set', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.id', () => ({ value: 's1' }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: taskDir !== undefined && e.path.split(String.fromCharCode(92)).join('/').endsWith(taskDir) }))
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    submitted.push(e.text)
    return { text: e.text }
  })
}

const turn = { answer: 'ok', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as const

test('over mode shows the HANDOFF button only past the threshold; never submits by itself', async ($, on) => {
  const msg = { value: 40_000 }
  const submitted: string[] = []
  engine(on, msg, submitted)
  on('store.get', (_: unknown, e: { key: string }) => ({ value: e.key.startsWith('project:') ? { mode: 'over', threshold: 150_000, at: 1 } : undefined }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))

  await $.session.start({ cwd: '/repo', surface: 'vscode', isInteractive: true })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ plugin: 'taskpass', surface, component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
    expect((await ui.find({ type: 'Text', text: /m 40k/ }))?.text).toContain('m 40k')
    expect(await ui.find({ type: 'Button', key: 'handoff' } as any)).toBeUndefined()
    await ui.unmount()
  }

  msg.value = 180_000
  await $.turn.complete({ ...turn })
  expect(submitted.length).toBe(0)
  const ui = await $.ui.mount({ plugin: 'taskpass', surface: 'vscode', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 10 } } as any)
  expect(await ui.find({ type: 'Button', key: 'handoff' } as any)).toBeDefined()
  await ui.press({ key: 'handoff' } as any)
  expect(submitted).toEqual(['HANDOFF'])
  await ui.unmount()
})

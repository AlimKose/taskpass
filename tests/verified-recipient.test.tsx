import { expect, test } from 'claude-code/testing'
import { AUTO, LEASE, OK, clears, press, stop, engine, world, planWorld, start, turn, drain, slot, TAB, PROJECT, cleared, SEED } from './world.ts'

test('a cooldown firing after the ID changed but before the resume hook cannot renew the other chat', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { on: true, max: 5, day: '', used: 0, lastAt: w.now - 9 * 60_000 }
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  const timer = w.afters?.find(t => t.ms === 61_000)
  expect(timer).toBeDefined()
  w.now += 61_000
  w.session = 'resumed'
  w.store['bond:resumed'] = w.store['bond:s1']
  delete w.store[LEASE]
  timer!.fire()
  await drain()
  expect([clears(w), w.submitted, slot(w, 'handover'), w.store[LEASE]]).toEqual([0, [], null, undefined])
})

test('a terminal draft timer cannot clear a different chat before its resume hook', async ($, on) => {
  const w = planWorld({ surfaces: ['terminal'], box: 'unfinished' })
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  const timer = w.afters?.find(t => t.ms === 10_000)
  expect(timer).toBeDefined()
  w.now += 10_000
  w.box = ''
  w.session = 'resumed'
  w.store['bond:resumed'] = w.store['bond:s1']
  delete w.store[LEASE]
  timer!.fire()
  await drain()
  expect([clears(w), w.submitted, w.fills, slot(w, 'handover')]).toEqual([0, [], [], null])
})

test('compaction in the sender keeps a queued clear for its first successor', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  await $.classic.SessionStart({ source: 'compact', session_id: w.session, cwd: w.cwd } as any)
  await cleared($, w)
  expect(w.submitted).toEqual([OK(SEED)])
})

test('a switch during a lease write leaves no live grant or prompt in the next chat', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  let release = () => {}
  w.storeGate = { op: 'set', key: LEASE, until: new Promise<void>(resolve => release = resolve) }
  const taking = cleared($, w)
  await drain()
  expect(w.storeGate).toBeUndefined()
  w.session = 's3'
  release()
  await taking
  expect([(w.store[LEASE] as any).at, w.submitted, w.fills]).toEqual([0, [], []])
})

test('an unrelated new session that starts first in the same folder must not take the intended tab prompt', async ($, on) => {
  const w = world()
  w.store[PROJECT] = TAB
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  expect(w.opened.length).toBe(1)
  w.session='unrelated-terminal'
  w.surfaces=['terminal']
  w.now+=2000
  w.startedAt=w.now
  await start($,w)
  await drain()
  expect(w.submitted).toEqual([])
  expect(w.store['chatSettings:unrelated-terminal']).toBeUndefined()
  expect([slot(w,'handover'), slot(w,'carry')]).toEqual([null,null])
})
test('a different chat clearing in the same folder must not take a wrapped clear', async ($,on)=>{
  const w=planWorld()
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w,'handover')).not.toBeNull()
  w.session='unrelated'
  w.startedAt=w.now+100
  await start($,w)
  await cleared($,w)
  expect(w.submitted).toEqual([])
  expect(slot(w,'handover')).not.toBeNull()
})
test('a retry after another clear must not send to a later successor', async ($,on)=>{
  const w=planWorld()
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  expect(slot(w,'handover')).not.toBeNull()
  w.refuseDeletes=6
  await cleared($,w)
  expect(slot(w,'handover')).not.toBeNull()
  w.refuseDeletes=0
  w.session='s3'
  w.startedAt=w.now+2000
  await $.classic.SessionStart({source:'clear',session_id:w.session,cwd:'C:/repo'} as any)
  w.now+=4000
  for(const t of (w.afters??[]).filter(t=>t.ms===3000)) t.fire()
  await drain()
  expect(w.submitted).toEqual([])
})
test('a refused clear never exports the message as an unaddressed tab', async ($,on)=>{
  const w=planWorld({refuseGoal:true})
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  expect([w.opened,slot(w,'handover'),slot(w,'carry')]).toEqual([[],null,null])
})
test('a shared record alone cannot authorize a clear even with the same previous session ID',async ($,on)=>{
  const w=planWorld()
  engine(on,w)
  await start($,w)
  w.store.handover={clear:{from:'s1',cwd:w.cwd,at:w.now,via:'clear',text:SEED,goal:null,file:'w.md'}}
  w.store.carry={clear:{from:'s1',cwd:w.cwd,at:w.now,settings:{mode:'all',threshold:100000,renew:'clear'}}}
  await cleared($,w)
  expect([w.submitted,w.store['chatSettings:s2']]).toEqual([[],undefined])
})
test('a later session cannot receive an already claimed clear',async ($,on)=>{
  const w=planWorld()
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  let release=()=>{}
  w.storeGate={op:'set',key:'bond:s2',until:new Promise<void>(r=>release=r)}
  const taking=cleared($,w)
  await drain()
  expect(w.storeGate).toBeUndefined()
  w.session='later'
  release()
  await taking
  await drain()
  expect(w.submitted).toEqual([])
})
test('a clear does not send after a different prompt while reading its record', async ($,on)=>{
  const w=planWorld()
  engine(on,w)
  await start($,w)
  await $.turn.complete(turn)
  await drain()
  let release=()=>{}
  w.storeGate={op:'set',key:'bond:s2',until:new Promise<void>(r=>release=r)}
  const taking=cleared($,w)
  await drain()
  expect(w.storeGate).toBeUndefined()
  await $.prompt.submit({text:'stop',origin:{kind:'composer'}} as any)
  release()
  await taking
  expect(w.submitted.filter(s=>s!=='stop')).toEqual([])
})

for (const why of ['wrong event', 'off', 'draft', 'settings refusal', 'altered record', 'missing version']) {
  test('a clear fails closed on ' + why, async ($, on) => {
    const w = planWorld()
    engine(on, w)
    w.omitVersion = why === 'missing version'
    await start($, w)
    await $.turn.complete(turn)
    await drain()
    expect(clears(w)).toBe(1)
    if (why === 'wrong event') await $.classic.SessionStart({ source:'clear',session_id:'unrelated',cwd:w.cwd } as any)
    if (why === 'off') w.store[AUTO] = { ...(w.store[AUTO] as object), on:false }
    if (why === 'draft') w.box = 'my draft'
    if (why === 'settings refusal') w.refuse = 'chatSettings:s2'
    if (why === 'altered record') {
      const key = Object.keys(w.store).find(k => k.startsWith('handover:'))!
      w.store[key] = { clear: { ...(slot(w, 'handover') as object), text: 'another task' } }
    }
    await cleared($, w)
    expect([w.submitted, w.fills]).toEqual([[], []])
  })
}

test('overlapping clears cannot transfer the request to the second recipient', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  let release = () => {}
  w.sessionGate = new Promise<void>(resolve => release = resolve)
  const first = cleared($, w)
  await drain()
  expect(w.sessionGate).toBeUndefined()
  w.session = 's3'
  await $.classic.SessionStart({ source: 'clear', session_id: 's3', cwd: w.cwd } as any)
  release()
  await first
  expect([w.submitted, w.fills, w.store['chatSettings:s3']]).toEqual([[], [], undefined])
})

test('a resume invalidates a queued clear even when returning to its source', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  expect(clears(w)).toBe(1)
  await $.classic.SessionStart({ source: 'resume', session_id: w.session, cwd: w.cwd } as any)
  await cleared($, w)
  expect([w.submitted, w.fills, w.store['chatSettings:s2']]).toEqual([[], [], undefined])
})

test('a delayed claim cannot switch taskpass back on after an explicit off', async ($, on) => {
  const w = planWorld()
  engine(on, w)
  await start($, w)
  await $.turn.complete(turn)
  await drain()
  w.refuseDeletes = 3
  await cleared($, w)
  const retry = w.afters?.find(t => t.ms === 3000)
  expect(retry).toBeDefined()
  await $.command.run({ command: 'taskpass', args: 'off', origin: { kind: 'composer' } } as any)
  await drain()
  for (const t of w.afters ?? []) if (t.ms === 20) t.fire()
  await drain()
  w.now += 3000
  retry!.fire()
  await drain()
  expect((w.store['chatSettings:s2'] as any).mode).toBe('off')
  expect([w.submitted, w.fills]).toEqual([[], []])
})

test('a double press of Clear and answer cannot queue a second clear', async ($, on) => {
  const w = planWorld()
  w.store[AUTO] = { ...(w.store[AUTO] as object), on:false }
  engine(on, w)
  await start($, w)
  await stop($, 'Question: I recommend: A — do you approve?')
  await Promise.all([press($, 'answer'), press($, 'answer')])
  expect(clears(w)).toBe(1)
  await cleared($, w)
  expect([w.fills.length, w.submitted.length]).toEqual([1,0])
})

// A chat's mode and threshold, and the Auto switch of its bound file: loaded, read and written.
import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

import type { AutoChat, BandSettings } from '../types'
import { autoHome, autoMoved, boundFile, homeDir } from './place.ts'
import { loadPlatform } from './platform.ts'
import { loadSound } from './sound.ts'
import { atOf, AUTO_DEFAULTS, autoKey, chatKey, DEFAULTS, projectKey, prune, saneAuto, saneStored, thrice } from './store.ts'

// one value under one key: the plugin scan wants each file that reads or writes a state value to name it in a const of its own
const settings: Atom<BandSettings> = atom({ plugin: 'taskpass', key: 'settings' } as const, DEFAULTS)
const autoChat: Atom<AutoChat> = atom({ plugin: 'taskpass', key: 'autoChat' } as const, AUTO_DEFAULTS)

// this chat's values: its own key, else its project's, else taskpass's; a value out of bounds counts as none
export async function loadSettings($: any): Promise<BandSettings> {
  let s: BandSettings | null = null
  try {
    s = saneStored(await $.store.get(chatKey(await $.session.id())))
  } catch {}
  if (s === null) {
    try {
      s = saneStored(await $.store.get(projectKey(await homeDir($))))
    } catch {}
  }
  // the old global default (off/50k) no control writes any more: gone, so no chat can fall back to it
  try {
    if ((await $.store.get('settings')) != null) await $.store.delete('settings')
  } catch {}
  const v = s ?? DEFAULTS
  await update($, settings, () => v)
  await loadSound($)
  await loadPlatform($)
  return v
}

export async function setAuto($: any, fn: (a: AutoChat) => AutoChat): Promise<void> {
  const file = await boundFile($)
  if (file === null) return
  // the store is shared by every window: the limit counts every chat of this file
  const key = autoKey(await autoHome($), file)
  const a = (await change($, key, fn).catch(() => null)) ?? fn(saneAuto(await $.store.get(key).catch(() => null)) ?? (await read($, autoChat)))
  autoMoved()
  await update($, autoChat, () => a)
}
// read, changed and written only over what was read, {1..5} tries: Auto counts each act, and a press of the person at that moment must
// not be lost to it, nor the act to the press. null = others wrote each time; it rejects when the store does
const TRIES = 5
async function change($: any, key: string, fn: (a: AutoChat) => AutoChat): Promise<AutoChat | null> {
  for (let i = 0; i < TRIES; i++) {
    const held: any = await thrice(() => $.store.get(key, { isVersioned: true }))
    const a = fn(saneAuto(held?.value) ?? (await read($, autoChat)))
    const r: any = await thrice(() => $.store.set(key, a, { ifVersion: held?.version }))
    if (r?.isSet === true) return a
  }
  return null
}
// an act of Auto, before it goes out: one that cannot be counted throws, and is not sent
export async function countAct($: any, fn: (a: AutoChat) => AutoChat): Promise<void> {
  const file = await boundFile($)
  const a = file === null ? null : await change($, autoKey(await autoHome($), file), fn)
  if (a === null) throw new Error('the act was not counted')
  autoMoved()
  await update($, autoChat, () => a)
}

export async function boundAuto($: any): Promise<AutoChat | null> {
  const file = await boundFile($)
  if (file === null) return null
  return saneAuto(await $.store.get(autoKey(await autoHome($), file)).catch(() => null)) ?? (await read($, autoChat))
}
export async function autoOn($: any): Promise<boolean> {
  return (await boundAuto($))?.on === true
}

// a click is this chat's own value and its project's default: a chat already running keeps what it has
export async function setSettings($: any, fn: (s: BandSettings) => BandSettings): Promise<void> {
  const s = fn(await read($, settings))
  await update($, settings, () => s)
  try {
    const at: number = await $.clock.now()
    await $.store.set(chatKey(await $.session.id()), { ...s, at })
    await $.store.set(projectKey(await homeDir($)), { ...s, at })
    await prune($, 'chatSettings:', atOf)
    await prune($, 'project:', atOf)
  } catch {}
}

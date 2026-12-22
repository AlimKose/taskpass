#!/usr/bin/env node
// Writes the turn-end tones to sounds/*.wav. Each tone is synthesised here from a few sine partials with a soft attack and
// exponential fades: mono, 16 bit, 22.05 kHz, at most 50 KB. No samples are copied from any other product. No random numbers
// and no clock: the same arguments give the same bytes.
//   node tools/make-tones.mjs [--out <dir>]    default: <plugin>/sounds
//   node tools/make-tones.mjs --selftest       builds in memory, checks header, size, peak, determinism
// Bounds: each file at most 50 KB (MAX_BYTES), peak at most 0.5 of full scale (quiet next to a system alert), exit 0 on
// success, 2 on a bad argument, 1 when the self test fails.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RATE = 22_050
const PEAK = 0.45
const MAX_BYTES = 50 * 1024
const ATTACK = 0.006
const TAIL = 0.04

function wav(pcm) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

// soft-glass: a struck glass, inharmonic partials, normalised by the sum of their shares. partial: frequency in Hz, share of
// the peak, decay time constant in seconds (a glass rings in its low partials)
function glass() {
  const SECONDS = 0.4
  const PARTIALS = [
    { hz: 1_046.5, amp: 1.0, tau: 0.14 },
    { hz: 2_433.5, amp: 0.42, tau: 0.09 },
    { hz: 4_447.0, amp: 0.2, tau: 0.055 },
    { hz: 6_940.0, amp: 0.08, tau: 0.035 },
  ]
  const n = Math.round(RATE * SECONDS)
  const sum = PARTIALS.reduce((s, p) => s + p.amp, 0)
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    let v = 0
    for (const p of PARTIALS) v += p.amp * Math.exp(-t / p.tau) * Math.sin(2 * Math.PI * p.hz * t)
    const rise = Math.min(1, t / ATTACK)
    const fall = Math.min(1, (SECONDS - t) / TAIL)
    const s = (v / sum) * PEAK * rise * Math.max(0, fall)
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32_767), i * 2)
  }
  return wav(pcm)
}

// a tone made of notes; a note starts at `at` seconds and is a set of partials. A partial with `to` glides from hz to
// `to` with time constant `glide` (a bubble's rising pitch). The mix is scaled so its largest sample is PEAK
function notes({ seconds, attack = ATTACK, peak = PEAK, list }) {
  const n = Math.round(RATE * seconds)
  const raw = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const T = i / RATE
    let v = 0
    for (const note of list) {
      const t = T - note.at
      if (t < 0) continue
      const rise = Math.min(1, t / attack)
      for (const p of note.partials) {
        // phase of f(t) = to + (hz - to) e^(-t/glide), integrated from 0
        const phase = p.to === undefined ? p.hz * t : p.to * t + (p.hz - p.to) * p.glide * (1 - Math.exp(-t / p.glide))
        v += rise * p.amp * Math.exp(-t / p.tau) * Math.sin(2 * Math.PI * phase)
      }
    }
    raw[i] = v * Math.max(0, Math.min(1, ((n - 1) / RATE - T) / TAIL))
  }
  let top = 0
  for (const v of raw) top = Math.max(top, Math.abs(v))
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (raw[i] / top) * peak)) * 32_767), i * 2)
  return wav(pcm)
}

// a bell-like note: the fundamental, its octave and a slightly sharp inharmonic partial, all fading
const bell = (at, hz, tau) => ({
  at,
  partials: [
    { hz, amp: 1, tau },
    { hz: hz * 2, amp: 0.18, tau: tau * 0.45 },
    { hz: hz * 2.76, amp: 0.1, tau: tau * 0.22 },
  ],
})
// a struck glass at another pitch, the soft-glass partial ratios
const strike = (at, hz) => ({
  at,
  partials: [
    { hz, amp: 1, tau: 0.12 },
    { hz: hz * 2.325, amp: 0.38, tau: 0.07 },
    { hz: hz * 4.25, amp: 0.14, tau: 0.04 },
  ],
})
// a wooden bar: the fundamental and the 4th and ~9th partials a tuned bar rings in, short
const bar = (at, hz) => ({
  at,
  partials: [
    { hz, amp: 1, tau: 0.13 },
    { hz: hz * 4, amp: 0.22, tau: 0.025 },
    { hz: hz * 9.2, amp: 0.05, tau: 0.008 },
  ],
})

// a plucked string: harmonic partials, the upper ones die fast (soft, no bite)
const pluck = (at, hz, tau) => ({
  at,
  partials: [
    { hz, amp: 1, tau },
    { hz: hz * 2, amp: 0.3, tau: tau * 0.5 },
    { hz: hz * 3, amp: 0.1, tau: tau * 0.25 },
  ],
})
// a music-box tooth: a high fundamental and one inharmonic overtone, short
const tooth = (at, hz) => ({
  at,
  partials: [
    { hz, amp: 1, tau: 0.16 },
    { hz: hz * 2.76, amp: 0.12, tau: 0.04 },
  ],
})

// file name (without .wav) -> bytes. taskpass's Tone list (src/sound.ts TONES) names each file it plays
export const TONES = {
  'soft-glass': () => glass(),
  // three soft bells going up a major triad, C6 E6 G6
  'three-notes': () => notes({ seconds: 0.75, list: [bell(0, 1_046.5, 0.22), bell(0.12, 1_318.5, 0.22), bell(0.24, 1_568.0, 0.26)] }),
  // two quick rising sine bubbles
  'bubble-pop': () =>
    notes({
      seconds: 0.3,
      attack: 0.003,
      list: [
        { at: 0, partials: [{ hz: 520, to: 1_100, glide: 0.025, amp: 1, tau: 0.045 }] },
        { at: 0.085, partials: [{ hz: 700, to: 1_500, glide: 0.02, amp: 0.8, tau: 0.05 }] },
      ],
    }),
  // one struck glass, E6, a long ring: the Glass of the list (own sound, not a copy of any product's)
  glass: () =>
    notes({
      seconds: 0.8,
      list: [
        {
          at: 0,
          partials: [
            { hz: 1_318.5, amp: 1, tau: 0.3 },
            { hz: 1_318.5 * 2.325, amp: 0.3, tau: 0.12 },
            { hz: 1_318.5 * 4.25, amp: 0.1, tau: 0.05 },
          ],
        },
      ],
    }),
  // the soft ones, peak 0.3 (quieter than the rest): a single low water drop
  drop: () => notes({ seconds: 0.35, attack: 0.004, peak: 0.3, list: [{ at: 0, partials: [{ hz: 380, to: 760, glide: 0.04, amp: 1, tau: 0.09 }] }] }),
  // three plucked strings rising, C5 E5 G5, slow and low
  harp: () => notes({ seconds: 0.9, attack: 0.008, peak: 0.3, list: [pluck(0, 523.3, 0.22), pluck(0.14, 659.3, 0.22), pluck(0.28, 784.0, 0.28)] }),
  // two music-box teeth, E6 then C6
  'music-box': () => notes({ seconds: 0.7, peak: 0.3, list: [tooth(0, 1_318.5), tooth(0.16, 1_046.5)] }),
  // one low round hum, C5, a slow attack: nearly a breath
  hum: () => notes({ seconds: 0.8, attack: 0.04, peak: 0.28, list: [{ at: 0, partials: [{ hz: 523.3, amp: 1, tau: 0.3 }, { hz: 1_046.6, amp: 0.15, tau: 0.15 }] }] }),
  // two glass strikes a fourth apart, G6 then C7
  crystal: () => notes({ seconds: 0.5, list: [strike(0, 1_568.0), strike(0.11, 2_093.0)] }),
  // two wooden notes, G5 then C6
  marimba: () => notes({ seconds: 0.5, list: [bar(0, 784.0), bar(0.1, 1_046.5)] }),
  // one warm bell, A5, with a hum an octave down and a minor third above
  'soft-bell': () =>
    notes({
      seconds: 0.9,
      list: [
        {
          at: 0,
          partials: [
            { hz: 440, amp: 0.25, tau: 0.45 },
            { hz: 880, amp: 1, tau: 0.4 },
            { hz: 1_047.2, amp: 0.3, tau: 0.25 },
            { hz: 1_760, amp: 0.25, tau: 0.18 },
            { hz: 2_411, amp: 0.12, tau: 0.09 },
          ],
        },
      ],
    }),
}

function selftest() {
  const bad = []
  for (const [name, make] of Object.entries(TONES)) {
    const a = make()
    const b = make()
    if (!a.equals(b)) bad.push(`${name}: two builds differ`)
    if (a.length > MAX_BYTES) bad.push(`${name}: size ${a.length} over ${MAX_BYTES}`)
    if (a.toString('ascii', 0, 4) !== 'RIFF' || a.toString('ascii', 8, 12) !== 'WAVE') bad.push(`${name}: bad header`)
    if (a.readUInt32LE(4) !== a.length - 8 || a.readUInt32LE(40) !== a.length - 44) bad.push(`${name}: bad lengths`)
    let peak = 0
    for (let i = 44; i < a.length; i += 2) peak = Math.max(peak, Math.abs(a.readInt16LE(i)))
    if (peak > 0.5 * 32_767 || peak < 0.2 * 32_767) bad.push(`${name}: peak ${peak}`)
    if (a.readInt16LE(44) !== 0 || a.readInt16LE(a.length - 2) !== 0) bad.push(`${name}: does not start and end at zero`)
    if (bad.length === 0) console.log(`ok ${name} ${a.length} bytes, peak ${peak}`)
  }
  if (bad.length > 0) console.log(`FAIL ${bad.join('; ')}`)
  return bad.length === 0
}

const args = process.argv.slice(2)
if (args.includes('--selftest')) process.exit(selftest() ? 0 : 1)
const at = args.indexOf('--out')
if (args.length > 0 && !(args.length === 2 && at === 0 && args[1] !== undefined && !args[1].startsWith('--'))) {
  console.error('usage: make-tones.mjs [--out <dir>] | --selftest')
  process.exit(2)
}
const dir = at === 0 ? args[1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sounds')
fs.mkdirSync(dir, { recursive: true })
for (const [name, make] of Object.entries(TONES)) {
  const out = path.join(dir, `${name}.wav`)
  fs.writeFileSync(out, make())
  console.log(`${out} ${fs.statSync(out).size} bytes`)
}

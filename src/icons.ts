// The row's drawings: the logo, the ring and the running badge.

// VS Code's own link blue, a raw color since no theme key names it
export const HELP_BLUE = '#3794FF'
// TP with a check mark and a ticket, brand/taskpass-mark.svg cropped to its edges. Drawn as an image, so the colour is fixed, not the theme's:
// 3:1 or more on Dark Modern's #1F1F1F and on white
export const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="1.5 4.85 21 14.3"><path d="M1.5 4.851L14.138 4.851L11.432 7.864L8.572 7.864L8.572 11.081L6.887 9.523L5.355 11.055L5.355 7.864L1.5 7.864ZM5.355 13.915L8.572 17.03L8.572 19.149L5.355 19.149ZM15.415 4.851L17.381 4.851A5.119 5.119 0 0 1 17.381 15.089L14.828 15.089L14.828 19.149L11.636 19.149L11.636 14.017L13.398 12.102L18.938 12.102A0.357 0.357 0 0 0 19.296 11.745L19.296 10.877A0.906 0.906 0 0 1 19.296 9.064L19.296 8.221A0.357 0.357 0 0 0 18.938 7.864L13.321 7.864L13.321 9.013L14.215 9.804L8.726 15.804L5.279 12.511L6.887 10.826L8.649 12.46Z" fill="#EF1826"/></svg>`
export const LOGO_W = 19
export const LOGO_H = 13
// the turn-end alarm: a blue alarm clock whose bells shake it, then a rest (SMIL in an image: no timer, no redraw). An image takes
// no press (webview 2.1.352 drops an Svg inside a Button, a Box takes no press), so an × button beside it stops it
export const RING_W = 18
export const RING_H = 18
const RING_DEG = 14
const RING_S = 1.8
const RING_SHAKE = [0, RING_DEG, -RING_DEG, RING_DEG, -RING_DEG, RING_DEG, 0, 0].map(d => `${d} 9 10`).join(';')
const RING_TIMES = '0;0.07;0.17;0.27;0.37;0.47;0.55;1'
export const RING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RING_W} ${RING_H}"><g fill="none" stroke="${HELP_BLUE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><animateTransform attributeName="transform" type="rotate" values="${RING_SHAKE}" keyTimes="${RING_TIMES}" dur="${RING_S}s" repeatCount="indefinite"/><circle cx="9" cy="10.5" r="5"/><path d="M9 7.8V10.5L10.9 11.7M5.6 14.4L4.3 16M12.4 14.4L13.7 16M9 5.3V3.4"/><path data-part="bells" fill="${HELP_BLUE}" stroke-width="1" d="M2.3 6.6A2.9 2.9 0 0 1 6.5 2.9ZM15.7 6.6A2.9 2.9 0 0 0 11.5 2.9Z"/></g></svg>`
// the badge that stands for "running" on VS Code: a green gear one row button high that turns, the count of running jobs still
// in its hole; past 99 the gear stays empty and "99+" stands beside it. A Button keeps only the text of its children and a Box
// takes no press (webview 2.1.314), so it is drawn, not composed. SMIL in an image (SvgProps): it turns by itself, no timer and
// no redraw. An image cannot read the theme, so the green is fixed (checked on dark and light in Edge); it reads no font of the
// chat either, so it names one.
const RUN_GREEN = '#3FB950'
export const BADGE_H = 18
const BADGE_MAX = 99
const BADGE_DIGIT = 7
// a Button keeps only the plain text of its children, so a coloured text is a drawing with a small button beside it. It moves by
// itself (SMIL: no timer, no redraw), names no font so the webview gives it the chat's, and textLength holds its width in any
// font. The colours are fixed: 3:1 or more on Dark Modern's #1F1F1F and on white
const FLASH_RED = '#E5484D'
const FLASH_YELLOW = '#B7791F'
const FLASH_GREEN = '#2E9E44'
const FLASH_FONT = 12
const FLASH_CHAR = 6.6
const textWidth = (text: string) => Math.ceil(text.length * FLASH_CHAR)
const flashText = (text: string, x: number, y: number, fill: string, inner: string, weight = 600) =>
  `<text x="${x}" y="${y}" dominant-baseline="central" font-size="${FLASH_FONT}" font-weight="${weight}" textLength="${textWidth(text)}" lengthAdjust="spacingAndGlyphs" fill="${fill}">${text}${inner}</text>`
// the plan check on the Auto text: red below 50 %, yellow from there, green at 100. The text flashes once each 3 s, three
// times when it is done (far under the three a second of WCAG 2.3.1); the line under it is as long as the percent
const CHECK_W = 1.5
const SLOW_FLASH = '<animate attributeName="opacity" values="1;1;0.15;1" keyTimes="0;0.8;0.9;1" dur="3s" repeatCount="indefinite"/>'
export function checkMark(pct: number | null): { source: string; width: number; alt: string } {
  const alt = pct === null ? 'Auto: plan not ready' : `Auto ${pct}%`
  const color = pct === null || pct < 50 ? FLASH_RED : pct < 100 ? FLASH_YELLOW : FLASH_GREEN
  const width = textWidth(alt)
  const flash = pct === 100 ? '<animate attributeName="opacity" values="1;0.2;1" dur="1.6s" repeatCount="3"/>' : SLOW_FLASH
  const line = pct === null ? '' : `<path d="M0 ${BADGE_H - 1}H${width}" stroke="${color}" stroke-opacity="0.25" stroke-width="${CHECK_W}"/><path d="M0 ${BADGE_H - 1}H${(width * pct) / 100}" stroke="${color}" stroke-width="${CHECK_W}"/>`
  return { source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${BADGE_H}">${flashText(alt, 0, GEAR_C - 1, color, flash)}${line}</svg>`, width, alt }
}
// a word in green beside its own button: the ticked Accept
export const greenWord = (text: string) => ({ source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${textWidth(text)} ${BADGE_H}">${flashText(text, 0, GEAR_C, FLASH_GREEN, '', 400)}</svg>`, width: textWidth(text) })
// the Tasks text where taskpass cannot follow the plan: text and frame in red, one flash each 3 s
const ALARM_PAD = 6
export function tasksAlarm(text: string): { source: string; width: number } {
  const width = textWidth(text) + 2 * ALARM_PAD
  return { source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${BADGE_H}"><g>${SLOW_FLASH}<rect x="0.75" y="0.75" width="${width - 1.5}" height="${BADGE_H - 1.5}" rx="4" fill="none" stroke="${FLASH_RED}" stroke-width="1.5"/>${flashText(text, ALARM_PAD, GEAR_C, FLASH_RED, '')}</g></svg>`, width }
}
const GEAR_TEETH = 8
const GEAR_TURN_S = 6
const GEAR_C = BADGE_H / 2
// tooth tip, tooth root and the hole the count sits in, px from the centre
const GEAR_TIP = 9
const GEAR_ROOT = 7.7
const GEAR_HOLE = 6.4
const GEAR_FONT = 'Segoe UI, system-ui, sans-serif'
const gearAt = (r: number, t: number) => `${(GEAR_C + r * Math.cos(t)).toFixed(2)} ${(GEAR_C + r * Math.sin(t)).toFixed(2)}`
const GEAR_PATH = (() => {
  const half = Math.PI / GEAR_TEETH
  const teeth: string[] = []
  for (let i = 0; i < GEAR_TEETH; i++) {
    const t = (2 * i * Math.PI) / GEAR_TEETH
    teeth.push(gearAt(GEAR_ROOT, t - 0.62 * half), gearAt(GEAR_TIP, t - 0.38 * half), gearAt(GEAR_TIP, t + 0.38 * half), gearAt(GEAR_ROOT, t + 0.62 * half))
  }
  const h = GEAR_HOLE
  return `M${teeth.join('L')}Z M${GEAR_C + h} ${GEAR_C}A${h} ${h} 0 1 0 ${GEAR_C - h} ${GEAR_C}A${h} ${h} 0 1 0 ${GEAR_C + h} ${GEAR_C}Z`
})()
const GEAR = `<path d="${GEAR_PATH}" fill="${RUN_GREEN}" fill-rule="evenodd"><animateTransform attributeName="transform" type="rotate" from="0 ${GEAR_C} ${GEAR_C}" to="360 ${GEAR_C} ${GEAR_C}" dur="${GEAR_TURN_S}s" repeatCount="indefinite"/></path>`
// one digit at 10 px, two at 8 px in the hole; 99+ at 10 px beside the gear (1 px under the old sizes)
const BADGE_FONT = 10
const BADGE_FONT_TWO = 8
export function runBadge(n: number): { source: string; width: number } {
  const past = n > BADGE_MAX
  const count = past ? `${BADGE_MAX}+` : `${n}`
  const width = past ? BADGE_H + 2 + count.length * BADGE_DIGIT : BADGE_H
  const text = past
    ? `<text x="${width}" y="${GEAR_C}" dominant-baseline="central" text-anchor="end" font-size="${BADGE_FONT}" font-weight="600" font-family="${GEAR_FONT}" fill="${RUN_GREEN}">${count}</text>`
    : `<text x="${GEAR_C}" y="${GEAR_C}" dominant-baseline="central" text-anchor="middle" font-size="${count.length === 1 ? BADGE_FONT : BADGE_FONT_TWO}" font-weight="700" font-family="${GEAR_FONT}" fill="${RUN_GREEN}">${count}</text>`
  return { source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${BADGE_H}">${GEAR}${text}</svg>`, width }
}

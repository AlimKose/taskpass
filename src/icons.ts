// The row's drawings: the logo, the ring and the running badge.

// VS Code's own link blue, a raw color since no theme key names it
export const HELP_BLUE = '#3794FF'
// an open ring and the dot leaving it: a chat ends, its work goes on. Drawn as an image, so the colour is fixed, not the theme's
export const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M11.5 3.5a6 6 0 1 0 0 9" fill="none" stroke="${HELP_BLUE}" stroke-width="2" stroke-linecap="round"/><circle cx="12.5" cy="8" r="2" fill="${HELP_BLUE}"/></svg>`
export const LOGO_PX = 13
// the attention ring: a blue ring of 8 stripes hung from a short line, swinging from its top like the gear turns (SMIL in an
// image: no timer, no redraw). An image takes no press (webview 2.1.352 drops an Svg inside a Button, a Box takes no press), so
// an × button beside it stops it
export const RING_W = 20
export const RING_H = 16
const RING_R = 4.5
const RING_STRIPES = 8
const RING_SWING_DEG = 16
const RING_SWING_S = 1.2
const RING_DASH = (2 * Math.PI * RING_R) / RING_STRIPES
export const RING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RING_W} ${RING_H}"><g><animateTransform attributeName="transform" type="rotate" values="-${RING_SWING_DEG} 10 1;${RING_SWING_DEG} 10 1;-${RING_SWING_DEG} 10 1" dur="${RING_SWING_S}s" repeatCount="indefinite"/><path d="M10 1V5" stroke="${HELP_BLUE}" stroke-width="1.5" stroke-linecap="round"/><circle cx="10" cy="9.5" r="${RING_R}" fill="none" stroke="${HELP_BLUE}" stroke-width="2" stroke-dasharray="${(RING_DASH * 0.6).toFixed(3)} ${(RING_DASH * 0.4).toFixed(3)}"/></g></svg>`
// the badge that stands for "running" on VS Code: a green gear one row button high that turns, the count of running jobs still
// in its hole; past 99 the gear stays empty and "99+" stands beside it. A Button keeps only the text of its children and a Box
// takes no press (webview 2.1.314), so it is drawn, not composed. SMIL in an image (SvgProps): it turns by itself, no timer and
// no redraw. An image cannot read the theme, so the green is fixed (checked on dark and light in Edge); it reads no font of the
// chat either, so it names one.
const RUN_GREEN = '#3FB950'
export const BADGE_H = 18
const BADGE_MAX = 99
const BADGE_DIGIT = 7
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

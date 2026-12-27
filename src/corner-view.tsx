// Runs where the terminal draws, not in the hooks module: draws the line it is given and posts the id of the part a click fell on.
type Span = { t: string; id?: string; color?: string; bold?: true }

// the block cursor beside the count of what runs: half a second lit, half a second dark
const BLINK_MS = 500
const flashing = new WeakMap<object, () => void>()

// a blank cell of a float lets a click fall through to what is under it (measured on 2.1.357), so a space inside a part that takes
// clicks is drawn as a no-break space
const NBSP = '\u00a0'
const shown = (s: Span): string => (s.id === undefined ? s.t : s.t.replaceAll(' ', NBSP))

const isStill = (surface: any): boolean => !surface.isWindowFocused || surface.isMotionReduced

function flash(surface: any, on: boolean): void {
  const stop = flashing.get(surface)
  if (on === (stop !== undefined)) return
  if (stop !== undefined) {
    stop()
    flashing.delete(surface)
    return
  }
  flashing.set(surface, surface.every(BLINK_MS, () => {
    if (isStill(surface)) return
    surface.setState({ dark: surface.state?.dark !== true })
  }))
}
// only the cursor goes dark: the number stands, and so do the width of the line and the places of its clicks
const blinked = (s: Span, dark: boolean): Span => (dark && s.id === 'busy' ? { ...s, t: s.t.replace('█', ' ') } : s)

export default function Corner(props: any, surface: any) {
  const { Box, Text } = surface.elements
  const line: Span[] = props.line
  flash(surface, line.some(s => s.id === 'busy'))
  surface.onPointer((e: { type: string; x: number; button?: string }) => {
    if (e.type !== 'down' || (e.button !== undefined && e.button !== 'left')) return
    let left = e.x
    for (const s of line) {
      left -= s.t.length
      if (left < 0) return void (s.id !== undefined && surface.post({ press: s.id }))
    }
  })
  const dark = !isStill(surface) && surface.state?.dark === true
  return (
    <Box>
      <Text>
        {line.map((s, i) => (
          <Text key={`part-${i}`} color={s.color} bold={s.bold} dimColor={s.color === undefined ? true : undefined}>
            {shown(blinked(s, dark))}
          </Text>
        ))}
      </Text>
    </Box>
  )
}

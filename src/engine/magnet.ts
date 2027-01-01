import { clamp, R, type Sphere } from './contact'

// Speed-proportional current produces quadratic drag opposing translation
// and spin. Integrate dv/ds = -k v over the portion of the step on the
// strip. Neither return heading nor speed is prescribed.
export function brake(b: Sphere, dt: number, k: number, prevY: number, start: number, end: number) {
  const y0 = Math.min(prevY, b.y)
  const y1 = Math.max(prevY, b.y)
  if (y0 > end || y1 < start) return
  const fraction = y1 > y0 ? (Math.min(y1, end) - Math.max(y0, start)) / (y1 - y0) : 1
  const drag = Math.exp(-k * dt * fraction * Math.hypot(b.vx, b.vy, b.vz))
  b.vx *= drag
  b.vy *= drag
  b.vz *= drag
  b.wx *= drag
  b.wy *= drag
  b.wz *= drag
}

// A pole beneath the rail pulls the steel down and toward its center.
// Late current buildup, lateral error and air under the ball all
// reduce the available braking distance.
// Eddy losses bleed off speed and spin. Resolve the pull before surface
// contact so the rail carries the extra normal load.
export function driveMagnet(
  b: Sphere,
  pole: { x: number; y: number; z: number },
  poleRadius: number,
  coil: { current: number },
  powered: boolean,
  dt: number,
) {
  // Rise and decay of the coil current. Force scales with its square.
  const tau = powered ? 0.006 : 0.003
  coil.current += (Number(powered) - coil.current) * (1 - Math.exp(-dt / tau))
  const x = pole.x - b.x,
    y = pole.y - b.y,
    z = pole.z - b.z
  const distance = x * x + y * y + z * z
  const field = (coil.current * clamp(1 - (distance - R * R) / (poleRadius * poleRadius))) ** 2
  if (!field) return false
  const pull = 2800 * field * dt
  const drag = Math.exp(-64 * field * dt)
  const spin = Math.exp(-28 * field * dt)
  b.vx = (b.vx + x * pull) * drag
  b.vy = (b.vy + y * pull) * drag
  b.vz = (b.vz + z * pull) * drag
  b.wx *= spin
  b.wy *= spin
  b.wz *= spin
  return true
}

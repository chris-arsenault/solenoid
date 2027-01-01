import type { Ball, Physics } from './physics'
import { clamp, contact, edge } from './contact'
import { R, glass, rightMouth } from './table'

// Sections cut across a ribbon of steel. Wire centers are (x,y) ± (nx,ny) w/2.
// Heights are normal to the cabinet, before the 6.5° pitch is applied.
export interface Section {
  x: number
  y: number
  z: number
  w: number
  nx: number
  ny: number
}

export interface RampState {
  lift?: number // entrance switch passed, awaiting the corresponding summit
  fork?: boolean // qualified east shot, awaiting a single exit switch
  pole?: { side: number; current: number; reported: boolean }
}

function cuts(n: number, at: (t: number) => Section) {
  return Array.from({ length: n + 1 }, (_, i) => at(i / n))
}

function downhill(x: number, y: number, z: number, w: number): Section {
  return { x, y, z, w, nx: -1, ny: 0 }
}

const smooth = (t: number) => t * t * (3 - 2 * t)

function makeRamp(east: boolean) {
  const x = east ? 446 : 131
  const y = east ? 173 : 240
  const r = east ? 45 : 47.5
  const top = east ? 86 : 76
  const entrance = east ? (rightMouth.left + rightMouth.right) / 2 : 150
  const width = east ? rightMouth.right - rightMouth.left : 70
  const rise = cuts(28, (t) => ({
    x: x + (entrance - x) * (1 - t) ** 2,
    y: 465 + (y - 465) * t,
    z: (top - 4) * smooth(t),
    w: 48 + (width - 48) * (1 - t) ** 2,
    nx: 1,
    ny: 0,
  }))
  const bend = cuts(32, (t) => {
    const nx = Math.cos(Math.PI * t)
    const ny = (east ? 1 : -1) * Math.sin(Math.PI * t)
    return {
      x: x + (east ? 1 : -1) * r * (1 - nx),
      y: y - r * Math.abs(ny),
      z: top - 4 * nx * nx,
      w: 48,
      nx,
      ny,
    }
  })
  const end = east ? 222 : 265
  const hold = cuts(6, (t) =>
    downhill(east ? 536 : 36, y + (end - y) * t, top - 4 - (east ? 4 : 1) * t, 48 - 8 * t),
  )
  const lift = [...rise, ...bend.slice(1), ...hold.slice(1)]
  const magnet = lift[lift.length - 1]

  // One continuous floor across the fork. The paddle closes a branch by
  // pushing against the ball, even when the ball approached off-center.
  const fork = east ? cuts(12, (t) => downhill(536 + 24 * t, 222 + 84 * t, 78 - 6 * t, 40 + 48 * t)) : []
  const upper = east
    ? cuts(20, (t) => {
        const x = 536 - 21.5 * t * t * (1.36 - 0.36 * t)
        return downhill(x, 306 + 100 * t, 72 - 8 * t - 52 * t * t + 26 * t * t * t, 40 - 5 * smooth(t))
      })
    : []

  const start = east ? 306 : end
  const h = east ? 72 : magnet.z
  const outer = cuts(42, (t) => {
    const u = clamp(1.65 * t)
    return downhill(
      east ? 580 - 26 * smooth(u) : 36 - 14 * smooth(u),
      start + (660 - start) * t,
      h - (h - 57) * t,
      (east ? 48 : 40) - (east ? 12 : 4) * t,
    )
  })
  // Horizontal cuts widen in the lower S to keep the *normal* width
  // sufficient for a 27 mm ball between 4 mm diameter wires.
  const elbow = cuts(28, (t) => {
    const slope = (87 * 6 * t * (1 - t)) / 132
    return downhill(
      east ? 554 - 87 * smooth(t) : 22 + 87 * smooth(t),
      660 + 132 * t,
      57 - 8 * t - 7 * t * t,
      (36 - 2 * t) * Math.sqrt(1 + slope * slope),
    )
  })
  const lip = cuts(4, (t) => downhill(east ? 467 : 109, 792 + 16 * t, 42 - 4 * t, 34))
  return {
    lift,
    // Slope of the clear approach shield from glass to the cage at
    // the first turn. The mouth is open over its full height.
    roofSlope: (glass - (bend[0].z + 38)) / (rise[0].y - bend[0].y),
    magnet,
    // The shallower west turn keeps the ball closer to the pole. Use a
    // narrower pole piece there so an energetic transfer can still run on.
    poleRadius: east ? 9.25 : 8.75,
    fork,
    upper,
    brake: lip[2],
    return: [...outer, ...elbow.slice(1), ...lip.slice(1)],
  }
}

export const ramps = [makeRamp(false), makeRamp(true)]

const pivot = { x: 556, y: 306, z: 72 }
export function blade(upper: boolean) {
  return [pivot, upper ? { x: 556, y: 306 - Math.hypot(40, 82), z: 78 } : { x: 516, y: 224, z: 78 }]
}

export function inDiverter(b: Ball) {
  return b.z > 55 && b.x > 498 && b.y > 195 && b.y < 324
}

// A ball can pass underneath without blocking the motor. Keep the blade
// physically latched until the last elevated ball leaves the swept area.
export function updateDiverter(machine: Physics) {
  const requested = !machine.disabled && machine.divertEast
  if (machine.upperRoute === requested || machine.balls.some(inDiverter)) return
  machine.upperRoute = requested
  machine.hit('gate', 1, 0.7, 0.9, -1)
}

const wireRadius = 2
function wire(c: Section, sign: number) {
  return { x: c.x + (sign * c.nx * c.w) / 2, y: c.y + (sign * c.ny * c.w) / 2 }
}

interface Patch {
  a: Section
  b: Section
  roofSlope: number
  minZ: number
  maxZ: number
  left: ReturnType<typeof wire>
  leftEnd: ReturnType<typeof wire>
  right: ReturnType<typeof wire>
  rightEnd: ReturnType<typeof wire>
}

// Broad phase for the 1 ms solver. Adjacent track cuts and both their
// side rails are looked up together. Overlapping decks remain independent.
const cells: Patch[][] = Array.from({ length: 13 * 18 }, () => [])
const cell = (x: number, y: number) => Math.floor(x / 50) + 13 * Math.floor(y / 50)
for (const ramp of ramps) {
  for (const strip of [ramp.lift, ramp.fork, ramp.return, ramp.upper]) {
    for (let i = 1; i < strip.length; i++) {
      const a = strip[i - 1],
        b = strip[i]
      const rising = strip === ramp.lift && a.nx === 1 && b.nx === 1
      const p = {
        a,
        b,
        roofSlope: rising ? ramp.roofSlope : 0,
        minZ: Math.min(a.z, b.z) - R - 3,
        maxZ: rising ? glass : Math.max(a.z, b.z) + 39 + R,
        left: wire(a, -1),
        leftEnd: wire(b, -1),
        right: wire(a, 1),
        rightEnd: wire(b, 1),
      }
      const xs = [p.left.x, p.leftEnd.x, p.right.x, p.rightEnd.x]
      const ys = [p.left.y, p.leftEnd.y, p.right.y, p.rightEnd.y]
      for (
        let x = Math.max(0, Math.floor((Math.min(...xs) - 18) / 50));
        x * 50 <= Math.max(...xs) + 18;
        x++
      ) {
        for (let y = Math.floor((Math.min(...ys) - 18) / 50); y * 50 <= Math.max(...ys) + 18; y++) {
          cells[x + 13 * y].push(p)
        }
      }
    }
  }
}

// Locate the sphere over the strip between the cuts. Signed cut distances
// give the height interpolation and its derivatives, including in a U-turn.
function surface(b: Ball, p: Patch) {
  const a = p.a,
    c = p.b
  const u = (b.x - a.x) * a.ny - (b.y - a.y) * a.nx
  const v = (b.y - c.y) * c.nx - (b.x - c.x) * c.ny
  if (u < 0 || v < 0 || u + v < 0.001) return false
  const t = u / (u + v)
  const nx = a.nx + (c.nx - a.nx) * t,
    ny = a.ny + (c.ny - a.ny) * t
  const across = (b.x - a.x - (c.x - a.x) * t) * nx + (b.y - a.y - (c.y - a.y) * t) * ny
  if (Math.abs(across) > (a.w + (c.w - a.w) * t) / 2) return false
  const height = a.z + (c.z - a.z) * t
  const slope = (c.z - a.z) / (u + v)
  const nz = 1 / Math.sqrt(1 + slope * slope)
  const gap = (b.z - height) * nz
  if (gap < 0) {
    if (gap > -R - 2) contact(b, ny * slope * nz, -nx * slope * nz, -nz, R + 2 + gap, 0.14, 0.05)
    return true
  }
  if (gap < R) contact(b, -ny * slope * nz, nx * slope * nz, nz, R - gap, 0.04, 0.11)
  // An airborne entrance meets the underside of the approach shield
  // before the first turn. Beyond that, the cage follows the track.
  if (p.roofSlope) {
    const scale = 1 / Math.hypot(1, p.roofSlope)
    const clearance = (glass + (b.y - 465) * p.roofSlope - b.z) * scale
    if (clearance < R) contact(b, 0, p.roofSlope * scale, -scale, R - clearance, 0.15, 0.05)
  } else if (height > 23 && gap > 38 - R)
    contact(b, ny * slope * nz, -nx * slope * nz, -nz, gap - 38 + R, 0.15, 0.05)
  return true
}

function sideRails(b: Ball, p: Patch) {
  if (b.z < p.minZ + 3) return 0
  const l = edge(b, p.left.x, p.left.y, p.leftEnd.x, p.leftEnd.y, wireRadius, 0.15, 0.045)
  const r = edge(b, p.right.x, p.right.y, p.rightEnd.x, p.rightEnd.y, wireRadius, 0.15, 0.045)
  return Math.max(l, r)
}

// Speed-proportional current produces quadratic drag opposing translation
// and spin. Integrate dv/ds = -k v over the portion of the step on the
// strip. Neither return heading nor speed is prescribed.
function brake(b: Ball, dt: number, k: number, prevY: number, start: number, end: number) {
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
function attract(b: Ball, ramp: (typeof ramps)[number], current: number, dt: number) {
  const { magnet: pole, poleRadius } = ramp
  const x = pole.x - b.x,
    y = pole.y - b.y,
    z = pole.z - b.z
  const distance = x * x + y * y + z * z
  const field = (current * clamp(1 - (distance - R * R) / (poleRadius * poleRadius))) ** 2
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

// The opto powers the magnet. A capture indication leaves the steel
// free to roll, respond to nudges or be knocked out by another ball.
export function rampField(b: Ball, dt: number, machine: Physics) {
  const coil = b.pole
  if (!coil) return
  const held = b.held === 'hold'
  const powered =
    machine.captureRamp && !machine.disabled && (held || (!coil.reported && machine.holdSide < 0))
  // Rise and decay of the coil current. Force scales with its square.
  const tau = powered ? 0.006 : 0.003
  coil.current += (Number(powered) - coil.current) * (1 - Math.exp(-dt / tau))
  const ramp = ramps[coil.side]
  const m = ramp.magnet
  const inside = attract(b, ramp, coil.current, dt)
  if (!inside || coil.current < 0.001) b.pole = undefined
  if (coil.reported) {
    if (held && (!inside || !powered)) machine.releaseHolds()
    return
  }

  // Resolve the shot once it settles near the pole or passes through.
  // This allows two near-simultaneous approaches to make a pair.
  const caught = inside && powered
  if (caught && (Math.hypot(b.x - m.x, b.y - m.y) >= 5 || Math.hypot(b.vx, b.vy, b.vz) >= 110)) return
  coil.reported = true
  const pan = clamp((b.x - 288) / 288, -1, 1)
  machine.hit('ramp', coil.side, 1, pan, b.id)
  if (caught) {
    b.held = 'hold'
    b.slot = coil.side
    machine.hit('hold', coil.side, 1, pan, b.id)
  }
}

export function rampContact(
  b: Ball,
  prevX: number,
  prevY: number,
  prevZ: number,
  dt: number,
  machine: Physics,
) {
  if (b.y > 835) return
  const local = cells[cell(b.x, b.y)]
  if (!local?.length) return
  const pan = clamp((b.x - 288) / 288, -1, 1)
  let touching = false,
    impact = 0
  for (const p of local) {
    // The solid ascent has clear side panels up to the glass. The turns
    // and descending cages have open space for traffic above and below.
    if (b.z < p.minZ || b.z > p.maxZ) continue
    impact = Math.max(impact, sideRails(b, p))
    if (!touching) touching = surface(b, p)
  }
  if (inDiverter(b)) {
    const [a, c] = blade(machine.upperRoute)
    impact = Math.max(impact, edge(b, a.x, a.y, c.x, c.y, wireRadius, 0.1, 0.045))
  }
  if (impact > 320 && b.noise <= 0) {
    b.noise = 0.04
    machine.hit('wall', 0, Math.min(1, impact / 2200), pan, b.id)
  }
  if (machine.disabled) return

  // Short braking strips at each wireform exit take the remaining force
  // off a hard return before the ball drops into the inlane.
  if (b.z > 38 && b.y > 780) {
    const strip = ramps[b.x < 288 ? 0 : 1].brake
    if (Math.abs(b.x - strip.x) < strip.w / 2) brake(b, dt, 0.0295, prevY, strip.y - 8, strip.y + 8)
  }
  if (prevY >= 465 && b.y < 465) {
    const t = (prevY - 465) / (prevY - b.y)
    const x = prevX + t * (b.x - prevX)
    const z = prevZ + t * (b.z - prevZ)
    const side = x < 288 ? 0 : 1
    const entrance = ramps[side].lift[0]
    if (z < 34 && Math.abs(x - entrance.x) < entrance.w / 2) b.lift = side
  }
  if (b.y >= 465) {
    b.lift = undefined
    b.fork = false
  }
  if (b.lift !== undefined) {
    const i = b.lift
    const m = ramps[i].magnet
    if (Math.abs(b.x - m.x) < 18 && b.z > m.z) brake(b, dt, 0.042, prevY, m.y - 38, m.y)
    // With a ball parked, the second opto opens the brake before contact.
    const y = m.y - (machine.holdSide === i ? 32 : 0)
    // Test the occupied region too. The second ball may already be over
    // that opto when its neighbor reaches the magnetic latch.
    if (b.y > prevY && b.y > y && Math.abs(b.x - m.x) < 16 && b.z > m.z) {
      b.lift = undefined
      b.fork = i === 1
      if (machine.captureRamp && machine.holdSide < 0) b.pole = { side: i, current: 0, reported: false }
      else machine.hit('ramp', i, 1, pan, b.id)
    }
  }
  if (b.fork && prevY <= pivot.y && b.y > pivot.y && b.z > pivot.z) {
    b.fork = false
    if (b.x < pivot.x) machine.hit('divert', 1, 1, pan, b.id)
  }
}

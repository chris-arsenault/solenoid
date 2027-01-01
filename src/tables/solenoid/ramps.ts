import { clamp, edge } from '../../engine/contact'
import { brake, driveMagnet } from '../../engine/magnet'
import { cuts, downhill, RampTrack, smooth, wireRadius } from '../../engine/ramps'
import type { Ball, Physics } from './physics'
import { glass, length, rightMouth, width } from './table'

export interface RampState {
  lift?: number // entrance switch passed, awaiting the corresponding summit
  fork?: boolean // qualified east shot, awaiting a single exit switch
  pole?: { side: number; current: number; reported: boolean }
}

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
    rise,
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

const track = new RampTrack(width, length)
for (const ramp of ramps) {
  track.add(ramp.rise, glass)
  track.add(ramp.lift.slice(ramp.rise.length - 1))
  track.add(ramp.fork)
  track.add(ramp.return)
  track.add(ramp.upper)
}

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

// The opto powers the magnet. A capture indication leaves the steel
// free to roll, respond to nudges or be knocked out by another ball.
export function rampField(b: Ball, dt: number, machine: Physics) {
  const coil = b.pole
  if (!coil) return
  const held = b.held === 'hold'
  const powered =
    machine.captureRamp && !machine.disabled && (held || (!coil.reported && machine.holdSide < 0))
  const ramp = ramps[coil.side]
  const m = ramp.magnet
  const inside = driveMagnet(b, m, ramp.poleRadius, coil, powered, dt)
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
  const pan = clamp((b.x - 288) / 288, -1, 1)
  let impact = track.contact(b)
  if (impact === undefined) return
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

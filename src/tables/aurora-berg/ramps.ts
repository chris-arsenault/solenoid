import { clamp } from '../../engine/contact'
import { brake } from '../../engine/magnet'
import { cuts, RampTrack, smooth, type Section } from '../../engine/ramps'
import type { Ball, Physics } from './physics'
import { center, glass, length, width } from './table'

// ZERO MAGNETS: only the passive speed brake strip (`brake`) is used on the
// lower descent to settle fast shots onto the Upper-Right Terrace Flipper.
export interface RampState {
  bridgeStage: number // -1 = not on bridge, 0 = entered mouth, 1..3 = staged sensors crossed
}

interface Pt {
  x: number
  y: number
}

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}

function cubicTangent(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  const dx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x)
  const dy = 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y)
  const len = Math.hypot(dx, dy) || 1
  return { x: dx / len, y: dy / len }
}

// Convert a 2D curve with unit forward tangent (tx, ty) into a RampTrack Section.
// RampTrack requires nx = -ty, ny = +tx so signed cut distances u, v > 0.
function sectionAt(pt: Pt, tan: Pt, z: number, w: number): Section {
  return { x: pt.x, y: pt.y, z, w, nx: -tan.y, ny: tan.x }
}

function makeDiagonalBridge() {
  // 1. Climb from mid-left-center mouth (x = 165..245, y = 520, z = 0)
  //    diagonally UP-AND-RIGHT over the Omega Obelisk (304, 315) at z >= 58,
  //    reaching crest z = 84 near (495, 250).
  const r0 = { x: 205, y: 520 }
  const r1 = { x: 228, y: 340 }
  const r2 = { x: 360, y: 240 }
  const r3 = { x: 495, y: 250 }

  const rise = cuts(36, (t) => {
    const pt = cubic(r0, r1, r2, r3, t)
    const tan = cubicTangent(r0, r1, r2, r3, t)
    // Smooth lip at t = 0, reaches z = 61 mm directly over Obelisk (t = 0.50),
    // and levels cleanly at crest z = 84 mm approaching (495, 250).
    const z = 84 * smooth(clamp(t * 1.32))
    const w = 48 + 32 * (1 - t) ** 2
    return sectionAt(pt, tan, z, w)
  })

  // 2. Sweeping upper-right crest turn around (546, 275, z = 78) to (544, 294, z = 72).
  const q0 = r3
  const q1 = { x: 534, y: 253 }
  const q2 = { x: 548, y: 268 }
  const q3 = { x: 544, y: 294 }

  const turn = cuts(16, (t) => {
    const pt = cubic(q0, q1, q2, q3, t)
    const tan = cubicTangent(q0, q1, q2, q3, t)
    const z = 84 - 12 * smooth(t)
    const w = 48 - 4 * t
    return sectionAt(pt, tan, z, w)
  })

  // 3. Controlled descent exiting near (524, 354, z = 24) heading smoothly down-left
  //    directly onto the Upper-Right Terrace Flipper (524, 420).
  const d0 = q3
  const d1 = { x: 541, y: 314 }
  const d2 = { x: 533, y: 335 }
  const d3 = { x: 524, y: 354 }

  const drop = cuts(14, (t) => {
    const pt = cubic(d0, d1, d2, d3, t)
    const tan = cubicTangent(d0, d1, d2, d3, t)
    const z = 72 - 48 * t
    const w = 44 - 6 * t
    return sectionAt(pt, tan, z, w)
  })

  const all = [...rise, ...turn.slice(1), ...drop.slice(1)]

  // 3 staged prism climb sensor positions along the rise for physics & rendering.
  const sensors = [
    rise[9],  // stage 0: early rise (~(243, 412, z=25))
    rise[18], // stage 1: mid crossing directly over Omega Obelisk (~(308, 314, z=61))
    rise[33], // stage 2: summit crest approaching upper-right bend (~(460, 250, z=84))
  ] as const

  return {
    rise,
    turn,
    drop,
    all,
    mouth: { left: 165, right: 245, y: 520 },
    sensors,
  }
}

export const bridgeRamp = makeDiagonalBridge()

const track = new RampTrack(width, length)
track.add(bridgeRamp.rise, glass)
track.add(bridgeRamp.turn)
track.add(bridgeRamp.drop)

export function rampContact(
  b: Ball,
  prevX: number,
  prevY: number,
  prevZ: number,
  dt: number,
  machine: Physics,
) {
  if (b.y > 545 || b.y < 205 || b.x < 145 || b.x > 580) {
    if (b.y > 545 || b.z < 18) b.bridgeStage = -1
    return
  }

  const pan = clamp((b.x - center) / center, -1, 1)
  const impact = track.contact(b)
  if (impact === undefined) {
    if (b.z < 18) b.bridgeStage = -1
    return
  }

  if (impact > 320 && b.noise <= 0) {
    b.noise = 0.04
    machine.hit('wall', 0, Math.min(1, impact / 2200), pan, b.id)
  }

  // Passive eddy-current speed brake strip on the final descent so hard shots
  // settle cleanly onto the Upper-Right Terrace Flipper (zero magnets).
  if (b.x > 504 && b.x < 556 && b.z > 22 && b.y > 316 && b.y < 354) {
    brake(b, dt, 0.018, prevY, 322, 350)
  }

  if (machine.disabled) return

  // Detect entrance crossing into the diagonal bridge mouth (x = 165..245, y = 520).
  const { left, right, y: mouthY } = bridgeRamp.mouth
  if (prevY >= mouthY && b.y < mouthY) {
    const t = (prevY - mouthY) / (prevY - b.y)
    const x = prevX + t * (b.x - prevX)
    const z = prevZ + t * (b.z - prevZ)
    if (z < 30 && x >= left && x <= right) {
      b.bridgeStage = 0
    }
  }

  // Reset if ball rolls back out the entrance or drops back onto the playfield.
  if (b.y >= mouthY + 4 || (b.bridgeStage > 0 && b.z < 17)) {
    b.bridgeStage = -1
    return
  }

  // 3 staged prism climb sensors along the Diagonal Aurora Bridge.
  if (b.bridgeStage === 0 && b.z >= 20 && b.y <= 435 && b.x < 290) {
    b.bridgeStage = 1
    machine.hit('bridge', 0, 0.85, pan, b.id)
  } else if (b.bridgeStage === 1 && b.z >= 50 && b.x >= 292 && b.y <= 345) {
    b.bridgeStage = 2
    machine.hit('bridge', 1, 0.95, pan, b.id)
  } else if (b.bridgeStage === 2 && b.z >= 76 && b.x >= 455 && b.y <= 285) {
    b.bridgeStage = 3
    machine.hit('bridge', 2, 1, pan, b.id)
  }
}

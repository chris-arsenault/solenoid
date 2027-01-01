import { clamp, edge } from '../../engine/contact'
import type { Point2D } from '../../engine/cad'
import { brake } from '../../engine/magnet'
import { cuts, downhill, RampTrack, smooth, wireRadius, type Section } from '../../engine/ramps'
import type { Ball, Physics } from './physics'

// Playfield cabinet constants (kept local to avoid any circular init with table.ts).
const width = 660
const length = 1240
const glass = 156
const center = 304

// ZERO MAGNETS: only passive eddy-current speed-brake strips (`brake`) are used
// on wireform & chute exits so high-speed shots settle cleanly onto flippers/inlanes.
export interface RampState {
  prismStage: number // -1 = off, 0 = entered mouth, 1..3 = prism 0..2 crossed, 4 = awaiting west diverter
  bridgeStage: number // -1 = off, 0 = entered mouth, 1..3 = bridge 0..2 crossed
  veinStage: number // -1 = off, 0 = entered mouth, 1..3 = vein 0..2 crossed, 4 = awaiting east diverter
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

// Convert a 2D curve with forward unit tangent (tx, ty) into a RampTrack Section.
// RampTrack requires nx = -ty, ny = +tx so signed cut distances u, v > 0.
function sectionAt(pt: Pt, tan: Pt, z: number, w: number): Section {
  return { x: pt.x, y: pt.y, z, w, nx: -tan.y, ny: tan.x }
}

// ---------------------------------------------------------------------------
// Ramp 1: West Aurora Prism 3D Ramp (Sealed Left Bay x = 62..148, y = 76..474)
// ---------------------------------------------------------------------------
function makePrismRamp() {
  const bayPolygon: readonly Point2D[] = [
    [80, 474],
    [62, 438],
    [62, 76],
    [148, 88],
    [148, 474],
  ]

  const r0 = { x: 120, y: 474 }
  const r1 = { x: 118, y: 382 }
  const r2 = { x: 124, y: 268 }
  const r3 = { x: 125, y: 172 }

  const rise = cuts(30, (t) => {
    const pt = cubic(r0, r1, r2, r3, t)
    const tan = cubicTangent(r0, r1, r2, r3, t)
    const z = 82 * (0.42 * t + 0.58 * smooth(t))
    const w = 36 + 11 * (1 - t) ** 2
    return sectionAt(pt, tan, z, w)
  })

  // Generous R = 21 mm 180° left U-turn strictly inside Sealed Left Bay (x = 62..148):
  // center (104, 172), R = 21 -> exits at (83, 172, z = 79, w = 34), wires [66..100] inside [65..145]!
  const turn = cuts(24, (t) => {
    const a = Math.PI * t
    const pt = { x: 104 + 21 * Math.cos(a), y: 172 - 21 * Math.sin(a) }
    const tan = { x: -Math.sin(a), y: -Math.cos(a) }
    const z = 82 + 1.5 * Math.sin(a) - 3 * t
    const w = 36 - 2 * t
    return sectionAt(pt, tan, z, w)
  })

  const hold = cuts(6, (t) => downhill(83, 172 + 28 * t, 79 - 2 * t, 34))

  // Elevated diverter fork (z = 77 -> 72 mm) crossing high over x = 62 wall to (34.2, 290):
  // spans wires [0.8 .. 67.6] at y = 290 -> returnBranch [0.8..32.2] (x=16.5, w=31.4, footprint [-1.2..34.2]),
  // shelfBranch [36.3..67.7] (x=52, w=31.4, footprint [34.3..69.7] — strictly disjoint!).
  const fork = cuts(14, (t) =>
    downhill(83 - 48.8 * smooth(t), 200 + 90 * t, 77 - 5 * t, 34 + 32.8 * smooth(t)),
  )

  const diverterPivot = { x: 34.2, y: 290, z: 72 }

  // Diverter true (westShelfRoute): elevated Shelf Chute feeding Mid-Left Nightfall Shelf Flipper (58, 718).
  const s0 = { x: 52, y: 290 }
  const s1 = { x: 52, y: 478 }
  const s2 = { x: 52, y: 590 }
  const s3 = { x: 54, y: 656 }
  const shelfBranch = cuts(24, (t) => {
    const pt = cubic(s0, s1, s2, s3, t)
    const tan = cubicTangent(s0, s1, s2, s3, t)
    const z = t < 0.72 ? 72 - 16 * (t / 0.72) : 56 - 20 * smooth((t - 0.72) / 0.28)
    return sectionAt(pt, tan, z, 31.4)
  })

  // Diverter false: West Overhead Chrome Wireform in far-left outer gutter x = 16.5 (w = 31.4)
  // down to y = 838, then smooth 62mm downhill elbow (16.5, 838) -> (114, 900) + lip to y = 906!
  const outer = cuts(32, (t) => downhill(16.5, 290 + 548 * t, 72 - 20 * t, 31.4))
  const e0 = { x: 16.5, y: 838 }
  const e1 = { x: 16.5, y: 872 }
  const e2 = { x: 114, y: 874 }
  const e3 = { x: 114, y: 900 }
  const elbow = cuts(22, (t) => {
    const pt = cubic(e0, e1, e2, e3, t)
    const tan = cubicTangent(e0, e1, e2, e3, t)
    return sectionAt(pt, tan, 52 - 16 * t, 31.4)
  })
  const lip = cuts(4, (t) => downhill(114, 900 + 6 * t, 36 - t, 31.4))

  const lift = [...rise, ...turn.slice(1), ...hold.slice(1)]
  const returnBranch = [...outer, ...elbow.slice(1), ...lip.slice(1)]

  const sensors = [rise[8], rise[19], turn[14]] as const

  return {
    bayPolygon,
    rise,
    turn,
    hold,
    lift,
    fork,
    shelfBranch,
    returnBranch,
    all: lift,
    mouth: { left: 80, right: 148, y: 474 },
    diverterPivot,
    sensors,
  }
}

// ---------------------------------------------------------------------------
// Ramp 2: Aurora Sky-Bridge 3D Overpass (Sealed Right Bay x = 352..412 -> Terrace)
// ---------------------------------------------------------------------------
function makeDiagonalBridge() {
  const bayPolygon: readonly Point2D[] = [
    [352, 460],
    [352, 82],
    [480, 65],
    [550, 84],
    [550, 392],
    [482, 392],
    [412, 392],
    [412, 460],
  ]

  // Gently angled up-right (378 -> 389) along Lower-Left Flipper's natural forehand ray!
  // Reaches z = 109.5 mm by t = 0.50 (BEFORE entering veinRamp's X band x >= 414), so
  // trackMinZ = 93.0 mm > 88.0 mm = veinRamp trackMaxZ across every single crossing patch!
  const r0 = { x: 378, y: 460 }
  const r1 = { x: 385, y: 342 }
  const r2 = { x: 389, y: 212 }
  const r3 = { x: 466, y: 212 }

  const rise = cuts(36, (t) => {
    const pt = cubic(r0, r1, r2, r3, t)
    const tan = cubicTangent(r0, r1, r2, r3, t)
    const z =
      t <= 0.5
        ? 109.5 * (0.3 * (t / 0.5) + 0.7 * smooth(t / 0.5))
        : 109.5 + 0.5 * Math.sin(((t - 0.5) / 0.5) * Math.PI)
    const w = 36 + 6 * (1 - t) ** 2
    return sectionAt(pt, tan, z, w)
  })

  // Bends 90° down inside sealed right bay to x = 497 (footprint [479..515]) above Terrace Feed Pocket!
  const q0 = r3
  const q1 = { x: 492, y: 212 }
  const q2 = { x: 497, y: 228 }
  const q3 = { x: 497, y: 256 }

  const turn = cuts(14, (t) => {
    const pt = cubic(q0, q1, q2, q3, t)
    const tan = cubicTangent(q0, q1, q2, q3, t)
    const z = 109.5 - 21.5 * smooth(clamp((t - 0.35) / 0.65))
    const w = 36 - 4 * smooth(t)
    return sectionAt(pt, tan, z, w)
  })

  // Drops straight down x = 497 (y = 256 -> 386, z = 88 -> 36.2 mm, w = 32, footprint [479..515]) onto pivots[2]!
  const drop = cuts(14, (t) => downhill(497, 256 + 130 * t, 88 - 51.8 * t, 32))

  const all = [...rise, ...turn.slice(1), ...drop.slice(1)]
  const sensors = [rise[8], rise[18], rise[32]] as const

  return {
    bayPolygon,
    rise,
    turn,
    drop,
    all,
    mouth: { left: 352, right: 412, y: 460 },
    sensors,
  }
}

// ---------------------------------------------------------------------------
// Ramp 3: East Volcanic Fire-Vein 3D Ramp (Sealed Right Bay x = 412..550)
// ---------------------------------------------------------------------------
function makeVeinRamp() {
  const bayPolygon: readonly Point2D[] = [
    [412, 460],
    [412, 82],
    [480, 65],
    [550, 84],
    [550, 352],
    [464, 388],
    [464, 460],
  ]

  // Climbs straight up x = 438 (y = 460 -> 186, z = 0 -> 35.5 mm) cleanly under bridgeRamp (z = 110 mm)!
  const u0 = { x: 438, y: 460 }
  const u1 = { x: 438, y: 372 }
  const u2 = { x: 441, y: 270 }
  const u3 = { x: 443, y: 186 }

  const underpass = cuts(28, (t) => {
    const pt = cubic(u0, u1, u2, u3, t)
    const tan = cubicTangent(u0, u1, u2, u3, t)
    const z = 34.5 * smooth(clamp(t / 0.36)) + 1.0 * clamp((t - 0.36) / 0.64)
    const w = 36 + 3 * (1 - t) ** 2
    return sectionAt(pt, tan, z, w)
  })

  // North of bridgeRamp's crossing (y <= 186), climbs z = 35.5 -> 80 mm at y = 132.
  const highRise = cuts(14, (t) => ({
    x: 443,
    y: 186 - 54 * t,
    z: 35.5 + 44.5 * smooth(t),
    w: 36 - 2 * t,
    nx: 1,
    ny: 0,
  }))

  // 180° right U-turn strictly inside Sealed Right Bay (x = 412..550):
  // center (483.5, 132), R = 40.5 mm -> exits at (524, 132, z = 78, w = 34)!
  const turn = cuts(24, (t) => {
    const a = Math.PI * t
    const pt = { x: 483.5 - 40.5 * Math.cos(a), y: 132 - 40.5 * Math.sin(a) }
    const tan = { x: Math.sin(a), y: -Math.cos(a) }
    const z = 80 + 1.5 * Math.sin(a) - 2 * t
    const w = 34
    return sectionAt(pt, tan, z, w)
  })

  const hold = cuts(6, (t) => downhill(524, 132 + 36 * t, 78 - 2 * t, 34))

  // Elevated diverter fork (z = 76 -> 71 mm, y = 168 -> 265) widening over x = 550 wall to [526 .. 600]:
  const fork = cuts(14, (t) =>
    downhill(524 + 39 * smooth(t), 168 + 97 * t, 76 - 5 * t, 34 + 40 * smooth(t)),
  )

  const diverterPivot = { x: 561, y: 265, z: 71 }

  // Diverter true (eastTerraceRoute): drops (543, 265) -> (536, 386, z = 36, w = 32, footprint [518..554]),
  // 3.0 mm strictly disjoint in 2D from bridgeRamp.drop (x = 497, w = 32, footprint [479..515])!
  const t0 = { x: 543, y: 265 }
  const t1 = { x: 542, y: 305 }
  const t2 = { x: 536, y: 345 }
  const t3 = { x: 536, y: 386 }
  const terraceBranch = cuts(16, (t) => {
    const pt = cubic(t0, t1, t2, t3, t)
    const tan = cubicTangent(t0, t1, t2, t3, t)
    return sectionAt(pt, tan, 71 - 35 * t, 34 - 2 * smooth(t))
  })

  // Diverter false: East Overhead Wireform in far-right outer gutter x = 584 (w = 32, wires [568..600])
  // down to y = 838, then smooth 62mm downhill elbow (584, 838) -> (494, 900) + lip to y = 906!
  const outer = cuts(32, (t) => {
    const settle = clamp(t / 0.12)
    const x = 581 + 3 * smooth(settle)
    const w = 38 - 6 * smooth(settle)
    return downhill(x, 265 + 573 * t, 71 - 19 * t, w)
  })
  const e0 = { x: 584, y: 838 }
  const e1 = { x: 584, y: 872 }
  const e2 = { x: 494, y: 874 }
  const e3 = { x: 494, y: 900 }
  const elbow = cuts(22, (t) => {
    const pt = cubic(e0, e1, e2, e3, t)
    const tan = cubicTangent(e0, e1, e2, e3, t)
    return sectionAt(pt, tan, 52 - 16 * t, 32)
  })
  const lip = cuts(4, (t) => downhill(494, 900 + 6 * t, 36 - t, 32))

  const rise = [...underpass, ...highRise.slice(1)]
  const lift = [...rise, ...turn.slice(1), ...hold.slice(1)]
  const returnBranch = [...outer, ...elbow.slice(1), ...lip.slice(1)]

  const sensors = [underpass[10], highRise[10], turn[15]] as const

  return {
    bayPolygon,
    underpass,
    highRise,
    rise,
    turn,
    hold,
    lift,
    fork,
    terraceBranch,
    returnBranch,
    all: lift,
    mouth: { left: 412, right: 464, y: 460 },
    diverterPivot,
    sensors,
  }
}

export const prismRamp = makePrismRamp()
export const bridgeRamp = makeDiagonalBridge()
export const veinRamp = makeVeinRamp()

const track = new RampTrack(width, length)

// Assemble Ramp 1 (West Prism Ramp): pass full rise for shallow glass shield!
track.add(prismRamp.rise, glass)
track.add(prismRamp.turn)
track.add(prismRamp.hold)
track.add(prismRamp.fork)
track.add(prismRamp.shelfBranch)
track.add(prismRamp.returnBranch)

// Assemble Ramp 2 (Aurora Sky-Bridge Overpass): omit glass so Z-envelope stays strictly above veinRamp!
track.add(bridgeRamp.rise)
track.add(bridgeRamp.turn)
track.add(bridgeRamp.drop)

// Assemble Ramp 3 (East Volcanic Fire-Vein Ramp): omit glass so underpass Z-envelope stays strictly below bridgeRamp!
track.add(veinRamp.underpass)
track.add(veinRamp.highRise)
track.add(veinRamp.turn)
track.add(veinRamp.hold)
track.add(veinRamp.fork)
track.add(veinRamp.terraceBranch)
track.add(veinRamp.returnBranch)

export function westBlade(
  westShelfRoute: boolean,
): [{ x: number; y: number; z: number }, { x: number; y: number; z: number }] {
  return [
    prismRamp.diverterPivot,
    westShelfRoute ? { x: 55, y: 223, z: 76 } : { x: 95, y: 223, z: 76 },
  ]
}

export function eastBlade(
  eastTerraceRoute: boolean,
): [{ x: number; y: number; z: number }, { x: number; y: number; z: number }] {
  return [
    veinRamp.diverterPivot,
    eastTerraceRoute ? { x: 550, y: 192, z: 75 } : { x: 510, y: 192, z: 75 },
  ]
}

export function inWestDiverter(b: Ball) {
  return b.z > 54 && b.x < 105 && b.y > 208 && b.y < 306
}

export function inEastDiverter(b: Ball) {
  return b.z > 54 && b.x > 500 && b.y > 178 && b.y < 282
}

// Keep motorized diverter blades latched while an elevated ball occupies the swept fork.
export function updateDiverters(machine: Physics) {
  const wantWest = !machine.disabled && machine.divertWest
  if (machine.westShelfRoute !== wantWest && !machine.balls.some(inWestDiverter)) {
    machine.westShelfRoute = wantWest
    machine.hit('gate', 1, 0.7, -0.85, -1)
  }

  const wantEast = !machine.disabled && machine.divertEast
  if (machine.eastTerraceRoute !== wantEast && !machine.balls.some(inEastDiverter)) {
    machine.eastTerraceRoute = wantEast
    machine.hit('gate', 2, 0.7, 0.85, -1)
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
  // Clear completed elevated stages only AFTER a ball has landed back on the wood deck OUTSIDE the ramp bay
  // (never clear Stage inside a sealed bay while rolling back toward a mouth rampShroud!).
  if (b.z < 17.5) {
    const inPrismBay =
      b.x >= prismRamp.mouth.left - 18 &&
      b.x <= prismRamp.mouth.right + 8 &&
      b.y < prismRamp.mouth.y + 18
    const inBridgeBay =
      b.x >= bridgeRamp.mouth.left - 8 &&
      b.x <= bridgeRamp.mouth.right + 8 &&
      b.y < bridgeRamp.mouth.y + 18
    const inVeinBay =
      b.x >= veinRamp.mouth.left - 8 &&
      b.x <= veinRamp.mouth.right + 8 &&
      b.y < veinRamp.mouth.y + 18
    if (b.prismStage >= 1 && !inPrismBay) b.prismStage = -1
    if (b.bridgeStage >= 1 && !inBridgeBay) b.bridgeStage = -1
    if (b.veinStage >= 1 && !inVeinBay) b.veinStage = -1
  }

  if (b.y > 930) {
    b.prismStage = -1
    b.bridgeStage = -1
    b.veinStage = -1
    return
  }

  const pan = clamp((b.x - center) / center, -1, 1)
  let impact = track.contact(b)
  if (impact === undefined) {
    if (b.z < 18 && b.y >= 492) {
      b.prismStage = -1
      b.bridgeStage = -1
      b.veinStage = -1
    }
    return
  }

  if (inWestDiverter(b)) {
    const [a, c] = westBlade(machine.westShelfRoute)
    impact = Math.max(impact, edge(b, a.x, a.y, c.x, c.y, wireRadius, 0.1, 0.045))
  }
  if (inEastDiverter(b)) {
    const [a, c] = eastBlade(machine.eastTerraceRoute)
    impact = Math.max(impact, edge(b, a.x, a.y, c.x, c.y, wireRadius, 0.1, 0.045))
  }

  if (impact > 320 && b.noise <= 0) {
    b.noise = 0.04
    machine.hit('wall', 0, Math.min(1, impact / 2200), pan, b.id)
  }

  // Passive speed-brake strips at all 5 elevated exits (zero magnetic holds):
  // 1) West Shelf Chute -> Mid-Left Nightfall Shelf Flipper (58, 718)
  if (b.z > 28 && b.x > 34 && b.x < 84 && b.y > 600 && b.y < 662) {
    brake(b, dt, 0.025, prevY, 606, 658)
  }
  // 2) Sky-Bridge & East Terrace Chute -> Upper-Right Stack Terrace Flipper (539, 496)
  if (b.z > 28 && b.x > 475 && b.x < 556 && b.y > 328 && b.y < 392) {
    brake(b, dt, 0.025, prevY, 334, 388)
  }
  // 3) West & East Overhead Wireforms -> Lower-Left (114, 922) & Lower-Right (494, 922) Inlanes
  if (b.z > 30 && b.y > 872 && b.y < 912) {
    if (Math.abs(b.x - 114) < 22 || Math.abs(b.x - 494) < 22) {
      brake(b, dt, 0.025, prevY, 876, 906)
    }
  }

  if (machine.disabled) return

  // Detect uphill mouth entries for all 3 sealed ramp bays.
  if (prevY >= prismRamp.mouth.y && b.y < prismRamp.mouth.y) {
    const t = (prevY - prismRamp.mouth.y) / (prevY - b.y)
    const x = prevX + t * (b.x - prevX)
    const z = prevZ + t * (b.z - prevZ)
    if (z < 30 && x >= prismRamp.mouth.left && x <= prismRamp.mouth.right) {
      b.prismStage = 0
      b.bridgeStage = -1
      b.veinStage = -1
    }
  }
  if (prevY >= bridgeRamp.mouth.y && b.y < bridgeRamp.mouth.y) {
    const t = (prevY - bridgeRamp.mouth.y) / (prevY - b.y)
    const x = prevX + t * (b.x - prevX)
    const z = prevZ + t * (b.z - prevZ)
    if (z < 30) {
      if (x >= bridgeRamp.mouth.left && x <= bridgeRamp.mouth.right) {
        b.bridgeStage = 0
        b.prismStage = -1
        b.veinStage = -1
      } else if (x >= veinRamp.mouth.left && x <= veinRamp.mouth.right) {
        b.veinStage = 0
        b.prismStage = -1
        b.bridgeStage = -1
      }
    }
  }

  // Rollback reset once a weak climb rolls completely back out onto the lower playfield.
  if (b.y >= 492 && b.z < 22) {
    b.prismStage = -1
    b.bridgeStage = -1
    b.veinStage = -1
    return
  }

  // 1. West Aurora Prism Ramp staged sensors ('prism', 0..2) + West Diverter ('divert', 0)
  if (b.prismStage === 0 && b.z >= 18 && b.y <= 395 && b.x < 150) {
    b.prismStage = 1
    machine.hit('prism', 0, 0.85, pan, b.id)
  } else if (b.prismStage === 1 && b.z >= 52 && b.y <= 275 && b.x < 150) {
    b.prismStage = 2
    machine.hit('prism', 1, 0.95, pan, b.id)
  } else if (b.prismStage === 2 && b.z >= 72 && b.x < 103 && b.y >= 150) {
    b.prismStage = 4
    machine.hit('prism', 2, 1, pan, b.id)
  } else if (
    b.prismStage === 4 &&
    prevY <= prismRamp.diverterPivot.y &&
    b.y > prismRamp.diverterPivot.y &&
    b.z > 55
  ) {
    b.prismStage = 3
    if (b.x > prismRamp.diverterPivot.x) {
      machine.hit('divert', 0, 1, pan, b.id)
    }
  }

  // 2. Aurora Sky-Bridge Overpass staged sensors ('bridge', 0..2)
  if (b.bridgeStage === 0 && b.z >= 24 && b.y <= 395 && b.x > 348 && b.x < 416) {
    b.bridgeStage = 1
    machine.hit('bridge', 0, 0.85, pan, b.id)
  } else if (b.bridgeStage === 1 && b.z >= 64 && b.y <= 295 && b.x > 348 && b.x < 435) {
    b.bridgeStage = 2
    machine.hit('bridge', 1, 0.95, pan, b.id)
  } else if (b.bridgeStage === 2 && b.z >= 95 && b.x >= 432 && b.y <= 255) {
    b.bridgeStage = 3
    machine.hit('bridge', 2, 1, pan, b.id)
  }

  // 3. East Volcanic Fire-Vein Ramp staged sensors ('vein', 0..2) + East Diverter ('divert', 1)
  if (b.veinStage === 0 && b.z >= 15 && b.y <= 385 && b.x > 408 && b.x < 468) {
    b.veinStage = 1
    machine.hit('vein', 0, 0.85, pan, b.id)
  } else if (b.veinStage === 1 && b.z >= 45 && b.y <= 165 && b.x > 408 && b.x < 480) {
    b.veinStage = 2
    machine.hit('vein', 1, 0.95, pan, b.id)
  } else if (b.veinStage === 2 && b.z >= 68 && b.x > 492 && b.y >= 122) {
    b.veinStage = 4
    machine.hit('vein', 2, 1, pan, b.id)
  } else if (
    b.veinStage === 4 &&
    prevY <= veinRamp.diverterPivot.y &&
    b.y > veinRamp.diverterPivot.y &&
    b.z > 55
  ) {
    b.veinStage = 3
    if (b.x < veinRamp.diverterPivot.x) {
      machine.hit('divert', 1, 1, pan, b.id)
    }
  }
}

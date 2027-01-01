import { makeDeck } from '../../engine/deck'
import type { Pivot } from '../../engine/flipper'
import type { Rail } from '../../engine/rails'

// Widebody 660 x 1240 mm zero-magnet Aurora Berg table geometry.
// All dimensions in millimetres; playfield center x = 304, shooter x = 626.
export const width = 660
export const length = 1240
export const glass = 144
export const center = 304
export const shooter = { x: 626, y: 1105 }

export const deck = makeDeck(width, glass, 6.5)

export interface FlipperSpec extends Pivot {
  button: 'left' | 'right'
  name: string
}

export const pivots: readonly FlipperSpec[] = [
  { name: 'Lower Left', button: 'left', x: 198, y: 1054, length: 80, side: 1, rest: 26, raised: -36, crank: 39, torque: 1.95 },
  { name: 'Lower Right', button: 'right', x: 410, y: 1054, length: 80, side: -1, rest: 26, raised: -36, crank: 39, torque: 1.95 },
  { name: 'Upper-Right Terrace', button: 'right', x: 524, y: 420, length: 76, side: -1, rest: 74, raised: 8, crank: 30, torque: 1.18 },
  { name: 'Mid-Left Shelf', button: 'left', x: 72, y: 668, length: 74, side: 1, rest: 74, raised: 10, crank: 30, torque: 1.16 },
]

// Deployable Hearth Seal Center Post between the lower flippers.
export const centerPost = { x: 304, y: 1082, r: 10 }

// 4 Veil Vents Thermal Bumpers in mid-right cavern (emit 'pop', 0..3).
export const pops = [
  { x: 434, y: 535, r: 20 },
  { x: 508, y: 535, r: 20 },
  { x: 438, y: 612, r: 20 },
  { x: 512, y: 612, r: 20 },
] as const

// 1 isolated Harp Resonator Bumper in upper-left prism alcove (emit 'resonator', 0).
export const resonator = { x: 116, y: 152, r: 21 }

// Solid 3-face Omega Obelisk bash monolith (zero magnetic capture).
// Pointed top peak prevents a ball from ever balancing on top; flat bottom
// faces the lower flippers directly.
export const obelisk = { x: 304, y: 315, r: 32 }

export interface ObeliskFace {
  index: 0 | 1 | 2
  power: 'aurora' | 'fire' | 'pressure'
  segments: readonly (readonly [number, number, number, number])[]
  nx: number
  ny: number
}

const obV = {
  top: [304, 283] as const,
  ur: [332, 300] as const,
  lr: [324, 341] as const,
  ll: [284, 341] as const,
  ul: [276, 300] as const,
}

export const obeliskFaces: readonly ObeliskFace[] = [
  {
    index: 0,
    power: 'aurora',
    segments: [
      [obV.ll[0], obV.ll[1], obV.ul[0], obV.ul[1]],
      [obV.ul[0], obV.ul[1], obV.top[0], obV.top[1]],
    ],
    nx: -0.88,
    ny: -0.47,
  },
  {
    index: 1,
    power: 'fire',
    segments: [
      [obV.top[0], obV.top[1], obV.ur[0], obV.ur[1]],
      [obV.ur[0], obV.ur[1], obV.lr[0], obV.lr[1]],
    ],
    nx: 0.88,
    ny: -0.47,
  },
  {
    index: 2,
    power: 'pressure',
    segments: [[obV.lr[0], obV.lr[1], obV.ll[0], obV.ll[1]]],
    nx: 0,
    ny: 1,
  },
]

// Real physical captive steel ball diagonal forged iron channel on mid-left.
// Faces directly into the firing line of the Lower-Right Flipper:
// axis runs from bottom-right mouth (106, 594) up-left to Forge Core end-stop (48, 526).
// Two pinched retainer posts (clear gap 23.5 mm < 27 mm ball diameter) keep
// the captive ball inside while exposing its lower-right nose to live steel.
const capA = { x: 106, y: 594 }
const capB = { x: 48, y: 526 }
const capLen = Math.hypot(capB.x - capA.x, capB.y - capA.y)
const capTx = (capB.x - capA.x) / capLen
const capTy = (capB.y - capA.y) / capLen
const capNx = -capTy // points up-right
const capNy = capTx

const capWallOff = 15.5 + 3 // half clear width (15.5) + rail radius (3)
const capStopDist = 13.5 + 3 // R + rail radius so center stops at (48, 526)
const capPostBack = 7.4 // axial setback behind resting center (106, 594)
const capPostLat = 14.75 // half center-to-center -> 23.5 mm clear gap (r = 3)

export const captiveChannel = {
  start: capA,
  end: capB,
  target: { x: 50, y: 528 },
  width: 31,
  tx: capTx,
  ty: capTy,
  nx: capNx,
  ny: capNy,
  posts: [
    {
      x: capA.x - capPostBack * capTx + capPostLat * capNx,
      y: capA.y - capPostBack * capTy + capPostLat * capNy,
      r: 3,
    },
    {
      x: capA.x - capPostBack * capTx - capPostLat * capNx,
      y: capA.y - capPostBack * capTy - capPostLat * capNy,
      r: 3,
    },
  ] as const,
  leftWall: {
    x: capA.x + capWallOff * capNx,
    y: capA.y + capWallOff * capNy,
    x2: capB.x + capStopDist * capTx + capWallOff * capNx,
    y2: capB.y + capStopDist * capTy + capWallOff * capNy,
  },
  rightWall: {
    x: capA.x - capWallOff * capNx,
    y: capA.y - capWallOff * capNy,
    x2: capB.x + capStopDist * capTx - capWallOff * capNx,
    y2: capB.y + capStopDist * capTy - capWallOff * capNy,
  },
  topStop: {
    x: capB.x + capStopDist * capTx + capWallOff * capNx,
    y: capB.y + capStopDist * capTy + capWallOff * capNy,
    x2: capB.x + capStopDist * capTx - capWallOff * capNx,
    y2: capB.y + capStopDist * capTy - capWallOff * capNy,
  },
}

// Top I-C-E rollover lanes.
export const lanes = [
  { x: 244, y: 108 },
  { x: 304, y: 108 },
  { x: 364, y: 108 },
] as const

// Right 6-Light Heat-Vein Chute sequential rollovers.
export const chuteRollovers = [
  { x: 573, y: 690 },
  { x: 573, y: 630 },
  { x: 573, y: 570 },
  { x: 573, y: 510 },
  { x: 573, y: 450 },
  { x: 573, y: 390 },
] as const

// Upper-left 1-way Abyssal Pressure Chute gate & entry reference.
// Sloped down-right (36.5°) so balls descending from the top-left arch slide
// briskly into the Resonator / left drop corridor and can never rest on top.
export const abyssGate = {
  x1: 14,
  y1: 240,
  x2: 68,
  y2: 280,
  entryY: 435,
} as const

// Mechanical Gravity Lock Alley behind Snowdrift Multiplier Drops (zero magnets).
// Dual mechanical one-way pawls (upper pawl y = 268 for slot 0, lower bar
// y = 315 for slot 1) let two balls stack cleanly in single file under gravity.
export const lockPockets = [
  { x: 162, y: 248 },
  { x: 162, y: 288 },
] as const

export const lockUpperBar = { x1: 138, y1: 268, x2: 186, y2: 268 } as const
export const lockBar = { x1: 138, y1: 315, x2: 186, y2: 315 } as const

// Dual Inlanes & Dual Outlanes (symmetric around play center x = 304).
export const inlanes = [
  { x: 114, y: 925 },
  { x: 494, y: 925 },
] as const

export const outlanes = [
  { x: 66, y: 925 },
  { x: 542, y: 925 },
] as const

// Dual Spinners: 0 West Harp Spinner, 1 East Vent Spinner.
export const spinners = [
  { x: 36, y: 720, x1: 15, y1: 720, x2: 57, y2: 720, slope: 0 },
  { x: 573, y: 730, x1: 552, y1: 730, x2: 594, y2: 730, slope: 0 },
] as const

// Left slingshot triangle; right slingshot is mirrored across x = 304 (x' = 608 - x).
export const slingCorners: readonly (readonly [number, number])[] = [
  [138, 872],
  [138, 954],
  [204, 992],
]

export type WallKind =
  | 'wall'
  | 'rubber'
  | 'sling'
  | 'drop'
  | 'bank'
  | 'obelisk'
  | 'gate'
  | 'lockGate'
  | 'rampShroud'
  | 'captiveWall'
  | 'captiveTarget'

export interface Wall extends Rail {
  kind: WallKind
  index: number
  nx?: number
  ny?: number
}

function seg(
  x: number,
  y: number,
  x2: number,
  y2: number,
  r: number,
  kind: WallKind = 'wall',
  index = 0,
  nx?: number,
  ny?: number,
): Wall {
  return { x, y, x2, y2, r, kind, index, nx, ny }
}

function polyline(pts: readonly (readonly [number, number])[], r: number, kind: WallKind = 'wall', index = 0): Wall[] {
  const out: Wall[] = []
  for (let i = 1; i < pts.length; i++) {
    out.push(seg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], r, kind, index))
  }
  return out
}

function ellipseArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startRad: number,
  endRad: number,
  steps: number,
  r: number,
  kind: WallKind = 'wall',
): Wall[] {
  const pts: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const a = startRad + ((endRad - startRad) * i) / steps
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)])
  }
  return polyline(pts, r, kind)
}

function splitTargets(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  count: number,
  startIndex: number,
  kind: 'drop' | 'bank',
  r = 3.5,
): Wall[] {
  const out: Wall[] = []
  const gap = 0.045
  const span = (1 - gap * (count - 1)) / count
  for (let i = 0; i < count; i++) {
    const t0 = i * (span + gap)
    const t1 = t0 + span
    out.push(
      seg(
        x1 + (x2 - x1) * t0,
        y1 + (y2 - y1) * t0,
        x1 + (x2 - x1) * t1,
        y1 + (y2 - y1) * t1,
        r,
        kind,
        startIndex + i,
      ),
    )
  }
  return out
}

// 6 Drop Targets:
// 0..2: Snowdrift Multiplier Drops guarding Mechanical Gravity Lock Alley
// 3..5: Forge Booster Drops facing Mid-Left & Lower-Left flippers
export const drops: readonly Wall[] = [
  ...splitTargets(133, 335, 191, 335, 3, 0, 'drop', 3.5),
  ...splitTargets(445, 682, 502, 730, 3, 3, 'drop', 3.5),
]

// 12 Standup Bank Targets (4 banks x 3 targets):
// 0..2: Spire Ward Hazards
// 3..5: Accord Mission Select
// 6..8: Chronicle Commendations
// 9..11: Shelf Collapse Hazards
export const banks: readonly Wall[] = [
  ...splitTargets(80, 445, 118, 515, 3, 0, 'bank', 3.5),
  ...splitTargets(58, 776, 104, 838, 3, 3, 'bank', 3.5),
  ...splitTargets(192, 566, 162, 638, 3, 6, 'bank', 3.5),
  ...splitTargets(538, 760, 504, 835, 3, 9, 'bank', 3.5),
]

// Build outer top arch: ellipse centered at (333, 220), rx = 319, ry = 200.
// Right end (652, 220) meets right shooter wall; left end (14, 220) meets
// far-left Abyssal Pressure Chute outer wall.
const topArch = ellipseArc(333, 220, 319, 200, Math.PI, Math.PI * 2, 36, 4, 'wall')

// Smooth curved entry bottom for the Abyssal Pressure Chute:
// turns horizontal shots from Upper-Right Terrace smoothly upward along x = 14
// and drains weak shots cleanly back out to the right above Spire Ward (78, 445).
const abyssEntryArc = ellipseArc(78, 370, 64, 75, Math.PI * 0.5, Math.PI, 10, 3.5, 'rubber')

// Left & Right Slingshot wall triangles.
const leftSling: Wall[] = [
  seg(slingCorners[0][0], slingCorners[0][1], slingCorners[1][0], slingCorners[1][1], 3.5, 'rubber', 0),
  seg(slingCorners[1][0], slingCorners[1][1], slingCorners[2][0], slingCorners[2][1], 3.5, 'rubber', 0),
  seg(slingCorners[0][0], slingCorners[0][1], slingCorners[2][0], slingCorners[2][1], 4, 'sling', 0),
]

const rightSlingCorners = slingCorners.map(([x, y]) => [center * 2 - x, y] as const)
const rightSling: Wall[] = [
  seg(rightSlingCorners[0][0], rightSlingCorners[0][1], rightSlingCorners[1][0], rightSlingCorners[1][1], 3.5, 'rubber', 1),
  seg(rightSlingCorners[1][0], rightSlingCorners[1][1], rightSlingCorners[2][0], rightSlingCorners[2][1], 3.5, 'rubber', 1),
  seg(rightSlingCorners[0][0], rightSlingCorners[0][1], rightSlingCorners[2][0], rightSlingCorners[2][1], 4, 'sling', 1),
]

// Omega Obelisk solid 3-face prism walls.
const obeliskWalls: Wall[] = obeliskFaces.flatMap((face) =>
  face.segments.map(([x1, y1, x2, y2]) => {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    // Outward normal pointing away from obelisk center (304, 315)
    let nx = dy / len
    let ny = -dx / len
    const mx = (x1 + x2) / 2 - obelisk.x
    const my = (y1 + y2) / 2 - obelisk.y
    if (nx * mx + ny * my < 0) {
      nx = -nx
      ny = -ny
    }
    return seg(x1, y1, x2, y2, 3.5, 'obelisk', face.index, nx, ny)
  }),
)

// Complete wall array (single source of truth for physics & renderer).
export const walls: readonly Wall[] = [
  // Top elliptical arch
  ...topArch,

  // Shooter lane walls: divider at x = 600 (r = 4), outer right at x = 652 (r = 4) -> 44 mm clear, center 626
  seg(600, 205, 600, 1185, 4, 'wall'),
  seg(652, 220, 652, 1185, 4, 'wall'),
  // Gate 0: one-way shooter exit gate (open during launch, closed once ball clears x <= 592)
  seg(600, 205, 600, 112, 3, 'gate', 0),

  // Right 6-Light Heat-Vein Chute inner divider at x = 548 (45 mm clear between x=548 and x=600)
  seg(548, 175, 548, 755, 3, 'wall'),
  // Bevel connecting bottom of Heat-Vein Chute divider into Shelf Collapse Hazards top (538, 760)
  seg(548, 755, 538, 760, 3, 'wall'),
  // Back-pivot guide above Upper-Right Terrace Flipper so balls feed cleanly onto the bat
  seg(545, 372, 536, 412, 3, 'rubber', 2),

  // Top I-C-E rollover lane dividers (52 mm clear lanes at x = 244, 304, 364)
  seg(214, 88, 214, 138, 4, 'rubber', 3),
  seg(274, 88, 274, 138, 4, 'rubber', 4),
  seg(334, 88, 334, 138, 4, 'rubber', 5),
  seg(394, 88, 394, 138, 4, 'rubber', 6),
  // Gate 2: plunge-only top stop gate so strong plunges drop cleanly into I-C-E lanes
  seg(214, 88, 194, 36, 3, 'gate', 2),

  // Upper-Left 5-Step Abyssal Pressure Chute (48 mm clear between x = 14 and x = 68)
  seg(14, 220, 14, 370, 3, 'wall'),
  seg(68, 280, 68, 355, 3, 'wall'),
  // Gate 1: sloped one-way Abyssal Pressure Chute gate (allows uphill pass, deflects downhill right)
  seg(abyssGate.x1, abyssGate.y1, abyssGate.x2, abyssGate.y2, 3, 'gate', 1),
  ...abyssEntryArc,

  // Mechanical Gravity Lock Alley behind Snowdrift Drops (42 mm clear interior -> single-file stacking)
  seg(130, 335, 138, 312, 3, 'wall'),
  seg(138, 312, 138, 222, 3, 'wall'),
  seg(138, 222, 186, 222, 3, 'rubber', 7),
  seg(186, 222, 186, 312, 3, 'wall'),
  seg(186, 312, 194, 335, 3, 'wall'),
  // Dual physical gravity retainer pawls (index 0: upper slot 0, index 1: lower slot 1 — zero magnets!)
  seg(lockUpperBar.x1, lockUpperBar.y1, lockUpperBar.x2, lockUpperBar.y2, 3, 'lockGate', 0),
  seg(lockBar.x1, lockBar.y1, lockBar.x2, lockBar.y2, 3, 'lockGate', 1),

  // Solid 3-face Omega Obelisk monolith
  ...obeliskWalls,

  // Mid-left Captive Steel Ball forged iron channel + unified Spire Ward housing
  seg(
    captiveChannel.leftWall.x,
    captiveChannel.leftWall.y,
    captiveChannel.leftWall.x2,
    captiveChannel.leftWall.y2,
    3,
    'captiveWall',
    0,
  ),
  seg(
    captiveChannel.rightWall.x,
    captiveChannel.rightWall.y,
    captiveChannel.rightWall.x2,
    captiveChannel.rightWall.y2,
    3,
    'captiveWall',
    1,
  ),
  seg(
    captiveChannel.topStop.x,
    captiveChannel.topStop.y,
    captiveChannel.topStop.x2,
    captiveChannel.topStop.y2,
    3,
    'captiveTarget',
    0,
  ),
  // Close off dead wedge between captive top-left and left outer wall
  seg(11, 422, 11, 608, 3, 'wall'),
  seg(11, 525, captiveChannel.rightWall.x2, captiveChannel.rightWall.y2, 3, 'wall'),

  // Left outer wall below captive channel through West Harp Spinner down into Left Outlane
  seg(11, 608, 11, 815, 3, 'rubber', 8),
  seg(11, 815, 42, 912, 3, 'rubber', 9),
  seg(42, 912, 42, 1038, 3, 'wall'),
  // Left lower drain apron (53+ mm clear beneath left inlane guide & flipper pivot)
  seg(42, 1038, 250, 1165, 3.5, 'wall'),

  // Left inlane/outlane divider & lower-left flipper feed guide (tangent to r=11 flipper collar)
  seg(90, 888, 90, 984, 3, 'rubber', 10),
  seg(90, 984, 194, 1046, 3, 'wall'),

  // Right outer wall flare from shooter divider into Right Outlane
  seg(600, 825, 566, 912, 3, 'rubber', 11),
  seg(566, 912, 566, 1038, 3, 'wall'),
  // Right lower drain apron (53+ mm clear beneath right inlane guide & flipper pivot)
  seg(566, 1038, 358, 1165, 3.5, 'wall'),

  // Right inlane/outlane divider & lower-right flipper feed guide (tangent to r=11 flipper collar)
  seg(518, 888, 518, 984, 3, 'rubber', 12),
  seg(518, 984, 414, 1046, 3, 'wall'),

  // Diagonal Aurora Bridge low-approach underside shroud (z = 0..34.5 mm):
  // blocks deck balls from wedging under the low rising ramp floor while
  // letting ramp balls (z >= 34.5 mm / bridgeStage >= 0) climb unobstructed.
  seg(161, 515, 196, 412, 3, 'rampShroud', 0),
  seg(196, 412, 236, 350, 3, 'rampShroud', 1),
  seg(249, 525, 270, 440, 3, 'rampShroud', 2),
  seg(270, 440, 289, 384, 3, 'rampShroud', 3),
  // Sloped underside bulkhead at z = 34.5 mm (32.7° down-right) deflects balls from Obelisk cleanly right
  seg(236, 350, 289, 384, 3, 'rampShroud', 4),

  // Left & Right Slingshots
  ...leftSling,
  ...rightSling,

  // 6 Drop Targets & 12 Standup Bank Targets
  ...drops,
  ...banks,
]

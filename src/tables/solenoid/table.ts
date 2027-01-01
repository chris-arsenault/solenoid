import { makeDeck } from '../../engine/deck'
import type { Pivot } from '../../engine/flipper'
import type { Rail } from '../../engine/rails'

// Millimetres in the inclined deck's frame. Positive y runs downhill, z is
// normal to the wood. X=288 is the center of play, excluding the shooter.
export const width = 626,
  length = 1180,
  glass = 138
export const shooter = { x: 592, y: 1054 }
export const core = { x: 288, y: 460, r: 42, range: 26, width: 26 }
export const dispatch = { x: 52, y: 570, range: 33, width: 19 }
export const spinner = { x: 67, y: 407, x1: 35, y1: 415, x2: 99, y2: 399 }
export const rack = [
  { x: 216, y: 353, range: 39 },
  { x: 216, y: 395, range: 39 },
]
export const pops = [
  { x: 228, y: 200, r: 23 },
  { x: 348, y: 205, r: 23 },
  { x: 261, y: 271, r: 23 },
]
export const lanes = [232, 288, 344].map((x) => ({ x, y: 110 }))
export const inlanes = [109, 467].map((x) => ({ x, y: 876 }))
// Keep the full rim of each insert clear of the raised sling plastics.
export const inserts = [0.14, -0.1, 0.08, -0.13].map((height, i) => ({
  x: 288 + 62 * (i - 1.5),
  y: 845 - 12 * (i - 1.5) ** 2,
  rx: 28,
  ry: 22,
  height,
}))
export const deck = makeDeck(width, glass, 6.5, [
  { x: 294, y: 743, height: -0.32, rx: 265, ry: 291 },
  ...inserts,
])
export const outlanes = [65, 511].map((x) => ({ x, y: 876 }))
// Crank radius in mm and peak coil torque in N m at the shaft.
export const pivots: (Pivot & { button: 'left' | 'right' })[] = [
  {
    x: 187,
    y: 1002,
    length: 78,
    button: 'left',
    side: 1,
    rest: 26,
    raised: -36,
    crank: 39,
    torque: 1.9,
  },
  {
    x: 389,
    y: 1002,
    length: 78,
    button: 'right',
    side: -1,
    rest: 26,
    raised: -36,
    crank: 39,
    torque: 1.9,
  },
  {
    x: 500,
    y: 568,
    length: 78,
    button: 'right',
    side: -1,
    rest: 80,
    raised: 13,
    crank: 29,
    torque: 1.06,
  },
]

type Kind = 'guide' | 'rubber' | 'sling' | 'drop' | 'bank' | 'zinger' | 'gate' | 'shutter'
export interface Wall extends Rail {
  kind: Kind
  index: number
}
export const walls: Wall[] = []
type Point = [number, number]
function rail(kind: Kind, r: number, index: number, ...points: Point[]) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [x2, y2] = points[i]
    walls.push({ x, y, x2, y2, r, kind, index })
  }
}
function guide(...points: Point[]) {
  rail('guide', 3, 0, ...points)
}
function rubber(...points: Point[]) {
  rail('rubber', 5, 0, ...points)
}
function bend([x, y]: Point, [a, b]: Point, [u, v]: Point, steps = 24): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      q = 1 - t
    return [q * q * x + 2 * t * q * a + t * t * u, q * q * y + 2 * t * q * b + t * t * v]
  })
}

// Two-way raceway. The one-way shooter merge and the spill bridge are
// separate moving parts. Gate 1 is flush across the top of all three lanes
// in loop position. Gate 2 stops a plunge bypassing the lanes during spill.
guide(
  [68, 503],
  [45, 470],
  [12, 313],
  ...bend([12, 177], [12, 14], [176, 14]),
  ...bend([400, 14], [544, 14], [561, 145]),
)
guide([614, 1085], ...bend([614, 260], [614, 191], [561, 145]))
guide([564, 1085], [564, 221], [564, 313], [512, 470], [497, 525], [500, 568])
rail('gate', 2, 0, [561, 145], [564, 221])
rail('gate', 2, 1, [204, 70], [372, 70])
rail('gate', 2, 2, [204, 70], [179, 15])
// The two thin steel dividers form a flared right ramp mouth. Sharing
// these ends with the lift leaves both the jet feed and orbit open.
export const rightMouth = { left: 380, right: 466 }
// A weak orbit or plunge can run out of speed before reaching the
// retractable bridge. Slope both fixed ledges into their outside lanes.
guide([115, 465], [67, 300], ...bend([67, 181], [67, 70], [185, 70]), [204, 73], [204, 139])
rail('guide', 2, 0, [rightMouth.right, 465], [509, 300])
guide([509, 300], ...bend([509, 181], [509, 70], [391, 70]), [372, 73], [372, 139])
for (const x of [260, 316]) guide([x, 70], [x, 139])

// Rubber nest with a single lower exit. Leave a full ball path at the
// outside of each upper jet, including clearance for the rubber itself.
rubber(
  ...bend([204, 139], [148, 172], [163, 252], 10),
  ...bend([163, 252], [174, 300], [208, 317], 8).slice(1),
  ...bend([242, 330], [282, 351], [302, 361], 8),
  [331, 465],
)
rubber(...bend([372, 139], [408, 164], [408, 217], 10), ...bend([408, 285], [406, 315], [387, 349], 7))
rail('guide', 2, 0, [387, 349], [rightMouth.left, 465])

// The two physical cups line up behind one bank of three retractable faces.
// A backing shutter closes the partial gaps between drops.
guide([185, 465], [187, 455], [187, 330], [246, 330], [246, 460])
rail('shutter', 3, 0, [187, 435], [246, 435])
for (let i = 0; i < 3; i++) rail('drop', 4, i, [191 + 20 * i, 455], [201 + 20 * i, 455])
// The Core rests against a shallow V. Its flanks leave 18.78 mm normal
// clearance at the seat (13.5 mm ball + 5 mm rubber). A second ball
// stays on the downhill side of the socket, free to rebound or roll out.
rubber([core.x - core.r, core.y], [core.x, core.y - core.r / 2], [core.x + core.r, core.y])

// Cross-table scoop, rear of upper flipper, and the live side banks.
rubber([68, 503], [32, 542], [32, 605], [52, 623], [55, 643])
rubber([500, 568], [531, 598], [541, 634])
rail('zinger', 5, 0, [541, 634], [531, 670], [503, 694])
function bank(index: number, [x, y]: Point, [u, v]: Point) {
  for (let i = 0; i < 4; i++) {
    const face = (t: number): Point => [x + (t * (u - x)) / 4, y + (t * (v - y)) / 4]
    rail('bank', 3, index + i, face(i + 0.04), face(i + 0.96))
  }
}
bank(0, [55, 643], [114, 753])
bank(4, [503, 694], [462, 778])
export const banks = walls.filter((w) => w.kind === 'bank')
export const drops = walls.filter((w) => w.kind === 'drop')
rubber([114, 753], [49, 768], [47, 844])
rubber([462, 778], [529, 788], [529, 844])

// Upper post, live nose and return post of the left sling. The shorter
// face leaves a clear lane across the heels of the raised bats.
export const slingCorners = [
  [136, 813],
  [174, 905],
  [135, 886],
] as const
for (const i of [0, 1]) {
  const p = (x: number, y: number): Point => [i ? 576 - x : x, y]
  guide(p(47, 844), p(47, 921), p(76, 997), p(208, 1116))
  rubber(p(87, i ? 833 : 818), p(87, 863))
  guide(p(87, 863), p(87, 912), p(96, 934), p(119, 965), p(187, 994))
  const [top, nose, back] = slingCorners.map(([x, y]) => p(x, y))
  rail('sling', 7, i, top, nose)
  rail('rubber', 7, i, nose, back, top)
}

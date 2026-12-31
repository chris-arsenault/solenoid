// Dimensions are in mm in the inclined deck's frame. Z is normal to the wood.
export const R = 13.5
export const shooter = { x: 525, y: 994 }
export const core = { x: 274, y: 413, r: 29 }
export const spinner = { x: 77, y: 462 }
export const pops = [
  { x: 139, y: 245, r: 28 },
  { x: 297, y: 254, r: 28 },
  { x: 205, y: 320, r: 28 },
]
export const lanes = [176, 234, 292].map((x) => ({ x, y: 130 }))
export const inlanes = [78, 436].map((x) => ({ x, y: 816 }))
export const outlanes = [34, 480].map((x) => ({ x, y: 816 }))
type Kind = 'guide' | 'rubber' | 'sling' | 'fuse' | 'zinger' | 'gate'
export interface Wall {
  x: number
  y: number
  x2: number
  y2: number
  r: number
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
// The left orbit and right plunger feed opposite ends of the same rollovers.
guide(
  [16, 234],
  [18, 170],
  [25, 123],
  [41, 88],
  [64, 62],
  [97, 42],
  [138, 30],
  [190, 22],
  [264, 19],
  [360, 23],
  [427, 32],
  [471, 47],
  [507, 73],
  [531, 105],
  [542, 143],
  [547, 195],
  [547, 1060],
)
guide(
  [16, 234],
  [16, 365],
  [24, 413],
  [48, 487],
  [48, 535],
  [16, 606],
  [16, 861],
  [45, 937],
  [177, 1056],
)
guide([109, 520], [85, 438], [76, 375], [76, 213], [86, 163], [109, 121], [147, 90], [147, 161])
guide(
  [321, 161],
  [321, 90],
  [373, 68],
  [410, 95],
  [449, 116],
  [485, 159],
  [498, 218],
  [498, 861],
  [469, 937],
  [337, 1056],
)
rail('gate', 2, 0, [147, 90], [110, 42])
rail('gate', 2, 1, [373, 68], [394, 28])
guide([205, 90], [205, 161])
guide([263, 90], [263, 161])
for (let i = 0; i < 4; i++) {
  const x = 94 + 32 * i,
    y = 420 + 16 * i
  rail('fuse', 5, i, [x, y], [x + 26, y + 13])
}
// Close off the back of the ramp's ascent at deck level.
rail('rubber', 4, 0, [357, 208], [404, 177], [409, 208])
rail('zinger', 7, 0, [487, 540], [437, 637])
rail('rubber', 5, 0, [437, 637], [477, 683], [493, 683])
for (const i of [0, 1]) {
  const p = (x: number, y: number): Point => [i ? 514 - x : x, y]
  rail('rubber', 6, i, p(22, 621), p(43, 678), p(21, 695))
  rail('rubber', 6, i, p(56, 747), p(56, 777))
  guide(p(56, 777), p(56, 852), p(65, 874), p(88, 905), p(156, 934))
  rail('sling', 7, i, p(105, 759), p(159, 870))
  rail('rubber', 7, i, p(159, 870), p(104, 843), p(105, 759))
}

// Centerline samples also define the mesh edges (x ± nx*w/2, y ± ny*w/2).
export const ramp: { x: number; y: number; z: number; w: number; nx: number; ny: number }[] = []
function section(x: number, y: number, z: number, w: number, angle: number) {
  ramp.push({ x, y, z, w, nx: Math.cos(angle), ny: Math.sin(angle) })
}
const slope = Math.atan(23 / 120)
for (let i = 0; i <= 12; i++) {
  const t = i / 12
  section(374 + 23 * t, 553 - 120 * t, 27 * t * t, 74 - 22 * t, slope)
}
for (let i = 1; i <= 16; i++) {
  const t = i / 16
  section(
    397 + 15 * t * (1 - t) ** 2 - 14 * t * t * (3 - 2 * t),
    433 - 225 * t,
    27 + 97 * t - 48 * t * t,
    52,
    slope * (1 - t) - 0.2 * Math.sin(Math.PI * t),
  )
}
for (let i = 1; i <= 24; i++) {
  const a = (i * Math.PI) / 24
  section(424 - 41 * Math.cos(a), 208 - 41 * Math.sin(a), 76 - (4 * i) / 24, 52, a)
}
for (let i = 1; i <= 32; i++) {
  const t = i / 32
  section(
    465 - 29 * t * t * (3 - 2 * t),
    208 + 495 * t,
    72 - 38 * t,
    52,
    Math.PI + 0.081 * Math.sin(Math.PI * t),
  )
}

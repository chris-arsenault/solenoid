import { R } from './table'

export interface Sphere {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  wx: number
  wy: number
  wz: number
}
export interface Bat {
  x: number
  y: number
  side: number
  r: number
  tip: number
  angle: number
  omega: number
  x2: number
  y2: number
}

export const clamp = (t: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, t))
const gravity = 9810,
  pitch = (6.5 * Math.PI) / 180
export const down = gravity * Math.sin(pitch),
  normal = gravity * Math.cos(pitch)
export const batLength = 78

// Surface-relative impulse at a sphere contact. Angular velocity is stored
// multiplied by the ball radius. I = 2/5 mR² gives the factor 3.5 below.
export function contact(
  b: Sphere,
  nx: number,
  ny: number,
  nz: number,
  depth: number,
  bounce: number,
  grip: number,
  ux = 0,
  uy = 0,
) {
  b.x += depth * nx
  b.y += depth * ny
  b.z += depth * nz
  const x = b.vx - ux - b.wy * nz + b.wz * ny
  const y = b.vy - uy - b.wz * nx + b.wx * nz
  const z = b.vz - b.wx * ny + b.wy * nx
  const v = x * nx + y * ny + z * nz
  if (v >= 0) return 0
  const impulse = -v * (v < -95 ? 1 + bounce : 1)
  const tx = x - v * nx,
    ty = y - v * ny,
    tz = z - v * nz
  const drag = Math.min(1 / 3.5, (grip * impulse) / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-12))
  b.vx += nx * impulse - drag * tx
  b.vy += ny * impulse - drag * ty
  b.vz += nz * impulse - drag * tz
  b.wx += 2.5 * drag * (ny * tz - nz * ty)
  b.wy += 2.5 * drag * (nz * tx - nx * tz)
  b.wz += 2.5 * drag * (nx * ty - ny * tx)
  return -v
}

// Project onto a rail or a moving tapered bat. A finite-height guard has a
// rounded upper edge. Contact there can deflect a flying ball upward.
export function edge(
  b: Sphere,
  x: number,
  y: number,
  x2: number,
  y2: number,
  r: number,
  bounce: number,
  grip: number,
  bat?: Bat,
  height = Infinity,
) {
  const dx = x2 - x,
    dy = y2 - y
  let t = ((b.x - x) * dx + (b.y - y) * dy) / (dx * dx + dy * dy)
  if (bat) {
    const d = Math.abs((b.x - x) * dy - (b.y - y) * dx) / batLength
    t -= (d * (r - bat.tip)) / (batLength * batLength)
  }
  t = clamp(t)
  const px = b.x - x - dx * t,
    py = b.y - y - dy * t
  const rr = R + r + (bat ? (bat.tip - r) * t : 0)
  const pz = Math.max(0, b.z - height + r)
  const d2 = px * px + py * py + pz * pz
  if (d2 >= rr * rr) return 0
  const d = Math.sqrt(d2) || 1,
    nx = px / d,
    ny = py / d,
    nz = pz / d
  const w = bat ? bat.side * bat.omega : 0
  const ux = -w * (b.y - y - ny * R),
    uy = w * (b.x - x - nx * R)
  const speed = (ux - b.vx) * nx + (uy - b.vy) * ny
  const e = bounce > 0.7 ? bounce / (1 + 0.00015 * Math.max(0, speed)) : bounce
  return contact(b, nx, ny, nz, rr - d, e, grip, ux, uy)
}

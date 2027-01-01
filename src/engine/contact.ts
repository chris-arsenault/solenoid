// Standard pinball steel, in millimetres and kilograms.
export const R = 13.5
export const ballMass = 0.08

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
  length: number
  x: number
  y: number
  side: number
  r: number
  tip: number
  angle: number
  omega: number
  x2: number
  y2: number
  rest: number
  raised: number
  inertia: number
  current: number
  energized: boolean
  holding: boolean
}

export const clamp = (t: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, t))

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
) {
  b.x += depth * nx
  b.y += depth * ny
  b.z += depth * nz
  const x = b.vx - b.wy * nz + b.wz * ny
  const y = b.vy - b.wz * nx + b.wx * nz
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

// Resolve the angular recoil of a bat and the ball together. Impulses are
// divided by ball mass, as in contact(). The pivot is fixed to the cabinet.
function strike(
  b: Sphere,
  bat: Bat,
  nx: number,
  ny: number,
  depth: number,
  bounce: number,
  grip: number,
) {
  b.x += depth * nx
  b.y += depth * ny
  const rx = b.x - bat.x - nx * R
  const ry = b.y - bat.y - ny * R
  const arm = bat.side * (rx * ny - ry * nx)
  const tangent = bat.side * (rx * nx + ry * ny)
  const closing = bat.omega * arm - b.vx * nx - b.vy * ny
  if (closing <= 0) return 0
  const slip = bat.omega * tangent + b.vx * ny - b.vy * nx + b.wz
  const lift = b.wx * ny - b.wy * nx - b.vz
  const target = closing * (closing < 95 ? 1 : 1 + bounce)

  // A strike into a seated stop loads the cabinet instead of rotating the
  // bat. In the opposite direction the same hit can knock a held bat down.
  const blocked =
    bat.omega === 0 && ((bat.angle === bat.rest && arm < 0) || (bat.angle === bat.raised && arm > 0))
  const k = blocked ? 0 : ballMass / (bat.inertia * 1e6) // kg m² to kg mm²
  const a = 1 + arm * arm * k
  const c = 3.5 + tangent * tangent * k
  const cross = arm * tangent * k
  // Solve the coupled normal and tangential effective mass matrix, then
  // limit the friction vector to the rubber's Coulomb cone.
  const det = a * c - cross * cross
  let j = (c * target - cross * slip) / det
  let t = (a * slip - cross * target) / det
  let z = lift / 3.5
  const friction = Math.hypot(t, z)
  if (friction > grip * j) {
    const ratio = grip / friction
    j = target / (a + cross * t * ratio)
    t *= j * ratio
    z *= j * ratio
  }
  b.vx += nx * j - ny * t
  b.vy += ny * j + nx * t
  b.vz += z
  b.wx -= 2.5 * ny * z
  b.wy += 2.5 * nx * z
  b.wz -= 2.5 * t
  bat.omega -= k * (arm * j + tangent * t)
  return closing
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
    const d = Math.abs((b.x - x) * dy - (b.y - y) * dx) / bat.length
    t -= (d * (r - bat.tip)) / (bat.length * bat.length)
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
  if (bat) return strike(b, bat, nx, ny, rr - d, e, grip)
  return contact(b, nx, ny, nz, rr - d, e, grip)
}

// Closed sockets hold steel rigidly. A magnet alone leaves the ball free.
export function collide(a: Sphere, b: Sphere, fixedA: boolean, fixedB: boolean) {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z
  const d2 = x * x + y * y + z * z
  if (d2 >= 4 * R * R || !d2 || (fixedA && fixedB)) return
  const d = Math.sqrt(d2)
  if (fixedA || fixedB) {
    const sign = fixedA ? -1 : 1
    contact(fixedA ? b : a, (sign * x) / d, (sign * y) / d, (sign * z) / d, 2 * R - d, 0.8, 0.05)
    return
  }
  const impulse = Math.max(0, (-0.96 * ((a.vx - b.vx) * x + (a.vy - b.vy) * y + (a.vz - b.vz) * z)) / d2)
  const delta = (R - d / 2) / d
  a.x += x * delta
  a.y += y * delta
  a.z += z * delta
  b.x -= x * delta
  b.y -= y * delta
  b.z -= z * delta
  a.vx += x * impulse
  a.vy += y * impulse
  a.vz += z * impulse
  b.vx -= x * impulse
  b.vy -= y * impulse
  b.vz -= z * impulse
}

import type { Sphere } from './contact'
import { R } from './table'

// Unit quaternion rotating the ball's local axes into the playfield frame.
export interface Orientation {
  w: number
  x: number
  y: number
  z: number
}

// The contact solver stores R * omega in world axes. Integrate on the
// physics clock so a skid, a free spin or a changing axis survives frame skips.
export function spinBall(b: Sphere & { orientation?: Orientation }, dt: number) {
  const speed = Math.sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz)
  if (!speed) return
  const q = (b.orientation ??= { w: 1, x: 0, y: 0, z: 0 })
  const half = (speed * dt) / (2 * R)
  const w = Math.cos(half),
    scale = Math.sin(half) / speed
  const x = b.wx * scale,
    y = b.wy * scale,
    z = b.wz * scale
  const { w: a, x: i, y: j, z: k } = q
  q.w = w * a - x * i - y * j - z * k
  q.x = w * i + x * a + y * k - z * j
  q.y = w * j + y * a + z * i - x * k
  q.z = w * k + z * a + x * j - y * i
}

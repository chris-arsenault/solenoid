import { contact, normal, type Sphere } from './contact'
import { R, inserts } from './table'

// A shallow sag in the plywood and slightly proud or sunken lamp inserts.
// The ball sees the same slope at the same spot on each pass. Both the
// displacement and its gradient vanish at the edge of each patch.
const patches = [
  { x: 294, y: 743, height: -0.32, rx: 265, ry: 291 },
  ...inserts.map((lamp) => ({ ...lamp, rx: 40, ry: 25 })),
]

export function deckContact(b: Sphere, dt: number) {
  let h = 0,
    nx = 0,
    ny = 0
  if (b.y > 452 && b.x < 560) {
    for (const p of patches) {
      const x = (b.x - p.x) / p.rx
      const y = (b.y - p.y) / p.ry
      const q = 1 - x * x - y * y
      if (q <= 0) continue
      h += p.height * q * q
      nx += (4 * p.height * x * q) / p.rx
      ny += (4 * p.height * y * q) / p.ry
    }
  }
  const scale = 1 / Math.sqrt(1 + nx * nx + ny * ny)
  const depth = R - (b.z - h) * scale
  if (depth <= 0) return
  contact(b, nx * scale, ny * scale, scale, depth, 0.25, 0.09)

  // Rolling friction acts through a resisting moment at the contact
  // patch, separate from sliding friction. Spin is stored as R * omega.
  const rolling = Math.sqrt(b.wx * b.wx + b.wy * b.wy)
  if (rolling > 0) {
    const loss = Math.min(1, (2.5 * 0.002 * normal * dt) / rolling)
    b.wx *= 1 - loss
    b.wy *= 1 - loss
  }
  b.wz *= 1 - 0.42 * dt
}

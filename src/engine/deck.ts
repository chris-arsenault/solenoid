import { contact, R, type Sphere } from './contact'

interface Contour {
  x: number
  y: number
  rx: number
  ry: number
  height: number
}

// Coordinates are in millimetres in the inclined deck's frame. Each
// contour and its gradient vanish at the edge of its elliptical patch.
export function makeDeck(
  width: number,
  glass: number,
  degrees: number,
  patches: readonly Contour[] = [],
) {
  const pitch = (degrees * Math.PI) / 180
  const down = 9810 * Math.sin(pitch)
  const normal = 9810 * Math.cos(pitch)
  function advance(b: Sphere, dt: number) {
    b.vy += down * dt
    b.vz -= normal * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    deckContact(b, dt)
    if (b.z > glass - R) contact(b, 0, 0, -1, b.z - glass + R, 0.38, 0.12)
    // The timber sides and headboard extend all the way to the glass.
    if (b.x < R + 3) contact(b, 1, 0, 0, R + 3 - b.x, 0.45, 0.12)
    if (b.x > width - R - 3) contact(b, -1, 0, 0, b.x - width + R + 3, 0.45, 0.12)
    if (b.y < R + 3) contact(b, 0, 1, 0, R + 3 - b.y, 0.45, 0.12)
  }
  function deckContact(b: Sphere, dt: number) {
    let h = 0,
      nx = 0,
      ny = 0
    for (const p of patches) {
      const x = (b.x - p.x) / p.rx
      const y = (b.y - p.y) / p.ry
      const q = 1 - x * x - y * y
      if (q <= 0) continue
      h += p.height * q * q
      nx += (4 * p.height * x * q) / p.rx
      ny += (4 * p.height * y * q) / p.ry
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

  return { advance }
}

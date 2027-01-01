import { contact, edge, R, type Sphere } from './contact'

// Sections cut across a ribbon of steel. Wire centers are (x,y) ± (nx,ny) w/2.
// Heights are normal to the cabinet, before its pitch is applied.
export interface Section {
  x: number
  y: number
  z: number
  w: number
  nx: number
  ny: number
}

export function cuts(n: number, at: (t: number) => Section) {
  return Array.from({ length: n + 1 }, (_, i) => at(i / n))
}

export function downhill(x: number, y: number, z: number, w: number): Section {
  return { x, y, z, w, nx: -1, ny: 0 }
}

export const smooth = (t: number) => t * t * (3 - 2 * t)

export const wireRadius = 2
function wire(c: Section, sign: number) {
  return { x: c.x + (sign * c.nx * c.w) / 2, y: c.y + (sign * c.ny * c.w) / 2 }
}

interface Patch {
  a: Section
  b: Section
  shield?: { glass: number; mouth: Section; slope: number }
  minZ: number
  maxZ: number
  left: ReturnType<typeof wire>
  leftEnd: ReturnType<typeof wire>
  right: ReturnType<typeof wire>
  rightEnd: ReturnType<typeof wire>
}

const cellSize = 50
const bin = (coordinate: number) => Math.floor(coordinate / cellSize)

// Broad phase for the 1 ms solver. A track can have any number of
// independent strips. Rails and floors are visited in assembly order.
export class RampTrack {
  private readonly columns: number
  private readonly rows: number
  private readonly cells: Patch[][]

  constructor(width: number, length: number) {
    this.columns = Math.ceil(width / cellSize)
    this.rows = Math.ceil(length / cellSize)
    this.cells = Array.from({ length: this.columns * this.rows }, () => [])
  }

  // On a straight approach, a clear shield slopes from the glass at the
  // mouth to the cage at the last cut. Other strips have a low wire roof.
  add(strip: Section[], glass?: number) {
    if (strip.length < 2) return
    const mouth = strip[0],
      last = strip[strip.length - 1]
    const run = (last.x - mouth.x) * mouth.ny + (mouth.y - last.y) * mouth.nx
    const shield =
      glass === undefined ? undefined : { glass, mouth, slope: (glass - (last.z + 38)) / run }
    for (let i = 1; i < strip.length; i++) {
      const a = strip[i - 1],
        b = strip[i]
      const p = {
        a,
        b,
        shield,
        minZ: Math.min(a.z, b.z) - R - 3,
        maxZ: glass ?? Math.max(a.z, b.z) + 39 + R,
        left: wire(a, -1),
        leftEnd: wire(b, -1),
        right: wire(a, 1),
        rightEnd: wire(b, 1),
      }
      const xs = [p.left.x, p.leftEnd.x, p.right.x, p.rightEnd.x]
      const ys = [p.left.y, p.leftEnd.y, p.right.y, p.rightEnd.y]
      const xEnd = Math.min(this.columns - 1, bin(Math.max(...xs) + 18))
      const yEnd = Math.min(this.rows - 1, bin(Math.max(...ys) + 18))
      for (let x = Math.max(0, bin(Math.min(...xs) - 18)); x <= xEnd; x++) {
        for (let y = Math.max(0, bin(Math.min(...ys) - 18)); y <= yEnd; y++) {
          this.cells[x + this.columns * y].push(p)
        }
      }
    }
  }

  // Return the strongest rail impact, or undefined outside the track's cells.
  contact(b: Sphere) {
    const local = this.cells[bin(b.x) + this.columns * bin(b.y)]
    if (!local?.length) return
    let touching = false,
      impact = 0
    for (const p of local) {
      if (b.z < p.minZ || b.z > p.maxZ) continue
      impact = Math.max(impact, sideRails(b, p))
      if (!touching) touching = surface(b, p)
    }
    return impact
  }
}

// Locate the sphere over the strip between the cuts. Signed cut distances
// give the height interpolation and its derivatives, including in a U-turn.
function surface(b: Sphere, p: Patch) {
  const a = p.a,
    c = p.b
  const u = (b.x - a.x) * a.ny - (b.y - a.y) * a.nx
  const v = (b.y - c.y) * c.nx - (b.x - c.x) * c.ny
  if (u < 0 || v < 0 || u + v < 0.001) return false
  const t = u / (u + v)
  const nx = a.nx + (c.nx - a.nx) * t,
    ny = a.ny + (c.ny - a.ny) * t
  const across = (b.x - a.x - (c.x - a.x) * t) * nx + (b.y - a.y - (c.y - a.y) * t) * ny
  if (Math.abs(across) > (a.w + (c.w - a.w) * t) / 2) return false
  const height = a.z + (c.z - a.z) * t
  const slope = (c.z - a.z) / (u + v)
  const nz = 1 / Math.sqrt(1 + slope * slope)
  const gap = (b.z - height) * nz
  if (gap < 0) {
    if (gap > -R - 2) contact(b, ny * slope * nz, -nx * slope * nz, -nz, R + 2 + gap, 0.14, 0.05)
    return true
  }
  if (gap < R) contact(b, -ny * slope * nz, nx * slope * nz, nz, R - gap, 0.04, 0.11)
  // An airborne entrance meets the underside of the approach shield
  // before the first turn. Beyond that, the cage follows the track.
  if (p.shield) {
    const { glass, slope, mouth } = p.shield
    const along = (b.x - mouth.x) * mouth.ny + (mouth.y - b.y) * mouth.nx
    const scale = 1 / Math.hypot(1, slope)
    const clearance = (glass - along * slope - b.z) * scale
    if (clearance < R)
      contact(b, -mouth.ny * slope * scale, mouth.nx * slope * scale, -scale, R - clearance, 0.15, 0.05)
  } else if (height > 23 && gap > 38 - R)
    contact(b, ny * slope * nz, -nx * slope * nz, -nz, gap - 38 + R, 0.15, 0.05)
  return true
}

function sideRails(b: Sphere, p: Patch) {
  if (b.z < p.minZ + 3) return 0
  const l = edge(b, p.left.x, p.left.y, p.leftEnd.x, p.leftEnd.y, wireRadius, 0.15, 0.045)
  const r = edge(b, p.right.x, p.right.y, p.rightEnd.x, p.rightEnd.y, wireRadius, 0.15, 0.045)
  return Math.max(l, r)
}

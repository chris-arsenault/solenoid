import { R, edge, type Sphere, type Bat } from './contact'

export interface Pivot {
  x: number
  y: number
  length: number
  side: 1 | -1
  rest: number
  raised: number
  crank: number
  torque: number
}

const rad = Math.PI / 180
// Kilograms and metres. Reflect the plunger and link through the crank
// into the inertia seen by the bat shaft.
export function makeBat({ x, y, side, rest, raised, crank, length }: Pivot): Bat {
  const angle = rest * rad
  return {
    x,
    y,
    side,
    length,
    r: 11,
    tip: 7,
    angle,
    omega: 0,
    x2: x + side * length * Math.cos(angle),
    y2: y + length * Math.sin(angle),
    rest: angle,
    raised: raised * rad,
    inertia: (0.068 * (length / 1000) ** 2) / 3 + 0.12 * (crank / 1000) ** 2,
    current: 0,
    energized: false,
    holding: false,
  }
}

export function driveBat(f: Bat, p: Pivot, on: boolean, dt: number) {
  f.energized = on
  if (!on) f.holding = false
  else if (f.angle === f.raised) f.holding = true

  // Coil current approaches the supply or the lower hold winding. The field
  // persists briefly on release, including during a quick re-flip.
  const target = !on ? 0 : f.holding ? Math.sqrt(0.44 / p.torque) : 1
  const tau = target > f.current ? 0.003 : 0.0017
  f.current += (target - f.current) * (1 - Math.exp(-dt / tau))

  const stroke = f.rest - f.angle
  const drive = p.torque * f.current ** 2
  const spring = 0.108 + 0.096 * stroke
  const damping = (f.energized ? 0.0082 : 0.0021) * f.omega
  f.omega += ((spring - drive - damping) * dt) / f.inertia
  f.angle += f.omega * dt
  if (f.angle <= f.raised || f.angle >= f.rest) {
    f.angle = f.angle <= f.raised ? f.raised : f.rest
    f.omega = Math.abs(f.omega) > 8 ? -0.07 * f.omega : 0
  }
  f.x2 = f.x + f.side * f.length * Math.cos(f.angle)
  f.y2 = f.y + f.length * Math.sin(f.angle)
}

export function batContact(b: Sphere, f: Bat) {
  const reach = f.length + f.r + R
  if (Math.abs(b.y - f.y) > reach || Math.abs(b.x - f.x) > reach) return 0
  return edge(b, f.x, f.y, f.x2, f.y2, f.r, 0.88, 0.75, f)
}

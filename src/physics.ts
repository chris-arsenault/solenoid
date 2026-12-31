import type { Switch } from './events'
import { R, core, inlanes, lanes, outlanes, pops, ramp, shooter, spinner, walls } from './table'

type Hit = (type: Switch, index: number, strength: number, pan: number) => void
const clamp = (t: number) => Math.max(0, Math.min(1, t))
const gravity = 9810,
  pitch = (6.5 * Math.PI) / 180
const down = gravity * Math.sin(pitch),
  normal = gravity * Math.cos(pitch)
const batLength = 78,
  rest = (26 * Math.PI) / 180,
  raised = (-36 * Math.PI) / 180

function makeBat(x: number, side: number) {
  return {
    x,
    y: 942,
    side,
    r: 11,
    tip: 7,
    angle: rest,
    omega: 0,
    x2: x + side * batLength * Math.cos(rest),
    y2: 942 + batLength * Math.sin(rest),
  }
}
type Bat = ReturnType<typeof makeBat>

function makeBall(auto: boolean) {
  return {
    ...shooter,
    z: R,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    waiting: true,
    auto,
    held: 0,
    cool: 0,
    kick: 0,
    noise: 0,
  }
}
type Ball = ReturnType<typeof makeBall>

// Surface-relative impulse at a sphere contact. Angular velocity is stored
// multiplied by the ball radius. I = 2/5 mR² gives the factor 3.5 below.
function contact(
  b: Ball,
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

// Project onto a rail or a moving tapered bat. Surface speed follows the
// actual point of impact, so tapping, holding and hitting near the tip differ.
function edge(
  b: Ball,
  x: number,
  y: number,
  x2: number,
  y2: number,
  r: number,
  bounce: number,
  grip: number,
  bat?: Bat,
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
  const d2 = px * px + py * py
  if (d2 >= rr * rr) return 0
  const d = Math.sqrt(d2) || 1,
    nx = px / d,
    ny = py / d
  const w = bat ? bat.side * bat.omega : 0
  const ux = -w * (b.y - y - ny * R),
    uy = w * (b.x - x - nx * R)
  const speed = (ux - b.vx) * nx + (uy - b.vy) * ny
  const e = bounce > 0.7 ? bounce / (1 + 0.00015 * Math.max(0, speed)) : bounce
  return contact(b, nx, ny, 0, rr - d, e, grip, ux, uy)
}

// Sidewalls follow the same ribbon as the art. The climb is supported by a
// solid housing, the return bridge leaves room for a second ball underneath.
const rails = ramp.slice(1).flatMap((s, i) => {
  const a = ramp[i]
  return [-1, 1].map((sign) => ({
    x: a.x + (sign * a.w * a.nx) / 2,
    y: a.y + (sign * a.w * a.ny) / 2,
    x2: s.x + (sign * s.w * s.nx) / 2,
    y2: s.y + (sign * s.w * s.ny) / 2,
    base: i < 28 ? 0 : a.z - 2,
    top: s.z + 24,
  }))
})
function tower(b: Ball) {
  if (b.x < 307 || b.y < 100 || b.y > 766) return
  for (const s of rails) {
    if (b.z < s.base - R || b.z > s.top + R || Math.abs(b.x - s.x) > 36 || Math.abs(b.y - s.y) > 37)
      continue
    edge(b, s.x, s.y, s.x2, s.y2, 2, 0.22, 0.06)
  }
  for (let i = 1; i < ramp.length; i++) {
    const a = ramp[i - 1],
      c = ramp[i]
    if (Math.abs(b.x - a.x) > 55 || Math.abs(b.y - a.y) > 55) continue
    // Adjacent cross sections delimit a patch of the ramp. Use signed
    // distances to the two cuts to interpolate the local height and gradient.
    const u = (b.x - a.x) * a.ny - (b.y - a.y) * a.nx
    const v = (b.y - c.y) * c.nx - (b.x - c.x) * c.ny
    if (u < 0 || v < 0 || u + v < 0.001) continue
    const t = u / (u + v),
      nx = a.nx + t * (c.nx - a.nx),
      ny = a.ny + t * (c.ny - a.ny)
    const across = (b.x - a.x - t * (c.x - a.x)) * nx + (b.y - a.y - t * (c.y - a.y)) * ny
    if (Math.abs(across) > (a.w + t * (c.w - a.w)) / 2) continue
    const height = a.z + t * (c.z - a.z),
      slope = (c.z - a.z) / (u + v)
    const nz = 1 / Math.sqrt(1 + slope * slope)
    const gap = (b.z - height) * nz
    if (gap < 0 && gap > -R) contact(b, ny * slope * nz, -nx * slope * nz, -nz, R + gap, 0.12, 0.05)
    if (gap >= 0 && gap < R) contact(b, -ny * slope * nz, nx * slope * nz, nz, R - gap, 0.04, 0.12)
    // Clear retaining wires keep a fast ball in the channel at the crest.
    if (i >= 12 && gap > 38 - R)
      contact(b, ny * slope * nz, -nx * slope * nz, -nz, gap - 38 + R, 0.15, 0.05)
    return
  }
}

function collide(a: Ball, b: Ball) {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z
  const d = Math.sqrt(x * x + y * y + z * z)
  if (d >= 2 * R || !d) return
  if (a.held > 0 || b.held > 0) {
    const sign = a.held > 0 ? -1 : 1
    contact(sign > 0 ? a : b, (sign * x) / d, (sign * y) / d, (sign * z) / d, 2 * R - d, 0.8, 0.05)
    return
  }
  const impulse = Math.max(
    0,
    (-0.96 * ((a.vx - b.vx) * x + (a.vy - b.vy) * y + (a.vz - b.vz) * z)) / (d * d),
  )
  const delta = (R - d / 2) / d
  a.x += x * delta
  b.x -= x * delta
  a.y += y * delta
  b.y -= y * delta
  a.z += z * delta
  b.z -= z * delta
  a.vx += x * impulse
  b.vx -= x * impulse
  a.vy += y * impulse
  b.vy -= y * impulse
  a.vz += z * impulse
  b.vz -= z * impulse
}

export class Physics {
  balls: Ball[] = []
  flippers = [makeBat(156, 1), makeBat(358, -1)]
  disabled = false
  fuses = [false, false, false, false]
  private pulling?: Ball
  private hit: Hit
  constructor(hit: Hit) {
    this.hit = hit
  }
  get ready() {
    return this.balls.some((b) => b.waiting && !b.auto)
  }
  get magnet() {
    return this.balls.some((b) => b.held > 0)
  }
  serve(auto = false) {
    this.balls.push(makeBall(auto))
  }
  plunge(power: number) {
    const b = this.balls.find((b) => b.waiting && !b.auto)
    if (b) this.launch(b, power)
  }
  private launch(b: Ball, power: number) {
    b.waiting = false
    b.vy = -(1725 + 330 * clamp(power) ** 2)
    this.hit('launch', 0, 0.6 + 0.4 * power, 1)
  }
  nudge(direction: number) {
    if (this.disabled) return
    for (const b of this.balls)
      if (!b.waiting && !b.held) {
        b.vx += direction * 315
        b.vy -= direction ? 90 : 360
      }
  }

  step(dt: number, left: boolean, right: boolean) {
    // One coil, one capture. Competing fields would pin several touching
    // balls around the edge of the cup and none could reach the switch.
    const inField = (b: Ball) =>
      b.cool <= 0 && b.z < 28 && (core.x - b.x) ** 2 + (core.y - b.y) ** 2 < 60 ** 2
    if (this.disabled || this.magnet) this.pulling = undefined
    else if (!this.pulling || !inField(this.pulling)) this.pulling = this.balls.find(inField)

    for (const f of this.flippers) {
      const on = !this.disabled && (f.side > 0 ? left : right)
      if (on && f.angle === rest) this.hit('flip', f.side > 0 ? 0 : 1, 0.75, -f.side * 0.65)
      f.omega += (on ? -1900 : 425) * dt
      f.angle += f.omega * dt
      if (f.angle <= raised || f.angle >= rest) {
        f.angle = Math.max(raised, Math.min(rest, f.angle))
        f.omega = 0
      }
      f.x2 = f.x + f.side * batLength * Math.cos(f.angle)
      f.y2 = f.y + batLength * Math.sin(f.angle)
    }
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]
      if (b.waiting) {
        if (
          (b.auto || this.disabled) &&
          !this.balls.some((o) => !o.waiting && (o.x > 498 || (o.x > 370 && o.y < 122)))
        )
          this.launch(b, 0.9)
        continue
      }
      this.move(b, dt)
      if (b.y > 1085) {
        this.balls.splice(i, 1)
        this.hit('drain', 0, 1, (b.x - 257) / 257)
        continue
      }
      for (let j = i + 1; j < this.balls.length; j++)
        if (!this.balls[j].waiting) collide(b, this.balls[j])
    }
  }

  private move(b: Ball, dt: number) {
    const x = b.x,
      y = b.y,
      pan = Math.min(1, (x - 257) / 257)
    b.cool -= dt
    b.kick -= dt
    b.noise -= dt
    const dx = core.x - b.x,
      dy = core.y - b.y,
      dist = Math.sqrt(dx * dx + dy * dy)
    if (b.held > 0) {
      b.held -= dt
      if (b.held > 0 && !this.disabled) return
      b.held = 0
      b.cool = 0.65
      b.vx = -850
      b.vy = 1150
    } else if (this.pulling === b) {
      const pull = (1 - dist / 60) * dt
      b.vx += (dx * 1500 - 42 * b.vx) * pull
      b.vy += (dy * 1500 - 42 * b.vy) * pull
      if (dist < 9 && b.vx * b.vx + b.vy * b.vy < 200 ** 2) {
        b.held = 0.65
        b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0
        this.hit('core', 0, 1, pan)
        return
      }
    }
    b.vy += down * dt
    b.vz -= normal * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    if (b.z < R) contact(b, 0, 0, 1, R - b.z, 0.25, 0.09)
    if (b.z > 138 - R) contact(b, 0, 0, -1, b.z - 138 + R, 0.38, 0.12)
    tower(b)
    this.deck(b, pan)

    if (b.z < 32) {
      if (y > spinner.y && b.y <= spinner.y && b.x < 95) this.hit('spinner', 0, 0.7, pan)
      if (y > 208 && b.y <= 208 && b.x < 76) this.hit('orbit', 0, 1, pan)
      if (y < 130 && b.y >= 130) {
        const i = lanes.findIndex((l) => Math.abs(l.x - b.x) < 29)
        if (i >= 0) this.hit('lane', i, 0.6, pan)
      }
      if (y < 816 && b.y >= 816) {
        for (const i of [0, 1]) {
          if (Math.abs(b.x - inlanes[i].x) < 22) this.hit('inlane', i, 0.6, pan)
          if (Math.abs(b.x - outlanes[i].x) < 22) this.hit('outlane', i, 0.6, pan)
        }
      }
    }
    if (b.z > 60 && x < 424 && b.x >= 424 && b.y < 208) this.hit('ramp', 0, 1, pan)
    // A weak plunge that did not clear the gate returns to the spring.
    if (b.x > 498 && b.y > shooter.y && b.vy > 0)
      Object.assign(b, makeBall(this.disabled || b.auto || this.balls.length > 1))
  }

  private deck(b: Ball, pan: number) {
    for (const w of walls) {
      if (
        b.x < Math.min(w.x, w.x2) - 22 ||
        b.x > Math.max(w.x, w.x2) + 22 ||
        b.y < Math.min(w.y, w.y2) - 22 ||
        b.y > Math.max(w.y, w.y2) + 22
      )
        continue
      const { kind, index } = w
      // Cabinet rails run up to the glass. Airborne balls can clear switches.
      if (b.z >= 34 && kind !== 'guide') continue
      if (kind === 'fuse' && this.fuses[index]) continue
      if (kind === 'gate' && (index ? -1 : 1) * ((w.x2 - w.x) * b.vy - (w.y2 - w.y) * b.vx) > 0) continue
      const soft = kind === 'rubber' || kind === 'sling' || kind === 'zinger'
      const speed = edge(b, w.x, w.y, w.x2, w.y2, w.r, soft ? 0.9 : 0.36, soft ? 0.42 : 0.12)
      if (speed < 60) continue
      if (kind === 'fuse' && !this.disabled) {
        this.fuses[index] = true
        this.hit('fuse', index, Math.min(1, speed / 1250), pan)
      } else if (
        ((kind === 'sling' && b.y < w.y2 - 4) || kind === 'zinger') &&
        !this.disabled &&
        b.kick <= 0
      ) {
        b.kick = 0.065
        b.vx += kind === 'zinger' ? -1680 : index ? -880 : 880
        b.vy -= kind === 'zinger' ? 1270 : 475
        this.hit(kind, index, 1, pan)
      } else if (b.noise <= 0 && speed > 320) {
        b.noise = 0.034
        this.hit('wall', 0, Math.min(1, speed / 2200), pan)
      }
    }
    if (b.z >= 34) return
    for (let i = 0; i < pops.length; i++) {
      const p = pops[i],
        dx = b.x - p.x,
        dy = b.y - p.y,
        d = Math.sqrt(dx * dx + dy * dy)
      if (d >= p.r + R || !d) continue
      contact(b, dx / d, dy / d, 0, p.r + R - d, 0.48, 0.12)
      if (!this.disabled && b.kick <= 0) {
        const force = Math.max(0, 1800 - (b.vx * dx + b.vy * dy) / d)
        b.vx += (force * dx) / d
        b.vy += (force * dy) / d
        b.kick = 0.038
        this.hit('pop', i, 1, pan)
      }
    }
    if (b.y > 875 && b.y < 1010)
      for (const f of this.flippers) {
        const speed = edge(b, f.x, f.y, f.x2, f.y2, f.r, f.omega === 0 ? 0.55 : 0.88, 0.75, f)
        if (speed > 360 && b.noise <= 0) {
          b.noise = 0.035
          this.hit('wall', 0, Math.min(1, speed / 2800), pan)
        }
      }
  }
}

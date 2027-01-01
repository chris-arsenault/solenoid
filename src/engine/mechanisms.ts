import { R, clamp, contact, type Sphere } from './contact'
import type { Rail } from './rails'

// A guide cup draws from all directions. An exposed pole has a finite
// lateral reach and loses grip with height above the deck.
export interface Socket {
  x: number
  y: number
  range: number
  width?: number
}

export function seat(b: Sphere, socket: Socket, dt: number) {
  const x = socket.x - b.x,
    y = socket.y - b.y,
    d = Math.hypot(x, y)
  const { range, width } = socket
  const field =
    width !== undefined
      ? clamp(1 - (x * x + b.z * b.z - R * R) / (width * width) - (y / range) ** 2) ** 2
      : 1 - d / range
  if (field <= 0) return false
  const grip = dt * field
  b.vx += (x * 21000 - 250 * b.vx) * grip
  b.vy += (y * 21000 - 250 * b.vy) * grip
  if (d > 1.2 || b.z > R + 1.2 || b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > 120 * 120) return false
  b.x = socket.x
  b.y = socket.y
  b.z = R
  b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0
  return true
}

// Only the stretched rubber trips the leaf switch. The ends wrap
// around solid posts and cannot fire from the inlane.
export function kickSling(b: Sphere, w: Rail, sign: 1 | -1) {
  const dx = w.x2 - w.x,
    dy = w.y2 - w.y,
    length = Math.hypot(dx, dy)
  const along = ((b.x - w.x) * dx + (b.y - w.y) * dy) / length
  const front = sign * ((b.x - w.x) * dy - (b.y - w.y) * dx)
  if (front <= 0 || along < w.r || along > length - w.r) return false
  const impulse = (sign * 1000) / length
  b.vx += impulse * dy
  b.vy -= impulse * dx
  return true
}

export class Bumper {
  private reset = 0
  constructor(private readonly ring: { x: number; y: number; r: number }) {}

  step(dt: number) {
    this.reset -= dt
  }

  // The ring still rebounds during recovery. The switch reports a coil
  // firing even if the passive rebound already made the ball fast enough.
  contact(b: Sphere, enabled: boolean) {
    const { x, y, r } = this.ring
    const dx = b.x - x,
      dy = b.y - y,
      d = Math.hypot(dx, dy)
    if (d >= r + R || !d) return false
    contact(b, dx / d, dy / d, 0, r + R - d, 0.48, 0.12)
    if (!enabled || this.reset > 0) return false
    const force = Math.max(0, 1200 - (b.vx * dx + b.vy * dy) / d)
    b.vx += (force * dx) / d
    b.vy += (force * dy) / d
    this.reset = 0.22
    return true
  }
}

export class Spinner {
  angle = 0
  private spin = 0

  strike(b: Sphere, slope: number) {
    const speed = b.vy + slope * b.vx
    this.spin = 0.2 * this.spin + 0.031 * speed
    b.vy -= 0.015 * speed
  }
  step(dt: number) {
    if (!this.spin) return 0
    const before = this.angle
    this.spin -= dt * (3.3 * this.spin + 55 * Math.sin(before))
    this.angle += dt * this.spin
    const turn = (angle: number) => Math.round(angle / (Math.PI * 2))
    const hit = turn(before) !== turn(this.angle) ? clamp(Math.abs(this.spin) / 55) : 0
    if (Math.abs(this.spin) < 0.01 && Math.abs(Math.sin(this.angle)) < 0.002) {
      this.spin = 0
      this.angle = 0
    }
    return hit
  }
}

// A retractable rubber post (typically between the lower flippers). Once its
// timer expires it waits until steel clears the swept radius before dropping.
export class CenterPost {
  up = false
  timer = 0
  constructor(readonly post: { x: number; y: number; r: number }) {}

  raise(seconds: number) {
    this.up = true
    this.timer = Math.max(this.timer, seconds)
  }

  reset() {
    this.up = false
    this.timer = 0
  }

  step(dt: number, balls: readonly Sphere[]) {
    if (!this.up) return
    if (this.timer > 0) this.timer = Math.max(0, this.timer - dt)
    if (this.timer > 0) return
    const { x, y, r } = this.post
    const clear = balls.every((b) => Math.hypot(b.x - x, b.y - y) > r + R + 2)
    if (clear) this.up = false
  }

  contact(b: Sphere) {
    if (!this.up) return 0
    const { x, y, r } = this.post
    const dx = b.x - x,
      dy = b.y - y,
      d = Math.hypot(dx, dy)
    if (d >= r + R || !d) return 0
    return contact(b, dx / d, dy / d, 0, r + R - d, 0.72, 0.14)
  }
}

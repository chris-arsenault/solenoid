import { ballMass, clamp, type Sphere } from './contact'

// The shooter trough supports the ball just ahead of the resting tip. The
// shaft can be drawn back behind it without dragging steel down the lane.
// kg, N/m, N s/m and mm. Positions and velocities are positive downhill.
const shaftMass = 0.105
const stiffness = 136
const damping = 0.32
const preload = 13
const stroke = 59

export const drawLength = (power: number) => stroke * clamp(power)

export class Plunger {
  constructor(private readonly restY: number) {}

  travel = 0
  velocity = 0

  release(power: number) {
    this.travel = drawLength(power)
    this.velocity = 0
  }

  // Advance the free shaft to the instant the rubber reaches the ball.
  // Interpolate the crossing inside the millisecond so that small changes
  // in draw affect the exit speed, even within the same simulation tick.
  step(dt: number) {
    // At full extension the forward buffer takes whatever remains of
    // the last impact. Positive velocity is a rollback driving the rod.
    if (!this.travel && this.velocity <= 0) {
      this.velocity = 0
      return
    }
    const a = (-stiffness * (this.travel + preload) - damping * this.velocity) / shaftMass
    const next = this.travel + (this.velocity + 0.5 * a * dt) * dt
    if (next > 0) {
      this.travel = next
      this.velocity += a * dt
      if (next > stroke) {
        this.travel = stroke
        this.velocity = 0
      }
      return
    }
    this.velocity = -Math.sqrt(this.velocity ** 2 - 2 * a * this.travel)
    this.travel = 0
  }

  // Equal and opposite impulses at the flat plunger tip.
  strike(b: Sphere) {
    const face = this.restY + this.travel
    if (b.y < face) return 0
    b.y = face
    const closing = b.vy - this.velocity
    if (closing <= 0) return 0
    const restitution = 0.7 * clamp(closing / 1200)
    const impulse = ((1 + restitution) * closing) / (1 / ballMass + 1 / shaftMass)
    this.velocity += impulse / shaftMass
    b.vy -= impulse / ballMass
    return closing
  }
}

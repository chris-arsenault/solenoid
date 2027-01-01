import { expect, it } from 'vitest'
import { R, ballMass, edge, type Bat, type Sphere } from '../src/engine/contact'
import { driveBat, makeBat } from '../src/engine/flipper'
import { pivots } from '../src/tables/solenoid/table'

function drive(f: Bat, on: boolean, ms: number) {
  const p = pivots.find((pivot) => pivot.x === f.x)!
  for (let i = 0; i < ms; i++) driveBat(f, p, on, 0.001)
}

// Position steel just touching the rubber along the length of a moving bat.
function incoming(f: Bat, at: number, speed: number): Sphere {
  const dx = Math.cos(f.angle)
  const dy = Math.sin(f.angle)
  const offset = R + f.r + ((f.tip - f.r) * at) / f.length - 0.04
  return {
    x: f.x + f.side * (dx * at + dy * offset),
    y: f.y + dy * at - dx * offset,
    z: R,
    vx: -f.side * dy * speed,
    vy: dx * speed,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
  }
}
function strike(b: Sphere, f: Bat) {
  const closing = edge(b, f.x, f.y, f.x2, f.y2, f.r, 0.88, 0.75, f)
  expect(closing).toBeGreaterThan(0)
}

it('builds current, coasts into the end stop, switches to hold and returns under spring tension', () => {
  for (const p of pivots) {
    const f = makeBat(p)
    drive(f, true, 1)
    const first = f.current
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(0.5)
    drive(f, true, 8)
    const peak = f.current
    expect(peak).toBeGreaterThan(0.9)
    expect(f.omega).toBeLessThan(-10)
    expect(f.angle).toBeLessThan(f.rest)
    expect(f.holding).toBe(false)
    drive(f, true, 60)
    expect(f.holding).toBe(true)
    expect(f.current).toBeLessThan(peak)
    expect(f.angle).toBe(f.raised)
    expect(f.omega).toBe(0)
    drive(f, false, 12)
    expect(f.angle).toBeGreaterThan(f.raised)
    expect(f.angle).toBeLessThan(f.rest)
    expect(f.omega).toBeGreaterThan(0)
    drive(f, false, 100)
    expect(f.angle).toBe(f.rest)
    expect(f.omega).toBe(0)
  }
})

it('recoils on impact and conserves angular momentum around either pivot, including ball spin', () => {
  for (const p of pivots.slice(0, 2)) {
    const f = makeBat(p)
    drive(f, true, 12)
    const b = incoming(f, 60, 650)
    b.vx += f.side * 530
    b.wz = 235
    const incomingBall = { ...b }
    const omega = f.omega
    strike(b, f)
    expect(b.vy).toBeLessThan(0)
    expect(f.omega).toBeGreaterThan(omega)
    expect(b.wz).not.toBe(incomingBall.wz)
    // Measure both velocities at the resolved contact point.
    const momentum = (v: Sphere, w: number) =>
      f.side * f.inertia * 1e6 * w +
      ballMass * ((b.x - f.x) * v.vy - (b.y - f.y) * v.vx + 0.4 * R * v.wz)
    expect(momentum(b, f.omega)).toBeCloseTo(momentum(incomingBall, omega), 8)
  }
})

it('allows a fast return to push down a held bat while the rest stop bears a dead bounce', () => {
  const f = makeBat(pivots[0])
  strike(incoming(f, 52, 1200), f)
  expect(f.omega).toBe(0)
  drive(f, true, 100)
  strike(incoming(f, 52, 1200), f)
  expect(f.omega).toBeGreaterThan(0)
  drive(f, true, 6)
  expect(f.angle).toBeGreaterThan(f.raised)
  drive(f, true, 100)
  expect(f.angle).toBe(f.raised)
})

it('dissipates backspin against the rubber, lifting steel without adding kinetic energy', () => {
  const f = makeBat(pivots[0])
  const b = incoming(f, 55, 680)
  b.wx = -2300
  const energy = () => b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + 0.4 * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2)
  const before = energy()
  strike(b, f)
  expect(f.omega).toBe(0)
  expect(b.vz).toBeGreaterThan(0)
  expect(energy()).toBeLessThan(before)
})

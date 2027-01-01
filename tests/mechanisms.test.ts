import { expect, it } from 'vitest'
import { R } from '../src/engine/contact'
import { makeDeck } from '../src/engine/deck'
import { Bumper } from '../src/engine/mechanisms'
import { batContact, makeBat } from '../src/engine/flipper'

function ball(x: number, y: number, vx = 0) {
  return { x, y, z: R, vx, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }
}

it('uses the pitch, boundaries and contour heights of each deck', () => {
  const patch = { x: 700, y: 200, rx: 80, ry: 80, height: 1.5 }
  const level = makeDeck(800, 120, 0, [patch])
  const pitched = makeDeck(710, 150, 8)
  const b = ball(patch.x, patch.y)
  b.z += patch.height
  level.advance(b, 0.001)
  expect(b.z).toBeCloseTo(R + patch.height)
  expect(b.vy).toBe(0)
  expect(b.x).toBe(patch.x)
  pitched.advance(b, 0.001)
  expect(b.vy).toBeGreaterThan(0)
  expect(b.x).toBeLessThan(patch.x)
  expect(b.z).toBeLessThan(R + patch.height)
})

it('uses the actual bat length for reach and inertia', () => {
  const pivot = { x: 200, y: 700, side: 1, rest: 0, raised: -45, crank: 18, torque: 3 } as const
  const short = makeBat({ ...pivot, length: 50 })
  const long = makeBat({ ...pivot, length: 100 })
  expect(short.inertia).toBeLessThan(long.inertia)
  const b = ball(319, 700, -500)
  expect(batContact(b, short)).toBe(0)
  expect(batContact(b, long)).toBeGreaterThan(0)
  expect(b.vx).toBeGreaterThan(0)
})

it('keeps passive rebound during coil recovery and resets each bumper independently', () => {
  const ring = { x: 80, y: 160, r: 20 }
  const first = new Bumper(ring)
  const second = new Bumper(ring)
  const incoming = () => ball(113, 160, -600)
  const fast = ball(113, 160, 1400)
  expect(first.contact(fast, true)).toBe(true)
  expect(fast.vx).toBe(1400)
  const rebound = incoming()
  expect(first.contact(rebound, true)).toBe(false)
  expect(rebound.vx).toBeGreaterThan(0)
  expect(rebound.vx).toBeLessThan(1200)
  expect(second.contact(incoming(), true)).toBe(true)
  first.step(0.221)
  expect(first.contact(incoming(), false)).toBe(false)
  const fired = incoming()
  expect(first.contact(fired, true)).toBe(true)
  expect(fired.vx).toBeCloseTo(1200)
})

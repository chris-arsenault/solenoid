import { expect, it } from 'vitest'
import { spinBall } from '../src/engine/orientation'
import { Physics } from '../src/tables/solenoid/physics'
import { R } from '../src/engine/contact'

function airborne() {
  const p = new Physics(() => {})
  p.serve()
  const b = Object.assign(p.balls[0], { waiting: false, x: 288, y: 750, z: 90 })
  return { p, b }
}

it('a sliding ball only starts to roll when the wood applies friction', () => {
  const { p, b } = airborne()
  b.vx = 430
  for (let i = 0; i < 100; i++) p.step(0.001, false, false)
  expect(b.x).toBeGreaterThan(325)
  expect(b.orientation).toBeUndefined()
  for (let i = 0; i < 40; i++) p.step(0.001, false, false)
  expect(b.orientation!.y).toBeGreaterThan(0)
})

it('integrates R times angular velocity on the physics clock during flight', () => {
  const { p, b } = airborne()
  b.wz = (R * Math.PI) / 0.1
  for (let i = 0; i < 50; i++) p.step(0.001, false, false)
  expect(b.orientation!.w).toBeCloseTo(Math.SQRT1_2, 10)
  expect(b.orientation!.z).toBeCloseTo(Math.SQRT1_2, 10)
})

it('composes successive quarter turns around world axes in order', () => {
  const { b } = airborne()
  const quarter = (R * Math.PI) / 2
  b.wx = quarter
  spinBall(b, 1)
  b.wx = 0
  b.wy = quarter
  spinBall(b, 1)
  const { w, x, y, z } = b.orientation!
  expect(w).toBeCloseTo(0.5)
  expect(x).toBeCloseTo(0.5)
  expect(y).toBeCloseTo(0.5)
  expect(z).toBeCloseTo(-0.5)
})

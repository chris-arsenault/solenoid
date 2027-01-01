import { expect, it } from 'vitest'
import { R } from '../src/engine/contact'
import { brake, driveMagnet } from '../src/engine/magnet'
import { cuts, RampTrack } from '../src/engine/ramps'

it('places a shielded cross-table ramp and its rails on an independent playfield', () => {
  const track = new RampTrack(990, 1300)
  // Travel along +X. Halfway up, the floor is at 30 and the shield at 109.
  track.add(
    cuts(4, (t) => ({ x: 700 + 200 * t, y: 1160, z: 60 * t, w: 50, nx: 0, ny: 1 })),
    120,
  )
  const b = { x: 800, y: 1160, z: 100, vx: 0, vy: 0, vz: 500, wx: 0, wy: 0, wz: 0 }
  track.contact(b)
  expect(b.z).toBeLessThan(109 - R)
  expect(b.vx).toBeLessThan(0)
  expect(b.vz).toBeLessThan(0)
  Object.assign(b, { x: 800, y: 1172, z: 42, vx: 0, vy: 600, vz: -100 })
  expect(track.contact(b)).toBeGreaterThan(0)
  expect(b.vy).toBeLessThan(0)
  expect(b.z).toBeGreaterThan(42)
})

it('brakes only across the strip and pulls toward a powered pole', () => {
  const b = { x: 200, y: 104, z: R, vx: 0, vy: 1000, vz: 0, wx: 100, wy: 0, wz: 0 }
  brake(b, 0.01, 0.03, 94, 100, 110)
  expect(b.vy).toBeCloseTo(1000 * Math.exp(-0.03 * 4))
  expect(b.wx).toBeCloseTo(b.vy / 10)
  const coil = { current: 0 }
  const pole = { x: 205, y: 104, z: 0 }
  expect(driveMagnet(b, pole, 10, coil, true, 0.001)).toBe(true)
  expect(b.vx).toBeGreaterThan(0)
  expect(b.vz).toBeLessThan(0)
  const peak = coil.current
  expect(driveMagnet(b, pole, 10, coil, false, 0.001)).toBe(true)
  expect(coil.current).toBeLessThan(peak)
})

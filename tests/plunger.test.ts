import { expect, it } from 'vitest'
import { Physics } from '../src/tables/solenoid/physics'
import { drawLength, Plunger } from '../src/engine/plunger'
import { ballMass } from '../src/engine/contact'
import { shooter } from '../src/tables/solenoid/table'

function table(auto = false) {
  const events: string[] = []
  const p = new Physics((name) => events.push(name))
  p.serve(auto)
  const tick = (ms: number) => {
    for (let i = 0; i < ms; i++) p.step(0.001, false, false)
  }
  return { p, b: p.balls[0], events, tick }
}

it('leaves the ball seated until contact and ignores a second release mid-stroke', () => {
  const { p, b, events, tick } = table()
  p.plunge(0)
  tick(100)
  expect(p.ready).toBe(true)
  p.plunge(1)
  expect(p.ready).toBe(false)
  tick(20)
  expect(p.plunger.travel).toBeLessThan(drawLength(1))
  expect(p.plunger.travel).toBeGreaterThan(0)
  expect(p.plunger.velocity).toBeLessThan(0)
  expect(b.y).toBe(shooter.y)
  expect(b.vy).toBe(0)
  expect(events).not.toContain('launch')
  const before = p.plunger.travel
  p.plunge(0.5)
  expect(p.plunger.travel).toBe(before)
  tick(30)
  expect(b.y).toBeLessThan(shooter.y)
  expect(events.filter((e) => e === 'launch')).toHaveLength(1)
})

it('loses spring energy to damping and transfers opposite impulses through the rubber', () => {
  const s = new Plunger(shooter.y)
  const { b } = table()
  s.release(1)
  // 105 g shaft, 136 N/m spring and 13 mm preload.
  const stored = (136 / 2) * (((s.travel + 13) / 1000) ** 2 - 0.013 ** 2)
  for (let i = 0; i < 100 && s.travel; i++) s.step(0.001)
  const incoming = s.velocity
  const kinetic = (0.105 / 2) * (incoming / 1000) ** 2
  expect(kinetic).toBeLessThan(stored)
  expect(kinetic).toBeGreaterThan(0.75 * stored)
  s.strike(b)
  expect(b.vy).toBeLessThan(s.velocity)
  expect(s.velocity).toBeGreaterThan(incoming)
  expect(0.105 * (s.velocity - incoming) + ballMass * b.vy).toBeCloseTo(0, 8)
})

it('responds to fine draw changes within one impact tick and uses the same rod on auto serves', () => {
  const launches = []
  for (const power of [0.65, 0.88, 0.881, 1, null]) {
    const { p, b, tick } = table(power === null)
    if (power !== null) p.plunge(power)
    tick(10)
    expect(p.plunger.travel).toBeGreaterThan(0)
    for (let i = 0; i < 100 && b.waiting; i++) tick(1)
    launches.push(-b.vy)
  }
  expect(launches[0]).toBeGreaterThan(0)
  for (let i = 1; i < 4; i++) expect(launches[i]).toBeGreaterThan(launches[i - 1])
  expect(launches[4]).toBe(launches[3])
})

it('compresses the shaft on rollback and settles without retriggering the launch switch', () => {
  const { p, b, events, tick } = table()
  p.plunge(0.5)
  tick(100)
  let recoil = 0
  for (let i = 0; i < 5000; i++) {
    tick(1)
    recoil = Math.max(recoil, p.plunger.travel)
  }
  expect(recoil).toBeGreaterThan(5)
  expect(p.ready).toBe(true)
  expect(b.y).toBe(shooter.y)
  expect(b.vy).toBe(0)
  expect(p.plunger.velocity).toBe(0)
  expect(events.filter((e) => e === 'launch')).toHaveLength(1)
  expect(events).not.toContain('entry')
  p.plunge(1)
  tick(2500)
  expect(events).toContain('entry')
})

it('registers a marginal plunge that curls around the bottom of the shooter gate', () => {
  const { p, tick, events } = table()
  p.plunge(1835 / 3000)
  tick(3000)
  expect(events.filter((e) => e === 'entry')).toHaveLength(1)
  expect(events).toContain('upper')
})

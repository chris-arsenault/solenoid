import { expect, it } from 'vitest'
import { Game } from '../src/tables/solenoid/game'
import { Physics, type Ball } from '../src/tables/solenoid/physics'
import { ramps } from '../src/tables/solenoid/ramps'
import { R } from '../src/engine/contact'
import { inlanes } from '../src/tables/solenoid/table'

function shoot(b: Ball, side: number, speed: number) {
  const mouth = ramps[side].lift[0]
  const vx = (side ? 1 : -1) * 0.35 * speed
  Object.assign(b, {
    waiting: false,
    x: mouth.x - 0.005 * vx,
    y: mouth.y + 0.005 * speed,
    vx,
    vy: -speed,
  })
}

function run(side: number, speed: number) {
  const hits: string[] = []
  const p = new Physics((name) => hits.push(name))
  p.captureRamp = true
  p.serve()
  const b = p.balls[0]
  shoot(b, side, speed)
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) p.step(0.001, false, false)
  }
  for (let i = 0; i < 900 && !b.pole; i++) tick(1)
  expect(b.pole).toBeDefined()
  return { p, b, hits, tick }
}

it('attracts rolling steel, yields to a nudge and settles against the pitch of each ramp', () => {
  for (const side of [0, 1]) {
    const { p, b, hits, tick } = run(side, 2400)
    const pole = ramps[side].magnet
    const speed = () => Math.hypot(b.vx, b.vy, b.vz)
    const spin = () => Math.hypot(b.wx, b.wy, b.wz)
    const entry = speed()
    expect(entry).toBeGreaterThan(150)
    tick(5)
    expect(speed()).toBeLessThan(entry)
    expect(p.holdSide).toBe(-1)
    for (let i = 0; i < 120 && !b.held; i++) tick(1)
    expect(p.holdSide).toBe(side)
    expect(speed()).toBeGreaterThan(1)
    expect(spin()).toBeGreaterThan(1)
    tick(450)
    expect(speed()).toBeLessThan(1)
    expect(spin()).toBeLessThan(1)
    expect(b.x).toBeCloseTo(pole.x, 1)
    expect(b.y).toBeGreaterThan(pole.y)
    expect(b.y).toBeLessThan(pole.y + 4)
    const rest = b.y
    p.nudge(0)
    tick(20)
    expect(b.y).toBeLessThan(rest - 1)
    tick(450)
    expect(b.y).toBeCloseTo(rest, 1)
    expect(hits.filter((h) => h === 'hold')).toHaveLength(1)
    p.releaseHolds()
    tick(1)
    expect(b.pole!.current).toBeLessThan(1)
    expect(b.pole!.current).toBeGreaterThan(0)
    tick(150)
    expect(b.pole).toBeUndefined()
    expect(b.vy).toBeGreaterThan(100)
  }
})

it('lets a hard airborne shot outrun the capture and still counts its ramp once', () => {
  // The shallower west return puts steel back on the track sooner.
  for (const [side, speed] of [
    [0, 6200],
    [1, 5200],
    [1, 6400],
  ]) {
    const { b, hits, tick } = run(side, speed)
    expect(b.z).toBeGreaterThan(ramps[side].magnet.z + R + 3)
    tick(1100)
    expect(hits).not.toContain('hold')
    expect(hits.filter((h) => h === 'ramp')).toHaveLength(1)
    expect(hits).toContain('inlane')
  }
})

it('lets a collision break a magnetic hold without a release command', () => {
  const { p, b, hits, tick } = run(0, 2400)
  tick(450)
  expect(p.holdSide).toBe(0)
  p.serve()
  // An unqualified ball on the return rail never tripped the entrance opto.
  Object.assign(p.balls[1], { waiting: false, x: b.x, y: b.y - 2 * R - 3, z: b.z + 1, vy: 1800 })
  tick(4)
  expect(b.vy).toBeGreaterThan(1000)
  tick(60)
  expect(p.holdSide).toBe(-1)
  expect(hits.filter((h) => h === 'unhold')).toHaveLength(1)
})

it('lets the same inlane feed produce a hold or a clean escape from each flipper', () => {
  for (const side of [0, 1]) {
    for (const delay of [404, 410]) {
      const hits: string[] = []
      const p = new Physics((event, i) => hits.push(event + i))
      p.captureRamp = true
      p.serve()
      Object.assign(p.balls[0], inlanes[side], { vy: 710, waiting: false })
      for (let t = 0; t < 2200; t++) {
        const pressed = t >= delay && t < delay + 78
        p.step(0.001, pressed && !side, pressed && !!side)
      }
      const target = 1 - side
      expect(hits).toContain('bat' + side)
      expect(hits.filter((event) => event === 'ramp' + target)).toHaveLength(1)
      if (delay === 404) {
        expect(hits).not.toContain('hold' + target)
        expect(hits).toContain('inlane' + target)
      } else expect(p.holdSide).toBe(target)
    }
  }
})

it.each([2600, 3600])('requires an actual hold for overlapping arrivals at %i mm/s', (speed) => {
  const hits: string[] = []
  const game = new Game((name) => hits.push(name))
  const p = game.physics
  game.mode = 'phase'
  shoot(p.balls[0], 0, speed)
  p.serve()
  shoot(p.balls[1], 1, speed)
  let both = false
  for (let t = 0; t < 500; t++) {
    game.step(0.001)
    if (p.balls.length === 2 && p.balls.every(({ pole }) => pole && pole.current > 0 && !pole.reported))
      both = true
  }
  expect(both).toBe(true)
  if (speed === 3600) {
    expect(hits.filter((e) => e === 'ramp')).toHaveLength(2)
    expect(hits).not.toContain('hold')
    expect(game.pairs).toBe(0)
    return
  }
  expect(game.pairs).toBe(1)
  expect(p.holdSide).toBe(-1)
  expect(hits.filter((e) => ['ramp', 'hold', 'unhold'].includes(e))).toEqual([
    'ramp',
    'hold',
    'ramp',
    'unhold',
  ])
})

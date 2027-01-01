import { expect, it } from 'vitest'
import { Game } from '../src/tables/solenoid/game'
import { Physics, type Ball } from '../src/tables/solenoid/physics'
import { ramps } from '../src/tables/solenoid/ramps'
import { R } from '../src/engine/contact'

// Start just outside a mouth. The entrance opto, incline, crest and exit all
// have to be traversed by the same simulated ball.
function approach(b: Ball, side: number, speed = 2400) {
  const vx = (side ? 1 : -1) * 0.35 * speed
  const mouth = ramps[side].lift[0]
  Object.assign(b, {
    waiting: false,
    x: mouth.x - vx * 0.005,
    y: mouth.y + speed * 0.005,
    z: R,
    vx,
    vy: -speed,
  })
}
function table(side: number, speed = 2400) {
  const events: string[] = []
  const p = new Physics((name, i) => events.push(name + i))
  p.serve()
  const b = p.balls[0]
  approach(b, side, speed)
  const tick = (n: number, left = false, right = false) => {
    for (let i = 0; i < n; i++) p.step(0.001, left, right)
  }
  const until = (test: () => boolean) => {
    for (let i = 0; i < 3000 && !test(); i++) tick(1)
    expect(test()).toBe(true)
  }
  return { p, b, tick, events, until }
}

it('rolls back below the energy threshold and clears both elevated turns on fast shots', () => {
  for (const side of [0, 1]) {
    const weak = table(side, 850)
    weak.p.divertEast = true
    weak.tick(130)
    expect(weak.b.z).toBeGreaterThan(R + 12)
    expect(weak.b.vy).toBeGreaterThan(-850)
    weak.until(() => weak.b.y > 500)
    expect(weak.b.z).toBeCloseTo(R)
    expect(weak.events).not.toContain('ramp' + side)
    expect(weak.events).not.toContain('divert1')

    const { p, b, tick, events, until } = table(side, 3600)
    let high = R
    for (let i = 0; i < 1000 && !events.includes('ramp' + side); i++) {
      tick(1)
      high = Math.max(high, b.z)
    }
    // The hot shot actually separates from the track at the rounded summit.
    expect(high).toBeGreaterThan(R + (side ? 86 : 76) + 1)
    until(() => events.includes('inlane' + side))
    expect(events.filter((e) => e.startsWith('ramp'))).toEqual(['ramp' + side])
    expect(b.z).toBeLessThan(22)
    expect(p.balls).toHaveLength(1)
  }
})

it('feeds an alternating four-ramp sequence with no intervening bank shots', () => {
  const { p, b, tick, events, until } = table(0)
  // Wait from each actual return switch. Nothing resets the ball in between.
  for (const [side, delay] of [
    [0, 369],
    [1, 384],
    [0, 376],
  ]) {
    until(() => events.includes('inlane' + side))
    expect(b.vy).toBeGreaterThan(625)
    expect(b.vy).toBeLessThan(760)
    events.length = 0
    tick(delay)
    tick(95, side === 0, side === 1)
    expect(events).toContain('bat' + side)
    until(() => events.includes('ramp' + (1 - side)))
    expect(events.some((e) => /^(bank|drop|sling|zinger|dispatch|core|orbit)/.test(e))).toBe(false)
  }
  expect(p.balls).toEqual([b])
})

it('accepts a range of right ramp shots from the left return or a right cradle', () => {
  // Begin with real inlane returns. The ball has to climb, cross the
  // summit switch and reach the selected exit without a target ricochet.
  for (const [side, early, late, step, duration] of [
    [0, 360, 376, 1, 78],
    [1, 582, 678, 6, 78],
    // Longer strokes also bring the upper flipper into the return path.
    [1, 636, 653, 1, 155],
  ]) {
    for (let delay = early; delay <= late; delay += step) {
      const { p, events, until, tick } = table(side)
      until(() => events.includes('inlane' + side))
      if (side) tick(3500, false, true)
      events.length = 0
      p.divertEast = !!side
      tick(delay)
      tick(duration, !side, !!side)
      until(() => events.includes(side ? 'divert1' : 'inlane1'))
      expect(events).toContain('bat' + side)
      expect(events.filter((e) => e.startsWith('ramp'))).toEqual(['ramp1'])
      expect(events.some((e) => /^(bank|sling|orbit|zinger|passage|core|dispatch)/.test(e))).toBe(false)
    }
  }
})

it('latches the selected fork through an occupied crossing and feeds the upper flipper', () => {
  const { p, b, tick, events, until } = table(1)
  p.divertEast = true
  until(() => events.includes('ramp1'))
  expect(p.upperRoute).toBe(true)
  p.divertEast = false
  until(() => events.includes('divert1'))
  expect(p.upperRoute).toBe(true)
  until(() => b.y >= 470)
  expect(p.upperRoute).toBe(false)
  expect(b.x).toBeGreaterThan(490)
  expect(b.x).toBeLessThan(500)
  tick(141)
  tick(100, false, true)
  until(() => events.includes('dispatch0'))
  expect(events.indexOf('bat2')).toBeGreaterThan(events.indexOf('divert1'))
  expect(events.filter((e) => e === 'gate1')).toHaveLength(2)
})

it('keeps a preselection through a rollback and locks it through the physical fork', () => {
  const events: string[] = []
  const g = new Game((name, _s, _pan, index) => events.push(name + index))
  const p = g.physics
  const b = p.balls[0]
  const until = (condition: () => boolean) => {
    for (let i = 0; i < 2000 && !condition(); i++) g.step(0.001)
    expect(condition()).toBe(true)
  }
  Object.assign(b, { waiting: false, x: 288, y: 650 })
  g.flip('left', true)
  g.flip('right', true)
  until(() => p.upperRoute)
  g.flip('left', false)
  g.flip('right', false)
  approach(b, 1, 850)
  until(() => b.y > 500)
  expect(events).not.toContain('ramp1')
  expect(p.upperRoute).toBe(true)
  Object.assign(b, { vz: 0, wx: 0, wy: 0, wz: 0 })
  approach(b, 1)
  until(() => events.includes('ramp1'))
  expect(g.canSelectRoute).toBe(false)
  expect(p.upperRoute).toBe(true)
  until(() => events.includes('divert1'))
  until(() => !p.upperRoute)
})

it('can throw the blade above ground-level traffic without touching it', () => {
  const p = new Physics(() => {})
  p.serve()
  const b = p.balls[0]
  Object.assign(b, { waiting: false, x: 525, y: 260, vy: -1200 })
  p.divertEast = true
  for (let i = 0; i < 12; i++) p.step(0.001, false, true)
  expect(p.upperRoute).toBe(true)
  expect(b.vx).toBe(0)
  expect(b.vy).toBeLessThan(-1100)
})

it('allows a live orbit beneath a held ball and a gravity restart without a second credit', () => {
  const { p, b, tick, events, until } = table(0)
  p.captureRamp = true
  until(() => p.holdSide === 0)
  tick(250)
  expect(Math.abs(b.vy)).toBeLessThan(5)
  p.serve()
  const under = p.balls[1]
  Object.assign(under, { waiting: false, x: 39, y: 300, vy: -1300 })
  until(() => under.y <= b.y)
  expect(Math.hypot(under.x - b.x, under.y - b.y)).toBeLessThan(R)
  expect(b.z - under.z).toBeGreaterThan(2 * R)
  expect(under.vy).toBeLessThan(-1100)
  const before = b.vy
  expect(Math.abs(before)).toBeLessThan(5)
  p.releaseHolds()
  expect(b.vy).toBe(before)
  tick(150)
  expect(b.vy).toBeGreaterThan(100)
  until(() => events.includes('inlane0'))
  expect(events.filter((e) => e === 'ramp0')).toHaveLength(1)
})

it('physically releases the first ball for an opposite pair or a same-side approach', () => {
  for (const side of [0, 1]) {
    const events: string[] = []
    const game = new Game((name) => events.push(name))
    const p = game.physics
    game.mode = 'phase'
    approach(p.balls[0], 0)
    p.serve()
    for (let t = 0; t < 800 && p.holdSide < 0; t++) game.step(0.001)
    expect(p.holdSide).toBe(0)
    approach(p.balls[1], side)
    for (let t = 0; t < 800 && p.holdSide >= 0; t++) game.step(0.001)
    expect(p.holdSide).toBe(-1)
    expect(game.pairs).toBe(side)
    expect(events.filter((e) => e === 'hold')).toHaveLength(1)
    expect(events.filter((e) => e === 'unhold')).toHaveLength(1)
    for (let t = 0; t < 1400; t++) game.step(0.001)
    expect(events.filter((e) => e === 'inlane')).toHaveLength(2)
  }
})

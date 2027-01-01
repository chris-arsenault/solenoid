import { expect, it } from 'vitest'
import { Game } from '../src/game'
import { Physics, type Ball } from '../src/physics'
import { ramps } from '../src/ramps'
import { R } from '../src/table'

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
    [0, 354],
    [1, 368],
    [0, 361],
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

it('routes the same right-ramp shot to either flipper with one gate press during the climb', () => {
  for (const upper of [false, true]) {
    const events: string[] = []
    const game = new Game((name, _s, _pan, index) => events.push(name + index))
    const p = game.physics
    let now = 0
    function until(ms: number) {
      while (now < ms) {
        game.step(0.001)
        now++
      }
    }
    function press(side: 'left' | 'right', start: number, end: number) {
      until(start)
      game.flip(side, true)
      until(end)
      game.flip(side, false)
    }

    expect(game.canSwitchRamp).toBe(false)
    game.launch(145 / 950)
    game.switchRamp()
    expect(p.divertEast).toBe(false)
    press('right', 2521, 6721) // Soft plunge, Dispatch and a right cradle.
    press('right', 7513, 7593) // Left ramp.
    press('left', 9334, 9414) // Transfer to right ramp.
    until(9594)
    expect(p.balls[0].lift).toBe(1)
    expect(game.canSwitchRamp).toBe(true)
    events.length = 0
    if (upper) game.switchRamp()
    until(9800)
    expect(events).toContain('ramp1')
    expect(game.canSwitchRamp).toBe(false)
    game.switchRamp() // The blade is occupied. This press must not queue.
    expect(p.divertEast).toBe(upper)
    expect(p.upperRoute).toBe(upper)
    press('right', 10330, 10430)
    until(10850)
    expect(events.includes('inlane1')).toBe(!upper)
    expect(events.includes('divert1')).toBe(upper)
    expect(events.includes('dispatch0')).toBe(upper)
    expect(game.seals[1]).toBe(upper)
    expect(p.upperRoute).toBe(false)
  }
})

it('can throw the blade above ground-level traffic without touching it', () => {
  const game = new Game(() => {})
  const p = game.physics
  const b = p.balls[0]
  Object.assign(b, { waiting: false, x: 525, y: 260, vy: -1200 })
  expect(game.canSwitchRamp).toBe(true)
  game.switchRamp()
  game.step(0.001)
  expect(p.upperRoute).toBe(true)
  expect(b.vx).toBe(0)
  expect(b.vy).toBeLessThan(-1190)
})

it('allows a live orbit beneath a held ball and a gravity restart without a second credit', () => {
  const { p, b, tick, events, until } = table(0)
  p.captureRamp = true
  until(() => p.holdSide === 0)
  expect(b.vy).toBe(0)
  p.serve()
  const under = p.balls[1]
  Object.assign(under, { waiting: false, x: 39, y: 300, vy: -1300 })
  until(() => under.y <= b.y)
  expect(Math.hypot(under.x - b.x, under.y - b.y)).toBeLessThan(R)
  expect(b.z - under.z).toBeGreaterThan(2 * R)
  expect(under.vy).toBeLessThan(-1100)
  expect(b.vy).toBe(0)
  p.releaseHolds()
  expect(b.vy).toBe(0)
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

import { expect, it } from 'vitest'
import { Physics } from '../src/physics'
import { R, core, inlanes, ramp } from '../src/table'

function machine() {
  const hits: string[] = []
  const p = new Physics((type, i) => hits.push(type + i))
  const add = (x: number, y: number, vx = 0, vy = 0, z = R) => {
    p.serve()
    const ball = p.balls.at(-1)!
    return Object.assign(ball, { x, y, z, vx, vy, waiting: false })
  }
  const tick = (ms: number, left = false, right = false) => {
    for (let i = 0; i < ms; i++) p.step(0.001, left, right)
  }
  return { p, hits, add, tick }
}

it('makes each skill lane attainable through the plunger', () => {
  for (const [power, lane] of [
    [0, 2],
    [0.45, 1],
    [1, 0],
  ]) {
    const { p, tick, hits } = machine()
    p.serve()
    expect(p.ready).toBe(true)
    p.plunge(power)
    tick(2600)
    expect(hits.find((h) => h.startsWith('lane'))).toBe('lane' + lane)
    expect(p.ready).toBe(false)
  }
})

it('rolls back a weak ramp shot but sends a strong one over the crest to the right inlane', () => {
  const start = ramp[0]
  const weak = machine()
  const b = weak.add(start.x, start.y, 133, -700)
  weak.tick(150)
  expect(b.z).toBeGreaterThan(R + 5)
  weak.tick(550)
  expect(b.vy).toBeGreaterThan(0)
  expect(b.y).toBeGreaterThan(start.y)
  expect(weak.hits).not.toContain('ramp0')
  const strong = machine()
  const a = strong.add(start.x, start.y, 456, -2400)
  strong.tick(270)
  expect(a.z).toBeGreaterThan(R + 65)
  expect(strong.hits).toContain('ramp0')
  strong.tick(800)
  expect(strong.hits).toContain('inlane1')
  expect(a.z).toBeLessThan(R + 4)
})

it('uses height for clearance and transfers impulse only on contact', () => {
  const { add, tick } = machine()
  const deck = add(463, 330)
  const above = add(463, 330, 0, 300, 79)
  tick(40)
  expect(deck.z).toBe(R)
  expect(above.z - deck.z).toBeGreaterThan(2 * R)
  expect(deck.vy).toBeLessThan(60)
  const moving = add(190, 660, 900)
  const resting = add(230, 660)
  tick(30)
  expect(resting.vx).toBeGreaterThan(750)
  expect(moving.vx).toBeLessThan(120)
})

// Identical inlane feeds with different button timings. No artificial switch
// events, aim adjustment or velocity changes once the ball starts moving.
it('offers direct, distinct flipper shots to the major mechanisms', () => {
  const feed = (side: number, ms: number) => {
    const { add, tick, hits } = machine()
    const lane = inlanes[side]
    add(lane.x, lane.y, 0, 575)
    tick(ms)
    tick(1550, side === 0, side === 1)
    return hits
  }
  expect(feed(0, 363)).toContain('core0')
  expect(feed(0, 498)).toEqual(expect.arrayContaining(['ramp0', 'inlane1']))
  expect(feed(1, 511)).toEqual(expect.arrayContaining(['spinner0', 'orbit0', 'lane2']))
  expect(feed(1, 440)).toEqual(expect.arrayContaining(['zinger0', 'fuse3']))
  expect(feed(1, 498)).toEqual(expect.arrayContaining(['fuse0', 'fuse1']))
  expect(feed(1, 489)).toContain('fuse2')
})

it('cradles a slow return until release', () => {
  const { p, add, tick } = machine()
  const b = add(78, 816, 0, 300)
  tick(5000, true)
  expect(Math.hypot(b.x - p.flippers[0].x, b.y - p.flippers[0].y)).toBeLessThan(32)
  tick(3800)
  expect(p.balls).toHaveLength(0)
})

it('holds one ball and lets the other balls pass a crowded magnet', () => {
  const { p, add, tick, hits } = machine()
  add(265, 401)
  add(267, 428)
  add(290, 413)
  tick(400)
  expect(p.magnet).toBe(true)
  expect(hits.filter((h) => h === 'core0')).toHaveLength(1)
  tick(1200)
  expect(p.magnet).toBe(false)
  for (const b of p.balls) expect(Math.hypot(b.x - core.x, b.y - core.y)).toBeGreaterThan(60)
})

it('drains staggered multiballs after tilt even with partially dropped fuses', () => {
  for (const power of [0.08, 0.3, 0.56, 0.7, 1]) {
    const { p, hits } = machine()
    p.serve()
    p.plunge(power)
    for (let t = 0; t < 35000 && p.balls.length; t++) {
      if (t === 1000 || t === 2500) p.serve(true)
      if (t === 12000) p.disabled = true
      p.step(0.001, t % 350 < 90, t % 350 < 90)
      for (const b of p.balls)
        if (b.x < 0 || b.x > 560 || b.y < 0 || b.z < 0) throw Error('Ball escaped')
    }
    expect(hits.filter((h) => h === 'drain0')).toHaveLength(3)
    expect(p.balls).toHaveLength(0)
  }
})

it('offers a playable first return after a full plunge', () => {
  for (const [time, shot] of [
    [3880, 'ramp0'],
    [3900, 'core0'],
    [3980, 'fuse3'],
  ] as const) {
    const { p, tick, hits } = machine()
    p.serve()
    p.plunge(1)
    tick(time)
    expect(hits).not.toContain(shot)
    tick(550, false, true)
    expect(hits).toContain(shot)
  }
})

it('waits for a returning shooter ball to clear the lane before auto-serving', () => {
  const { p, add, tick, hits } = machine()
  add(525, 411, 0, 500)
  p.serve(true)
  tick(400)
  expect(hits).not.toContain('launch0')
  tick(3100)
  expect(hits.filter((h) => h === 'launch0')).toHaveLength(2)
})

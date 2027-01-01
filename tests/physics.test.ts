import { expect, it } from 'vitest'
import { Physics } from '../src/tables/solenoid/physics'
import { R } from '../src/engine/contact'
import { core, inlanes, inserts, pops, shooter, width } from '../src/tables/solenoid/table'

function machine() {
  const hits: string[] = []
  const p = new Physics((type, i) => hits.push(type + i))
  const add = (x: number, y: number, vx = 0, vy = 0, z = R) => {
    expect(p.serve()).toBe(true)
    return Object.assign(p.balls.at(-1)!, { x, y, z, vx, vy, waiting: false })
  }
  const tick = (ms: number, left = false, right = false) => {
    for (let i = 0; i < ms; i++) p.step(0.001, left, right)
  }
  const until = (condition: () => boolean) => {
    for (let i = 0; i < 5000 && !condition(); i++) tick(1)
    expect(condition()).toBe(true)
  }
  const feed = (side: number, ms: number) => {
    const lane = inlanes[side]
    const b = add(lane.x, lane.y, 0, 575)
    tick(ms)
    tick(78, side === 0, side === 1)
    return b
  }
  return { p, hits, add, tick, until, feed }
}

it('rolls a weak plunge back and offers three distinct skill lanes', () => {
  for (const [power, lane] of [
    [0.78, 2],
    [0.88, 1],
    [1, 0],
  ]) {
    const { p, hits, tick } = machine()
    p.serve()
    p.plunge(0.02)
    tick(3200)
    expect(p.ready).toBe(true)
    expect(hits).not.toContain('entry0')
    p.plunge(power)
    tick(3500)
    expect(hits.filter((h) => h === 'entry0')).toHaveLength(1)
    expect(hits.find((h) => h.startsWith('lane'))).toBe('lane' + lane)
    expect(hits.some((h) => h.startsWith('orbit') || h === 'upper0')).toBe(false)
  }
})

it('offers seven distinct physical choices from lower flipper feeds', () => {
  for (const [side, delay, target] of [
    [1, 516, 'orbit0'],
    [1, 500, 'ramp0'],
    [1, 480, 'drop1'],
    [0, 450, 'core0'],
    [0, 481, 'passage0'],
    [0, 500, 'ramp1'],
    [0, 516, 'orbit1'],
  ] as const) {
    const { feed, tick, hits } = machine()
    feed(side, delay)
    tick(1200)
    expect(hits).toContain(target)
    if (target === 'orbit0') expect(hits.filter((h) => h === 'spinner0').length).toBeGreaterThan(1)
  }
})

it('credits the route actually taken by an east shot and rejects an entrance rollback', () => {
  const spill = machine()
  spill.p.spillEast = true
  spill.feed(0, 516)
  spill.until(() => spill.hits.includes('spill1'))
  expect(spill.hits).not.toContain('orbit1')
  expect(spill.hits.some((h) => h.startsWith('lane'))).toBe(true)

  const weak = machine()
  weak.add(66, 430, -80, -450)
  weak.tick(1800)
  expect(weak.hits.some((h) => h.startsWith('orbit'))).toBe(false)
})

// Time from the real return, including releasing and re-pressing the right
// button after the west orbit. Verify a window, not just a lucky 1 ms hit.
it('feeds Dispatch from a soft plunge, west loop and east diverter, then cradles the eject', () => {
  for (const [route, early, late] of [
    ['upper0', 191, 199],
    ['orbit0', 90, 97],
    ['divert1', 140, 146],
  ] as const) {
    for (let delay = early; delay <= late; delay++) {
      const { p, feed, hits, tick, until } = machine()
      if (route === 'upper0') {
        p.serve()
        p.plunge(0.65)
      } else {
        p.divertEast = route === 'divert1'
        if (p.divertEast) feed(0, 500)
        else feed(1, 517)
      }
      const b = p.balls[0]
      until(() => hits.includes(route) && b.y >= 470)
      tick(delay)
      tick(4200, false, true)
      expect(hits.indexOf('bat2')).toBeGreaterThan(hits.indexOf(route))
      expect(hits.indexOf('dispatch0')).toBeGreaterThan(hits.indexOf('bat2'))
      expect(Math.hypot(b.x - 389, b.y - 1002)).toBeLessThan(33)
      if (route === 'upper0') expect(hits.some((h) => h.startsWith('orbit'))).toBe(false)
    }
  }
})

it('bends a skim along the Dispatch lip without pulling it out of the left lane', () => {
  const { add, tick, hits } = machine()
  const b = add(70, 535, 0, 1200)
  tick(48)
  expect(b.vx).toBeLessThan(0)
  expect(b.vy).toBeGreaterThan(1000)
  tick(120)
  expect(b.y).toBeGreaterThan(640)
  expect(hits).not.toContain('dispatch0')
})

it('waits for airborne steel to settle into the Core before closing the switch', () => {
  const { add, tick, hits } = machine()
  const b = add(core.x, core.y, 0, 0, R + 10)
  tick(25)
  expect(b.z).toBeGreaterThan(R + 5)
  expect(b.vz).toBeLessThan(0)
  expect(hits).not.toContain('core0')
  tick(120)
  expect(hits).toContain('core0')
})

it('deflects a shot off either Core shoulder without closing the socket', () => {
  for (const side of [-1, 1]) {
    const { add, tick, hits } = machine()
    const b = add(core.x + side * 35, 526, 0, -2000)
    tick(120)
    expect(hits).toContain('wall0')
    expect(hits).not.toContain('core0')
    expect(b.vy).toBeGreaterThan(500)
  }
})

it('leaves room for a cross-table pass above either raised bat while the sling face stays live', () => {
  for (const side of [0, 1]) {
    const sign = side ? -1 : 1
    const pass = machine()
    const b = pass.add(288 - sign * 8, 930, -sign * 1400)
    pass.tick(140, !side, !!side)
    expect(sign * (288 - b.x)).toBeGreaterThan(145)
    expect(pass.hits).not.toContain('sling' + side)
    expect(pass.hits).not.toContain('bat' + side)

    const face = machine()
    const c = face.add(288 - sign * 8, 853, -sign * 1400)
    face.tick(140)
    expect(face.hits).toContain('sling' + side)
    expect(c.vx * sign).toBeGreaterThan(1400)
    expect(c.vy).toBeLessThan(-700)
  }
})

it('aims a captured ball at all eight standups and automatically fires toward a bank', () => {
  const times = [25, 100, 200, 275, 1480, 1420, 1360, 1320]
  for (const [i, ms] of times.entries()) {
    const { p, add, tick, hits } = machine()
    add(core.x, core.y)
    tick(ms)
    expect(p.magnet).toBe(true)
    p.fire()
    tick(250)
    expect(hits).toContain('fire1')
    expect(hits.find((h) => h.startsWith('bank'))).toBe('bank' + i)
  }
  const auto = machine()
  auto.add(core.x, core.y)
  auto.tick(4800)
  expect(auto.hits).toContain('fire0')
  expect(auto.hits).toContain('bank4')
})

it('parks the Core at release and reverses at the limit switch on successive timeouts', () => {
  const { p, tick, hits, add } = machine()
  for (const side of [1, 0, 1]) {
    const b = add(core.x, core.y)
    tick(1)
    expect(p.coreTime).toBeCloseTo(4.5)
    tick(4499)
    expect(p.magnet).toBe(true)
    tick(1)
    expect(p.magnet).toBe(false)
    expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(p.coreAngle)
    expect(Math.sign(b.vx)).toBe(side ? 1 : -1)
    tick(400)
    const bank = hits.find((h) => h.startsWith('bank'))
    expect(bank).toBe(side ? 'bank4' : 'bank0')
    hits.length = 0
    p.balls.length = 0
  }
})

it('resumes a manual mid-sweep release with the same heading and time for both banks', () => {
  const { p, tick, add } = machine()
  const b = add(core.x, core.y)
  tick(2001)
  const aim = p.coreAngle
  p.fire()
  expect(Math.atan2(b.vx, b.vy)).toBeCloseTo(aim)
  tick(401)
  p.balls.length = 0
  add(core.x, core.y)
  tick(1)
  expect(p.coreAngle).toBe(aim)
  expect(p.coreTime).toBeCloseTo(4)
  tick(100)
  expect(p.coreAngle).toBeLessThan(aim)
  tick(3900)
  expect(p.magnet).toBe(false)
  expect(p.coreTime).toBe(0)
})

it('keeps an unqualified lock closed even through a gap in the drops', () => {
  const { p, add, hits, tick } = machine()
  p.drops = [true, true, false]
  const b = add(207, 512, 0, -2200)
  tick(80)
  expect(b.y).toBeGreaterThan(455)
  expect(p.locked).toBe(0)
  expect(hits).not.toContain('rack0')
})

it('stages two locks, retries a manual serve, and clears both balls before raising the drops', () => {
  const { p, tick, hits, feed } = machine()
  p.drops.fill(true)
  p.rackOpen = true
  const rear = feed(1, 480)
  tick(700)
  const front = feed(1, 481)
  tick(700)
  expect([rear.held, rear.slot, front.held, front.slot]).toEqual(['rack', 0, 'rack', 1])
  expect(p.live).toBe(0)
  p.rackOpen = false
  p.serve()
  expect(p.serve(true)).toBe(false)
  p.plunge(0.02)
  tick(3300)
  expect(p.ready).toBe(true)
  expect(p.live).toBe(1)
  p.releaseRack()
  p.resetDrops()
  tick(350)
  expect(front.y).toBeGreaterThan(500)
  expect(p.locked).toBe(1)
  expect(p.drops.every(Boolean)).toBe(true)
  tick(360)
  expect(hits.filter((h) => h.startsWith('release'))).toEqual(['release1', 'release0'])
  expect(rear.y).toBeGreaterThan(500)
  expect(p.locked).toBe(0)
  expect(p.live).toBe(3)
  expect(p.shutterOpen).toBe(false)
  expect(p.drops.some(Boolean)).toBe(false)
  expect(hits.some((h) => h.startsWith('drop'))).toBe(false)
})

it('prevents simultaneous arrivals from fighting over one capture socket', () => {
  const corePair = machine()
  corePair.add(288, 460)
  corePair.add(288, 488)
  corePair.tick(350)
  expect(corePair.hits.filter((h) => h === 'core0')).toHaveLength(1)

  const scoop = machine()
  scoop.add(53, 556, 10, -111)
  scoop.add(50, 583, -10, 111)
  scoop.until(() => scoop.p.balls.every((b) => b.x > 80))
  expect(scoop.hits.filter((h) => h === 'dispatch0')).toHaveLength(1)
  expect(scoop.p.balls).toHaveLength(2)

  const lock = machine()
  lock.p.drops.fill(true)
  lock.p.rackOpen = true
  lock.add(216, 405, 0, -2000)
  lock.add(216, 433, 0, -1800)
  lock.tick(350)
  expect(lock.p.locked).toBe(2)
})

it('seats one of two crossing Core shots and leaves a loaded socket clear of traffic', () => {
  // Recorded 17 ms before impact, plus its mirror. These two shots used
  // to pin the nearer ball 4 mm off the seat against the rear bumper.
  for (const side of [-1, 1]) {
    const { add, tick, hits, p } = machine()
    const first = add(core.x - side * 17.64, 565.67, side * 124, -4764)
    const second = add(core.x + side * 69.59, 518.18, -side * 3671, -3302, 15.35)
    Object.assign(first, { wx: 156, wy: side * 34, wz: side * 1995 })
    Object.assign(second, { wx: -490, wy: -side * 385, wz: -side * 1615 })
    tick(120)
    expect(p.magnet).toBe(true)
    expect(first.y).toBeGreaterThan(600)
    expect(second.held).toBe('core')

    const third = add(core.x + side * 11, 614, 0, -1580)
    tick(300)
    expect(third.y).toBeGreaterThan(600)
    expect([second.x, second.y, second.held]).toEqual([core.x, core.y, 'core'])
    expect(hits.filter((h) => h === 'core0')).toHaveLength(1)
  }
})

it('withdraws the bridge when multiball traffic loses its momentum', () => {
  const { p, add, hits, tick } = machine()
  add(219, 54, -4)
  add(294, 54, -3)
  tick(80)
  expect(p.topSpill).toBe(true)
  expect(p.topStop).toBe(false)
  tick(370)
  expect(hits.filter((h) => h.startsWith('lane'))).toHaveLength(2)
  expect(hits).not.toContain('spill1')
})

it('rolls off the fixed left approach even when a weak orbit stops short of the bridge', () => {
  const { add, tick, hits } = machine()
  add(195, 53)
  tick(1200)
  expect(hits).toContain('lane0')
})

it('lets the Core coil reset after firing into two approaching balls', () => {
  const { p, add, tick, hits } = machine()
  const a = (-46 * Math.PI) / 180,
    dx = Math.sin(a),
    dy = Math.cos(a)
  for (const distance of [90, 122.1, 154.2])
    add(core.x + dx * distance, core.y + dy * distance, -dx * 1945, -dy * 1945)
  tick(100)
  p.fire()
  tick(300)
  expect(hits).toContain('fire1')
  expect(p.balls.every((b) => Math.hypot(b.x - core.x, b.y - core.y) > core.r)).toBe(true)
})

it('clears glancing multiball launches around the slings, high turns, banks and risers', () => {
  for (const [speed, side, degrees, y] of [
    [2200, -1, 48, 700],
    [2200, 1, 48, 700],
    [2600, -1, -42, 550],
    [3000, 1, -21, 760],
    [3000, 1, -24, 790],
    [3400, -1, -45, 760],
    [3400, -1, -30, 790],
    [3400, -1, -18, 550],
  ]) {
    const { p, add, tick } = machine()
    const a = (degrees * Math.PI) / 180,
      dx = side * Math.cos(a),
      dy = Math.sin(a)
    add(288, y, speed * dx, speed * dy)
    const flying = add(288 + dx * 33, y + dy * 33, 0, 0, R + 8)
    tick(45)
    expect(flying.z).toBeGreaterThan(32)
    tick(1256)
    p.disabled = true
    tick(11000)
    expect(p.live).toBe(0)
  }
})

it('keeps a high ball inside the cabinet and out of the central housing', () => {
  const { add, tick } = machine()
  const b = add(390, 620, 2444, 0, 76)
  tick(130)
  expect(b.x).toBeLessThan(width - R)
  expect(b.vx).toBeLessThan(0)
  const c = add(285, 520, 0, -2000, 75)
  tick(75)
  expect(c.vy).toBeGreaterThan(0)
})

it('deflects a high launch into the west climb without passing under the riser', () => {
  const { add, p, tick } = machine()
  add(212.5, 683.8, -1166, -3324.6)
  const b = add(202.6, 655.5, 132.4, 377.5, 23.3)
  b.vz = 100
  let peak = 0,
    longest = 0
  for (let i = 0; i < 1200; i++) {
    const { x, y, z } = b
    tick(1)
    peak = Math.max(peak, b.z)
    longest = Math.max(longest, Math.hypot(x - b.x, y - b.y, z - b.z))
  }
  expect(peak).toBeGreaterThan(100)
  expect(longest).toBeLessThan(5)
  expect(b.y).toBeGreaterThan(500)
  p.disabled = true
  tick(12000)
  expect(p.live).toBe(0)
})

it('transfers momentum only between touching spheres', () => {
  const { add, tick } = machine()
  const moving = add(190, 660, 900)
  const resting = add(230, 660)
  const above = add(230, 660, 0, 0, 79)
  tick(30)
  expect(resting.vx).toBeGreaterThan(750)
  expect(moving.vx).toBeLessThan(120)
  expect(above.vx).toBe(0)
})

it('queues only the available stock and cancels pending launches on tilt', () => {
  const { p, hits, add, tick } = machine()
  add(shooter.x, 411, 0, 500)
  p.serve(true)
  p.serve(true)
  expect(p.pending).toBe(2)
  expect(p.serve()).toBe(false)
  tick(350)
  expect(hits).not.toContain('launch0')
  p.disabled = true
  expect(p.pending).toBe(0)
  tick(14000)
  expect(hits.filter((h) => h === 'launch0')).toHaveLength(1)
  expect(p.live).toBe(0)
})

it('passively clears the jet nest, partial drops and staggered multiballs on tilt', () => {
  for (let i = 0; i < 16; i++) {
    const { p, tick, hits } = machine()
    p.drops[i % 3] = true
    p.serve()
    p.plunge(0.3 + (0.7 * i) / 15)
    tick(1450 + i * 80)
    if (i % 4 === 0) {
      p.serve(true)
      tick(1000)
      p.serve(true)
      tick(1000)
    }
    const active = p.balls.length
    hits.length = 0
    p.disabled = true
    tick(20000)
    expect(p.live).toBe(0)
    expect(hits.filter((h) => h === 'drain0')).toHaveLength(active)
  }
})

it('expends the kickback once on an actual outlane descent', () => {
  const { add, p, tick, hits } = machine()
  p.kickback = true
  const b = add(66, 850, 0, 500)
  tick(150)
  expect(b.vy).toBeLessThan(0)
  expect(p.kickback).toBe(false)
  expect(hits).toContain('kickback0')
})

it('rolls over the local contour of the lamp inserts without random kicks', () => {
  function drop(x: number) {
    const { add, tick } = machine()
    const b = add(x, 842, 0, 0, R + 1)
    tick(95)
    return [b.z, b.vx, b.vy]
  }
  // Relay sits just below the wood, Grid slightly above it. Two balls
  // on their left edges see different transverse slopes under gravity.
  const relay = drop(inserts[1].x - 14)
  const grid = drop(inserts[2].x - 14)
  expect(relay[0]).toBeLessThan(grid[0])
  expect(relay[1]).toBeGreaterThan(0)
  expect(grid[1]).toBeLessThan(0)
  expect(drop(inserts[1].x - 14)).toEqual(relay)
})

it('reports a full pop cue even when the ball is already rebounding at speed', () => {
  const cues: number[] = []
  const p = new Physics((type, index, strength) => {
    if (type === 'pop' && index === 0) cues.push(strength)
  })
  p.serve()
  const ring = pops[0]
  Object.assign(p.balls[0], {
    waiting: false,
    x: ring.x + ring.r + R - 2,
    y: ring.y,
    vx: 1400,
  })
  p.step(0.001, false, false)
  expect(cues).toEqual([1])
})

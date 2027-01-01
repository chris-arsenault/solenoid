import { beforeEach, expect, it, vi } from 'vitest'
import type { Hit, Switch } from '../src/tables/solenoid/events'
import { Game } from '../src/tables/solenoid/game'

// The fixture owns the inventory. Tests can delay any feed or rack release,
// emit simultaneous contacts, and inspect what the rules ask the coils to do.
class Table {
  balls: number[] = []
  rack = new Set<number>()
  pending = 0
  ready = false
  disabled = false
  drops = [false, false, false]
  rackOpen = false
  captureRamp = false
  spillEast = false
  divertEast = false
  kickback = false
  holdSide = -1
  cup = -1
  held = -1
  releaseRack = vi.fn()
  nudge() {}
  step() {}
  constructor(private hit: Hit) {}
  get locked() {
    return this.rack.size
  }
  get live() {
    return this.balls.length - this.locked + this.pending
  }
  get magnet() {
    return this.cup >= 0
  }
  gateBusy = false
  get free() {
    return this.balls.filter((id) => !this.rack.has(id))
  }
  serve(auto = false) {
    if (this.balls.length + this.pending >= 3) throw Error('Fourth ball')
    if (auto) this.pending++
    else {
      this.ready = true
      this.balls.push(this.next())
    }
    return true
  }
  private next() {
    return [1, 2, 3].find((id) => !this.balls.includes(id))!
  }
  plunge(power: number) {
    if (power < 0.1) return
    this.ready = false
    this.send('entry')
  }
  feed() {
    if (!this.pending) throw Error('Unscheduled serve')
    this.pending--
    const id = this.next()
    this.balls.push(id)
    this.send('entry', 0, id)
  }
  fire() {
    this.send('fire', 1, this.cup)
  }
  resetDrops() {
    this.drops.fill(false)
  }
  releaseHolds() {
    if (this.holdSide >= 0) this.send('unhold', this.holdSide, this.held)
  }
  send(type: Switch, index = 0, id = this.free[0]) {
    if (!this.balls.includes(id)) throw Error('Missing ball for ' + type)
    switch (type) {
      case 'rack':
        if (!this.rackOpen) throw Error('Unlit lock')
        this.rack.add(id)
        break
      case 'release':
        if (!this.rack.delete(id)) throw Error('Empty pocket')
        break
      case 'core':
        this.cup = id
        break
      case 'fire':
        this.cup = -1
        break
      case 'drop':
        this.drops[index] = true
        break
      case 'drain':
        this.balls.splice(this.balls.indexOf(id), 1)
        break
      case 'hold':
        this.holdSide = index
        this.held = id
        break
      case 'unhold':
        this.holdSide = this.held = -1
        break
    }
    this.hit(type, index, 0.5, 0, id)
    if (type === 'ramp' && this.captureRamp && this.holdSide < 0) this.send('hold', index, id)
  }
}
vi.mock('../src/tables/solenoid/physics', () => ({
  get Physics() {
    return Table
  },
}))
let g: Game, p: Table
const play = vi.fn()
beforeEach(() => {
  play.mockClear()
  g = new Game(play)
  p = g.physics as unknown as Table
})
function tick(seconds = 0.001) {
  g.step(seconds)
}
function plunge() {
  g.launch(0.9)
}
function drain(...ids: number[]) {
  for (const id of ids.length ? ids : p.free) p.send('drain', 0, id)
  tick()
}
function fire() {
  g.flip('left', true)
  g.flip('right', true)
  g.flip('left', false)
  g.flip('right', false)
}
function grid(i: number, id = p.free[0]) {
  p.send('core', 0, id)
  fire()
  p.send('bank', i, id)
}
function cross(index = -1, id = p.free[0]) {
  p.send('orbit', 0, id)
  p.send('bat', 2, id)
  p.send(index < 0 ? 'dispatch' : 'bank', Math.max(index, 0), id)
}
function repair() {
  for (const i of [0, 1, 0, 1]) p.send('ramp', i)
  cross()
  cross()
  grid(0)
  grid(4)
}
function charge() {
  for (let i = 0; i < 8; i++) p.send('pop')
}
function startPhase() {
  charge()
  p.send('spill', 1)
  p.send('dispatch')
  tick()
  p.feed()
  expect(g.mode).toBe('phase')
}
function drops() {
  for (let i = 0; i < 3; i++) p.send('drop', i)
}
function lock() {
  p.send('rack', p.locked)
  tick()
  p.feed()
}
function release() {
  for (const id of [...p.rack].reverse()) p.send('release', p.locked - 1, id)
}
function surge() {
  drops()
  lock()
  lock()
  p.send('core')
  fire()
  release()
  expect(g.mode).toBe('surge')
}

it('rotates a separate plunge star, keeps it on a weak pull and pays only one lane setup', () => {
  g.flip('right', true)
  g.flip('right', true)
  expect(g.skill).toBe(1)
  expect(g.lanes).toEqual([false, false, false])
  g.launch(0.05)
  expect(g.save).toBe(0)
  expect(p.ready).toBe(true)
  plunge()
  expect(g.save).toBe(10)
  p.send('wall')
  p.send('lane', 1)
  expect(g.score).toBe(80000)
  expect(p.kickback).toBe(true)
  p.send('kickback')
  g.flip('right', false)
  g.flip('right', true)
  expect(g.lanes).toEqual([false, false, true])
  p.send('lane', 0)
  p.send('lane', 1)
  expect(g.charge).toBe(0)
  expect(p.kickback).toBe(false)
  expect(g.bonusX).toBe(2)
  tick(11)
  drain()
  expect(g.score).toBe(93000)
  expect(g.bonusX).toBe(1)
  expect(g.ball).toBe(2)
})

it('sets up jets and the upper feed by plunge strength and never renews skill on a save', () => {
  plunge()
  p.send('lane', 0)
  expect(g.charge).toBe(4)
  drain()
  expect(g.save).toBe(0)
  p.feed()
  p.send('lane', 2)
  expect(p.divertEast).toBe(false)
  drain()
  plunge()
  p.send('lane', 2)
  expect(p.divertEast).toBe(true)
  p.send('ramp', 1)
  expect(g.hydroNext).toBe(0)
  p.send('divert', 1)
  expect(p.divertEast).toBe(false)
  p.send('bat', 2)
  p.send('dispatch')
  expect(g.relay).toBe(2)
})

it('stores a route before the shot, once per sustained chord, through misses and awards', () => {
  g.flip('left', true)
  g.flip('right', true)
  plunge()
  tick(1)
  expect(p.divertEast).toBe(false)
  g.flip('right', false)
  g.flip('right', true)
  tick(0.45)
  expect(p.divertEast).toBe(false)
  tick(0.05 + 0.001)
  tick(2)
  expect(p.divertEast).toBe(true)
  g.flip('left', false)
  g.flip('right', false)
  fire()
  p.send('ramp', 0)
  tick(6)
  expect(p.divertEast).toBe(true)
  g.flip('right', true)
  g.flip('left', true)
  tick(0.51)
  p.send('orbit', 1)
  expect(p.divertEast).toBe(false)
  p.send('ramp', 1)
  expect(p.divertEast).toBe(true)
  p.send('divert', 1)
  expect(p.divertEast).toBe(false)
})

it('fires only on a fresh chord and never reuses the fire buttons for the gate', () => {
  plunge()
  g.flip('left', true)
  g.flip('right', true)
  tick(0.25)
  p.send('core')
  g.flip('right', true)
  tick(0.26)
  expect(p.magnet).toBe(true)
  g.flip('right', false)
  g.flip('right', true)
  expect(p.magnet).toBe(false)
  tick(1)
  expect(p.divertEast).toBe(false)
})

it('retains Hydro through timeouts and drains, extends Peak Load, pays once on a real spill', () => {
  plunge()
  p.send('ramp')
  p.send('ramp')
  expect(g.hydro).toBe(1)
  tick(11)
  drain()
  plunge()
  for (const i of [1, 0, 1]) p.send('ramp', i)
  expect(g.seals).toEqual([true, false, false, false])
  expect(g.peakValue).toBe(400000)
  tick(5)
  p.send('ramp')
  expect(g.peakValue).toBe(400000)
  expect(g.peakTime).toBe(13)
  charge()
  expect(p.spillEast).toBe(true)
  const score = g.score
  p.send('spill', 1)
  expect(g.score - score).toBe(425000)
  expect(g.peakTime).toBe(0)
  expect(g.phaseReady).toBe(true)
  expect(p.spillEast).toBe(false)
  for (const i of [1, 0, 1, 0]) p.send('ramp', i)
  expect(g.peakTime).toBe(15)
  tick(16)
  expect(g.peakValue).toBe(0)
})

it('sets up Relay on a soft plunge, trading away the top lane award', () => {
  g.launch(0.2)
  p.send('upper')
  expect(g.skill).toBe(-1)
  expect(g.score).toBe(0)
  expect(g.goal).toContain('DISPATCH')
  p.send('bat', 2)
  p.send('dispatch')
  expect(g.relay).toBe(2)
  expect(g.score).toBe(140000)
})

it('only credits upper crosses after a feed and actual strike, tolerating a west bank near miss', () => {
  plunge()
  p.send('orbit')
  p.send('dispatch')
  p.send('orbit')
  tick(4.1)
  p.send('bat', 2)
  p.send('dispatch')
  p.send('orbit')
  p.send('bat', 2)
  p.send('bat', 0)
  p.send('dispatch')
  expect(g.relay).toBe(0)
  cross(1)
  p.send('bank', 2)
  expect(g.relay).toBe(1)
  expect(g.targets.slice(0, 4)).toEqual([false, true, true, false])
  cross(0)
  cross()
  expect(g.seals[1]).toBe(true)
  cross()
  cross()
  expect(p.kickback).toBe(true)
})

it('cycles each Grid bank on fresh presses and lets a repeat hit fill a vacant letter', () => {
  plunge()
  for (const i of [0, 1, 2, 5, 7]) p.send('bank', i)
  const score = g.score
  const lit = () => g.targets.flatMap((on, i) => (on ? [i] : []))
  g.flip('right', true)
  g.flip('right', true)
  g.flip('right', false)
  expect(lit()).toEqual([1, 2, 3, 4, 6])
  g.flip('left', true)
  g.flip('left', false)
  expect(lit()).toEqual([0, 1, 2, 5, 7])
  g.flip('left', true)
  expect(lit()).toEqual([0, 1, 3, 4, 6])
  expect(g.score).toBe(score)
  expect(g.transformers).toEqual([false, false])
  p.send('bank', 2)
  expect(g.transformers).toEqual([true, false])
  expect(lit()).toEqual([4, 6])
  expect(g.seals[2]).toBe(false)
})

it('keeps Grid progress fixed during Core fire, tilt, plunge and Black Start', () => {
  plunge()
  p.send('bank', 1)
  const lights = [...g.targets]
  function tap() {
    g.flip('left', true)
    g.flip('left', false)
    expect(g.targets).toEqual(lights)
  }
  p.send('core')
  tap()
  fire()
  expect(p.magnet).toBe(false)
  expect(g.targets).toEqual(lights)
  for (let i = 0; i < 3; i++) g.nudge(-1)
  expect(g.tilted).toBe(true)
  tap()
  drain()
  expect(p.ready).toBe(true)
  tap()
  plunge()
  g.seals.fill(true)
  p.send('core')
  fire()
  tick()
  expect(g.mode).toBe('black')
  tap()
})

it('credits Grid on distinct contacts or a real fired hit, rejecting timeout, incidental and auto shots', () => {
  plunge()
  p.send('core')
  p.send('fire', 0)
  p.send('bank', 0)
  p.send('core')
  fire()
  tick(1.1)
  p.send('bank', 0)
  p.send('core')
  fire()
  p.send('bat', 0)
  p.send('bank', 0)
  expect(g.transformers).toEqual([false, false])
  for (const i of [1, 2, 3]) p.send('bank', i)
  expect(p.kickback).toBe(true)
  grid(2)
  expect(g.charge).toBe(2)
  grid(5)
  expect(p.divertEast).toBe(true)
  expect(g.charge).toBe(4)
  expect(g.seals[2]).toBe(true)
})

it('keeps one parked ball during In Phase and counts only a different ball at the other crest', () => {
  plunge()
  drops()
  lock()
  p.send('orbit', 1)
  startPhase()
  expect(p.locked).toBe(1)
  g.flip('right', true)
  expect(g.canSelectRoute).toBe(false)
  expect(p.rackOpen || p.divertEast).toBe(false)
  p.send('ramp', 0, 2)
  expect(g.pairTime).toBe(6)
  expect(g.goal).toContain('RIGHT RAMP')
  p.send('ramp', 1, 2)
  expect(g.pairs).toBe(0)
  p.send('ramp', 0, 3)
  expect(p.holdSide).toBe(-1)
  expect(g.pairs).toBe(0)
  tick(0.4)
  p.send('ramp', 0, 2)
  p.send('ramp', 1, 3)
  expect(g.pairs).toBe(1)
  expect(p.holdSide).toBe(-1)
  tick(0.4)
  p.send('ramp', 1, 3)
  p.send('ramp', 0, 2)
  expect(g.extra).toBe(true)
  tick(7)
  drain(2)
  expect(g.mode).toBe('single')
  expect(p.rackOpen && p.divertEast).toBe(true)
  drain()
  expect(g.ball).toBe(1)
  expect(g.extra).toBe(false)
  expect(p.locked).toBe(1)
  plunge()
  startPhase()
  for (let n = 0; n < 2; n++) {
    p.send('ramp', 0, 2)
    p.send('ramp', 1, 3)
    tick(0.4)
  }
  expect(g.extra).toBe(false)
})

it('releases an unmatched magnet on timeout or drain and waits for each spare to actually enter', () => {
  plunge()
  charge()
  p.send('spill', 1)
  p.send('dispatch')
  tick(8)
  expect(g.save).toBe(6)
  expect(p.captureRamp).toBe(false)
  p.feed()
  p.send('ramp', 1, 2)
  drain(1)
  expect(g.mode).toBe('phase')
  expect(g.pairTime).toBe(0)
  expect(p.holdSide).toBe(-1)
  tick(0.5)
  expect(p.captureRamp).toBe(false)
  p.feed()
  expect(p.captureRamp).toBe(true)
  p.send('ramp', 0, 2)
  tick(6.1)
  expect(g.pairs).toBe(0)
  expect(p.holdSide).toBe(-1)
  tick(0.4)
  p.send('ramp', 0, 1)
  drain(2)
  expect(g.mode).toBe('single')
  expect(p.holdSide).toBe(-1)
  expect(p.live).toBe(1)
})

it('preserves two physical locks through a turn change, covers staggered releases and simultaneous saves', () => {
  plunge()
  drops()
  lock()
  lock()
  charge()
  expect(p.spillEast || p.rackOpen).toBe(false)
  tick(12)
  drain()
  expect(g.ball).toBe(2)
  expect(p.locked).toBe(2)
  plunge()
  p.send('core')
  tick(3)
  expect(g.save).toBe(8)
  expect(g.goal).toBe('BOTH FLIPS TO FIRE')
  fire()
  expect(p.releaseRack).toHaveBeenCalledOnce()
  p.send('release', 1, 2)
  drain(3, 2)
  tick(2)
  expect(g.save).toBe(8)
  expect(p.pending).toBe(2)
  p.send('release', 0, 1)
  tick(1)
  expect(g.save).toBe(7)
  p.feed()
  p.feed()
  drain(1, 2, 3)
  expect(g.mode).toBe('surge')
  expect(p.pending).toBe(3)
  expect(g.ball).toBe(2)
  p.feed()
  p.feed()
  p.feed()
  tick(8)
  drain()
  expect(g.ball).toBe(3)
  expect(p.live).toBe(1)
  expect(p.locked).toBe(0)
})

it('upgrades jackpots during Surge, allows one Dispatch wildcard per pair, requires aimed Super', () => {
  plunge()
  grid(0)
  surge()
  p.send('bank', 4, 1)
  expect(g.pot).toBe(300000)
  p.send('bank', 5, 3)
  expect(g.pot).toBe(450000)
  expect(g.jackpotLit('dispatch')).toBe(true)
  p.send('dispatch')
  expect(g.jackpots).toEqual([true, false])
  expect(g.jackpotLit('dispatch')).toBe(false)
  p.send('dispatch')
  expect(g.superSide).toBe(-1)
  p.send('orbit', 1)
  expect(g.superSide).toBe(1)
  expect(g.seals[3]).toBe(true)
  grid(0)
  expect(g.superSide).toBe(1)
  p.send('core', 0, 1)
  expect(g.goal).toBe('FIRE AT RIGHT GRID')
  fire()
  p.send('bank', 5, 2)
  expect(g.superSide).toBe(1)
  const score = g.score
  p.send('bank', 7, 1)
  expect(g.score - score).toBe(110000 + 3 * g.pot)
  expect(g.superSide).toBe(-1)
  expect(g.jackpotLit('dispatch')).toBe(true)
  expect(g.jackpots).toEqual([false, false])
})

it('awards a stacked Peak and jackpot, upgrades a route on the shot that earns a repair', () => {
  plunge()
  cross()
  p.send('ramp', 0)
  p.send('ramp', 1)
  p.send('ramp', 0)
  surge()
  expect(g.jackpotLit('ramp', 1)).toBe(false)
  p.send('ramp', 1)
  expect(g.seals).toEqual([true, false, false, true])
  expect(g.jackpots).toEqual([false, true])
  expect(g.pot).toBe(400000)
  expect(g.jackpotLit('orbit', 0)).toBe(false)
  cross()
  expect(g.jackpotLit('orbit', 0)).toBe(true)
  p.send('orbit')
  expect(g.superSide).toBe(0)
  grid(1)
  const score = g.score
  p.send('orbit', 1)
  expect(g.score - score).toBe(25000 + 400000 + 500000)
  expect(g.peakTime).toBe(0)
  for (let i = 0; i < 9; i++) drops()
  expect(g.pot).toBe(900000)
})

it('calls the missing Grid side during a capture, then opens the choice again', () => {
  plunge()
  grid(0)
  p.send('core')
  expect(g.goal).toBe('FIRE AT RIGHT GRID')
  fire()
  p.send('bank', 5)
  expect(g.calledBank).toBe(-1)
})

it('keeps pass and shot identity independent across three balls, including spinner coast', () => {
  plunge()
  surge()
  p.send('orbit', 0, 1)
  p.send('bat', 2, 1)
  p.send('dispatch', 0, 2)
  expect(g.relay).toBe(0)
  p.send('spinner', 0, 1)
  p.send('dispatch', 0, 1)
  expect(g.relay).toBe(2)
  p.send('core', 0, 2)
  fire()
  p.send('bank', 1, 1)
  expect(g.transformers[0]).toBe(false)
  p.send('bank', 2, 2)
  expect(g.transformers[0]).toBe(true)
})

it('offers only a single last chance after a dry Surge, then reopens locks without spawning another ball', () => {
  plunge()
  charge()
  p.send('spill', 1)
  surge()
  tick(9)
  drain(1, 2)
  expect(g.lastChance).toBe(10)
  expect(g.phaseReady).toBe(false)
  drops()
  expect(p.rackOpen).toBe(false)
  p.send('dispatch')
  expect(g.mode).toBe('single')
  p.send('orbit', 1)
  expect(g.lastChance).toBe(0)
  expect(g.seals[3]).toBe(true)
  expect(g.phaseReady && p.rackOpen).toBe(true)
  expect(p.live).toBe(1)
  expect(g.jackpotLit('ramp')).toBe(false)
})

it('blocks an east spill during Last Chance and restores the queued route on timeout', () => {
  plunge()
  charge()
  surge()
  tick(9)
  drain(1, 2)
  expect(p.spillEast).toBe(false)
  tick(10.1)
  expect(g.lastChance).toBe(0)
  expect(p.spillEast).toBe(true)
  expect(g.seals[3]).toBe(false)
})

function orders(seals: number[]): number[][] {
  if (seals.length === 1) return [seals]
  return seals.flatMap((first) =>
    orders(seals.filter((s) => s !== first)).map((rest) => [first, ...rest]),
  )
}

it.each(orders([0, 1, 2, 3]))('qualifies Black Start in seal order %i %i %i %i', (...order) => {
  plunge()
  const earned = [false, false, false, false]
  for (const seal of order) {
    expect(g.blackReady).toBe(false)
    if (seal === 0) {
      for (const side of [0, 1, 0, 1]) p.send('ramp', side)
    } else if (seal === 1) {
      cross()
      cross()
    } else if (seal === 2) {
      grid(0)
      grid(4)
    } else {
      surge()
      p.send('orbit', 1)
      expect(g.blackReady).toBe(false)
      tick(9)
      drain(1, 2)
    }
    earned[seal] = true
    expect(g.seals).toEqual(earned)
  }
  expect(g.blackReady).toBe(true)
  p.send('core')
  expect(g.mode).toBe('black')
})

it('starts Black Start over a stored Dispatch after a late jackpot, then wins with all three active', () => {
  plunge()
  repair()
  charge()
  p.send('spill', 1)
  surge()
  tick(9)
  drain(1, 2)
  p.send('dispatch')
  expect(g.seals).toEqual([true, true, true, true])
  expect(g.phaseReady || p.rackOpen || p.spillEast).toBe(false)
  expect(g.blackReady).toBe(true)
  p.send('core')
  fire()
  tick()
  expect(g.mode).toBe('black')
  expect(p.pending).toBe(2)
  p.feed()
  tick(3)
  expect(g.save).toBe(8)
  p.feed()
  tick(0.5)
  expect(g.save).toBe(7.5)
  p.send('bank', 0)
  p.send('bank', 1)
  expect(g.ground).toEqual([true, false])
  expect(g.calledBank).toBe(1)
  p.send('bank', 7)
  expect(g.spinSide).toBe(1)
  p.send('ramp', 0)
  expect(g.strikeSide).toBe(-1)
  p.send('ramp', 1)
  expect(g.strikeSide).toBe(0)
  expect(g.calledBank).toBe(0)
  p.send('bank', 0)
  grid(5)
  expect(g.mode).toBe('black')
  const score = g.score
  grid(1)
  expect(g.score - score).toBe(2025000)
  expect(g.mode).toBe('victory')
  p.send('ramp')
  expect(g.message).toBe('CITY RESTORED 2000K')
  expect(g.seals.some(Boolean)).toBe(false)
  expect(g.phaseReady).toBe(false)
  tick(9)
  drain(1, 2)
  expect(g.mode).toBe('single')
  expect(g.phaseReady).toBe(true)
})

it.each([1, 2])(
  'routes %i re-locked ball(s) to Black Start and resumes on one ball after losing the turn',
  (count) => {
    plunge()
    surge()
    p.send('ramp')
    tick(9)
    drain(1, 2)
    drops()
    for (let i = 0; i < count; i++) lock()
    charge()
    // Finish the repairs at the banks so a fully loaded Core stays available.
    for (const side of [1, 0, 1]) p.send('ramp', side)
    cross()
    cross()
    for (let i = 0; i < 8; i++) p.send('bank', i)
    expect(g.blackReady).toBe(true)
    expect(p.rackOpen || p.spillEast).toBe(false)
    p.send('core')
    expect(g.mode).toBe('black')
    p.send('fire', 0)
    tick()
    expect(p.pending).toBe(2 - count)
    while (p.pending) p.feed()
    release()
    p.send('bank', 5)
    p.send('bank', 1)
    expect(g.spinSide).toBe(0)
    tick(9)
    drain()
    expect(g.mode).toBe('black')
    expect(g.ball).toBe(2)
    plunge()
    expect(p.live).toBe(1)
    p.send('dispatch')
    expect(g.strikeSide).toBe(-1)
    cross()
    expect(g.strikeSide).toBe(1)
    drain()
    expect(g.save).toBe(0)
    p.feed()
    grid(5)
    expect(g.mode).toBe('single')
    expect(g.seals.filter(Boolean)).toHaveLength(0)
    expect(p.live).toBe(1)
  },
)

it('forfeits bonus and cancels save on tilt, respects game over and clears the machine for replay', () => {
  plunge()
  drops()
  lock()
  grid(2)
  const score = g.score
  for (let i = 0; i < 3; i++) g.nudge(-1)
  expect(g.tilted && p.disabled).toBe(true)
  p.send('bank', 2)
  drain()
  expect(g.score).toBe(score)
  expect(g.ball).toBe(2)
  expect(p.locked).toBe(1)
  for (let i = 0; i < 2; i++) {
    plunge()
    p.send('bank', 1)
    tick(12)
    drain()
  }
  expect(g.gameOver).toBe(true)
  expect(g.goal).toBe('GAME OVER')
  g.flip('right', true)
  expect(g.targets[1]).toBe(true)
  g.start()
  expect(g.physics.live).toBe(1)
  expect(g.physics.locked).toBe(0)
  expect(g.score).toBe(0)
  expect(g.ball).toBe(1)
  expect(g.transformers).toEqual([false, false])
  expect(g.physics.ready).toBe(true)
})

it('preserves parked locks and a qualified finale when a tilt interrupts the opening capture', () => {
  plunge()
  surge()
  p.send('ramp')
  tick(9)
  drain(1, 2)
  drops()
  lock()
  lock()
  for (const side of [1, 0, 1]) p.send('ramp', side)
  cross()
  cross()
  for (let i = 0; i < 8; i++) p.send('bank', i)
  p.send('core')
  expect(g.mode).toBe('black')
  for (let i = 0; i < 3; i++) g.nudge(0)
  drain()
  expect(g.blackReady).toBe(true)
  expect(p.locked).toBe(2)
  plunge()
  p.send('core')
  fire()
  release()
  expect(g.mode).toBe('black')
  expect(p.live).toBe(3)
})

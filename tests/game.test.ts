import { expect, it, vi } from 'vitest'
import type { Switch } from '../src/events'
import { Game } from '../src/game'

// Drive physical switches directly to test rules without depending on shot trajectories.
let hit: (type: Switch, index?: number) => void
vi.mock('../src/physics', () => ({
  Physics: class {
    balls: object[] = []
    fuses = [false, false, false, false]
    ready = false
    constructor(signal: (type: Switch, index: number, strength: number, pan: number) => void) {
      hit = (type, index = 0) => {
        if (type === 'drain') this.balls.pop()
        if (type === 'fuse') this.fuses[index] = true
        signal(type, index, 0.5, 0)
      }
    }
    step() {}
    nudge() {}
    plunge() {
      this.ready = false
    }
    serve(auto = false) {
      this.ready = !auto
      this.balls.push({})
    }
  },
}))

function advance(game: Game, milliseconds: number) {
  for (let i = 0; i < milliseconds; i++) game.step(0.001)
}
function qualify() {
  for (let i = 0; i < 4; i++) hit('fuse', i)
  hit('core')
  hit('ramp')
}

it('qualifies locks across drains and chases jackpots through three-ball Surge', () => {
  const play = vi.fn()
  const game = new Game(play)
  game.launch(1)
  hit('core')
  expect(game.stage).toBe('fuses')
  for (let i = 0; i < 4; i++) hit('fuse', i)
  expect(game.stage).toBe('lock')
  hit('core')
  expect(game.stage).toBe('ramp')
  advance(game, 11000)
  hit('drain')
  game.step(0.001)
  expect(game.ball).toBe(2)
  game.launch(0.9)
  hit('ramp')
  expect(game.stage).toBe('core')
  hit('core')
  expect(game.stage).toBe('surge')
  expect(game.physics.fuses).toEqual([false, false, false, false])
  advance(game, 1100)
  expect(game.physics.balls).toHaveLength(2)
  advance(game, 1500)
  expect(game.physics.balls).toHaveLength(3)
  hit('ramp')
  expect(game.jackpot).toBe('orbit')
  hit('fuse', 1)
  expect(game.pot).toBe(275000)
  hit('orbit')
  expect(game.jackpot).toBe('ramp')
  hit('ramp')
  expect(game.jackpot).toBe('core')
  const before = game.score
  hit('core')
  expect(game.score - before).toBe(15000 + 3 * 375000)
  expect(play).toHaveBeenCalledWith('jackpot')
  expect(game.jackpot).toBe('orbit')
  for (const i of [0, 2, 3]) hit('fuse', i)
  expect(game.physics.fuses).toEqual([false, false, false, false])
  advance(game, 11000)
  hit('drain')
  hit('drain')
  game.step(0.001)
  expect(game.stage).toBe('fuses')
  expect(game.physics.balls).toHaveLength(1)
  expect(game.ball).toBe(2)
})

it('saves simultaneous drains during early Surge without losing pending serves', () => {
  const game = new Game(vi.fn())
  game.launch(0.8)
  qualify()
  hit('core')
  advance(game, 1100)
  hit('drain')
  hit('drain')
  advance(game, 4000)
  expect(game.stage).toBe('surge')
  expect(game.physics.balls).toHaveLength(3)
})

it('pays one skill shot, rotates lit lanes on rising edges, and multiplies bonus', () => {
  const game = new Game(vi.fn())
  game.launch(0.8)
  hit('wall')
  hit('lane', 0)
  expect(game.score).toBe(80000)
  game.flip('right', true)
  game.flip('right', true)
  expect(game.lanes).toEqual([false, true, false])
  hit('lane', 0)
  hit('lane', 2)
  expect(game.score).toBe(90000)
  expect(game.bonusX).toBe(2)
  advance(game, 11000)
  hit('drain')
  game.step(0.001)
  expect(game.score).toBe(93000)
  expect(game.bonusX).toBe(1)
  expect(game.skill).toBe(1)
})

it('saves once, pays a single extra ball for three combos, ends and restarts', () => {
  const game = new Game(vi.fn())
  game.launch(0.9)
  hit('drain')
  game.step(0.001)
  expect(game.save).toBe(0)
  expect(game.ball).toBe(1)
  hit('orbit')
  advance(game, 6100)
  expect(game.comboShot).toBeNull()
  for (let i = 0; i < 4; i++) hit(i % 2 ? 'orbit' : 'ramp')
  expect(game.extra).toBe(true)
  hit('drain')
  game.step(0.001)
  expect(game.extra).toBe(false)
  expect(game.ball).toBe(1)
  for (let i = 1; i <= 3; i++) {
    expect(game.ball).toBe(i)
    game.launch(0.9)
    advance(game, 11000)
    hit('drain')
    game.step(0.001)
  }
  expect(game.gameOver).toBe(true)
  expect(game.physics.ready).toBe(false)
  game.start()
  expect(game.physics.ready).toBe(true)
  expect(game.ball).toBe(1)
  expect(game.gameOver).toBe(false)
  expect(game.score).toBe(0)
})

it('charges the core for timed double scoring and forfeits bonus and save on tilt', () => {
  const game = new Game(vi.fn())
  game.launch(1)
  for (let i = 0; i < 10; i++) hit('pop')
  hit('core')
  hit('zinger')
  expect(game.score).toBe(40000)
  advance(game, 21000)
  hit('zinger')
  expect(game.score).toBe(45000)
  qualify()
  hit('core')
  const before = game.score
  for (let i = 0; i < 3; i++) game.nudge(-1)
  expect(game.physics.disabled).toBe(true)
  hit('pop')
  hit('drain')
  advance(game, 4000)
  expect(game.score).toBe(before)
  expect(game.ball).toBe(2)
  expect(game.physics.disabled).toBe(false)
  expect(game.physics.balls).toHaveLength(1)
})

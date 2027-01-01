import { expect, it } from 'vitest'
import { Game } from '../src/tables/solenoid/game'
import { nextSeal } from '../src/tables/solenoid/objective'

function playing() {
  const game = new Game(() => {})
  game.launch(1)
  return game
}

it('points to the missing seal even when the other three were earned out of order', () => {
  const game = playing()
  expect(game.goal).toBe('ALTERNATE RAMPS')
  game.hydro = 1
  game.hydroNext = 1
  expect(game.goal).toBe('RIGHT RAMP FOR HYDRO')
  for (const [i, [seal, shot]] of [
    ['HYDRO', 'RIGHT RAMP'],
    ['RELAY', 'LEFT ORBIT'],
    ['GRID', 'CORE'],
    ['SURGE', 'DROP FUSES'],
  ].entries()) {
    game.seals.fill(true)
    game.seals[i] = false
    expect(nextSeal(game)).toBe(seal)
    expect(game.goal).toContain(shot)
  }
})

it('follows in-progress repairs and leaves the first two seals optional', () => {
  const game = playing()
  game.transformers[0] = true
  expect(game.goal).toBe('CORE > RIGHT GRID')
  const p = game.physics
  p.drops[1] = true
  expect(game.goal).toBe('DROP FUSES  1/3')
  p.drops.fill(true)
  p.rackOpen = true
  expect(game.goal).toBe('SHOOT LOCK 1/2')
  p.balls.push({ ...p.balls[0], held: 'rack' })
  expect(game.goal).toBe('SHOOT LOCK 2/2')
  p.balls.push({ ...p.balls[0], held: 'rack' })
  expect(game.goal).toBe('CORE FOR SURGE')
})

it('waits for multiball to end before calling the Core for Black Start', () => {
  const game = playing()
  game.mode = 'surge'
  game.seals.fill(true)
  game.jackpots[0] = true
  expect(nextSeal(game)).toBeUndefined()
  expect(game.goal).toBe('RIGHT GOLD SHOT')
  game.mode = 'single'
  expect(game.goal).toBe('CORE FOR BLACK START')
  game.mode = 'black'
  expect(game.goal).toBe('HIT BOTH GRID BANKS')
  game.ground[1] = true
  expect(game.goal).toBe('HIT LEFT GRID')
  game.ground[0] = true
  game.spinSide = 0
  expect(game.goal).toContain('LEFT RAMP')
  game.strikeSide = 1
  expect(game.goal).toBe('SHOOT CORE TO FINISH')
})

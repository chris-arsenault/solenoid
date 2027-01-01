import { expect, it } from 'vitest'
import { Game } from '../src/game'

function transferToRightRamp() {
  // A cabinet input replay. Keep the real rules, timing, ball and hardware
  // connected from the moment the player lets go of the plunger.
  const ramps: number[] = []
  let lane = -1
  const game = new Game((event, _force, _pan, index) => {
    if (event === 'inlane') lane = index!
    if (event === 'ramp') ramps.push(index!)
  })
  function wait(ms: number) {
    for (let i = 0; i < ms; i++) game.step(0.001)
  }
  function press(side: 'left' | 'right', ms: number) {
    game.flip(side, true)
    wait(ms)
    game.flip(side, false)
  }
  function returnTo(side: number) {
    lane = -1
    for (let i = 0; i < 2500 && lane < 0; i++) wait(1)
    expect(lane).toBe(side)
  }

  game.launch(0.65)
  wait(2566)
  press('right', 5400) // Hold through Dispatch's ejection and catch on the lower bat.
  expect(game.relay).toBe(2)
  expect(game.score).toBe(141000)

  wait(833)
  press('right', 80)
  returnTo(0)
  wait(389)
  press('left', 80)
  return { game, wait, press, ramps, returnTo }
}

it('uses the right flipper first to divert the shot and then to complete Relay', () => {
  const { game, wait, press, ramps } = transferToRightRamp()
  wait(250)
  expect(game.choosingRamp).toBe(true)
  press('right', 400)
  expect(game.physics.upperRoute).toBe(true)
  wait(660)
  press('right', 80)
  wait(900)
  expect(ramps).toEqual([0, 1])
  expect(game.seals[1]).toBe(true)
  expect(game.ball).toBe(1)
})

it('links a soft plunge, upper delivery, four transfers and an aimed bank on one ball', () => {
  const { game, wait, press, ramps, returnTo } = transferToRightRamp()
  for (const [side, delay] of [
    [1, 383],
    [0, 376],
  ]) {
    returnTo(side)
    wait(delay)
    press(side ? 'right' : 'left', 80)
  }
  returnTo(1)
  expect(ramps).toEqual([0, 1, 0, 1])
  expect(game.seals[0]).toBe(true)
  expect(game.peakTime).toBeGreaterThan(0)

  press('right', 2600)
  wait(743)
  press('right', 80)
  wait(208)
  expect(game.physics.magnet).toBe(true)
  game.flip('left', true)
  game.flip('right', true)
  expect(game.transformers).toEqual([false, false])
  wait(340)
  expect(game.transformers).toEqual([true, false])
  expect(game.physics.kickback).toBe(true)
  expect(game.ball).toBe(1)
})

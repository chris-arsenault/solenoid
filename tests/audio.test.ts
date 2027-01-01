import { describe, expect, it, vi } from 'vitest'
import { createRig } from 'voltaflora/rig'
import document from '../src/tables/solenoid/audio/induction.vf?raw'
import { Sound } from '../src/tables/solenoid/audio'
import { Game } from '../src/tables/solenoid/game'

// Exercise the shipped document and controls without starting a browser
// worklet. Only the one-shot voice is spied on, when needed.
function cabinet() {
  const rig = createRig({ document })
  rig.state('idle')
  const sound = new Sound()
  Object.assign(sound, { rig })
  const game = new Game(sound.play)
  return { sound, game, rig }
}

describe('Induction', () => {
  it('arranges a different bass line for each mode and remaps award bells with the band', () => {
    const { rig, sound, game } = cabinet()
    const bass = new Set<string>()
    const check = (state: string, tempo: number, scale = 'Dorian') => {
      sound.update(game)
      const mix = rig.snapshot()
      expect(mix).toMatchObject({ activeState: state, tempo, slots: { sequence: 'Induction' } })
      expect(rig.synth.getKey(3).scale).toBe(scale)
      bass.add(JSON.stringify(mix.slots.inst[1]?.pattern))
    }
    check('idle', 88)
    game.launch(1)
    check('run', 116)
    game.seals[0] = true
    check('online', 121)
    const ball = game.physics.balls[0]
    ball.held = 'rack'
    check('lock', 128)
    ball.held = 'core'
    game.mode = 'surge'
    check('surge', 146)
    const lead = rig.snapshot().slots.inst[2]?.pattern
    expect(lead).toHaveLength(16)
    expect(rig.snapshot().activeLayers).toEqual(['magnet'])
    game.mode = 'single'
    game.lastChance = 10
    check('chance', 139, 'Minor')
    game.lastChance = 0
    game.mode = 'phase'
    check('phase', 132, 'Mixolydian')
    game.mode = 'black'
    check('ground', 94, 'Phrygian')
    game.spinSide = 0
    check('spin', 127, 'Phrygian')
    game.strikeSide = 1
    check('strike', 154, 'Minor')
    expect(rig.snapshot().activeLayers).toEqual(['magnet'])
    ball.held = null
    game.mode = 'victory'
    check('victory', 135, 'Major')
    expect(rig.snapshot().slots.inst[2]?.pattern).toEqual(lead)
    expect(rig.snapshot().activeLayers).toEqual([])
    game.gameOver = true
    check('over', 70, 'Minor')
    expect(bass.size).toBe(rig.list().states.length)
    rig.dispose()
  })

  it('queues the bridge and raised reprise across ordinary shots, then returns home', () => {
    const { rig, sound, game } = cabinet()
    const bar = sound['onBar']
    const check = (root: number, scale: string, transpose: number) => {
      const { slots, loop } = rig.snapshot()
      expect(loop).toEqual([1, 16])
      for (const part of Object.values(slots.inst)) {
        expect(part).toMatchObject({ key: { root, scale }, transpose })
      }
    }
    game.launch(1)
    sound.update(game)
    bar(7)
    check(6, 'Dorian', 0)
    bar(8)
    game.seals[0] = true
    sound.update(game)
    check(9, 'Major', 0)
    game.physics.balls[0].held = 'rack'
    sound.update(game)
    bar(15)
    check(9, 'Major', 0)
    bar(16)
    game.physics.balls[0].held = null
    sound.update(game)
    check(6, 'Dorian', 2)
    bar(8)
    check(9, 'Major', 2)
    game.mode = 'black'
    sound.update(game)
    check(6, 'Phrygian', 0)
    game.mode = 'single'
    sound.update(game)
    check(9, 'Major', 2)
    bar(16)
    check(6, 'Dorian', 0)
    rig.dispose()
  })

  it('points the pulse across the table, intensifies in the last two seconds and restores the score', () => {
    const { rig, sound, game } = cabinet()
    game.launch(1)
    game.mode = 'phase'
    sound.update(game)
    const phase = rig.snapshot()
    const ball = game.physics.balls[0]
    for (const side of [0, 1]) {
      ball.held = 'hold'
      ball.slot = side
      game.pairTime = 6
      sound.update(game)
      const pulse = rig.snapshot()
      expect(pulse.activeLayers).toEqual([side ? 'pairLeft' : 'pairRight'])
      expect(pulse.slots.inst[4]?.pattern).toEqual([15, 16])
      game.pairTime = 1
      sound.update(game)
      expect(rig.snapshot().slots.drums.pattern).not.toEqual(phase.slots.drums.pattern)
      ball.held = null
      game.pairTime = 0
      sound.update(game)
      expect(rig.snapshot()).toEqual(phase)
    }
    rig.dispose()
  })

  it('plays a single jackpot response over same-frame hits and never queues muted bells', () => {
    const { rig, sound, game } = cabinet()
    const trigger = vi.spyOn(rig, 'trigger').mockImplementation(() => {})
    game.launch(1)
    game.mode = 'surge'
    sound.play('ramp')
    sound.play('seal', 1, 0, 3)
    sound.play('jackpot')
    sound.play('pop')
    sound.update(game)
    expect(trigger).toHaveBeenCalledTimes(2)
    expect(trigger).toHaveBeenLastCalledWith(
      expect.objectContaining({ degree: [7, 11, 14], quantize: '1/8' }),
    )
    sound.setMuted(true)
    sound.play('bonus')
    sound.setMuted(false)
    sound.update(game)
    expect(trigger).toHaveBeenCalledTimes(2)
    rig.dispose()
  })
})

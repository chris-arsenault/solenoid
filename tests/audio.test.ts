import { describe, expect, it } from 'vitest'
import { createRig } from 'voltaflora/rig'
import document from '../src/audio/induction.vf?raw'

describe('Induction', () => {
  it('selects live score regions, keeps the magnet engaged and restores controls', () => {
    const rig = createRig({ document })
    rig.state('idle')
    rig.layer('magnet', true)
    for (const [state, tempo, loop] of [
      ['run', 116, [3, 10]],
      ['lock', 128, [11, 12]],
      ['surge', 146, [13, 16]],
      ['over', 70, [1, 2]],
    ] as const) {
      rig.state(state, { keepLayers: true })
      rig.set({ 'energy.A': 0.5 })
      expect(rig.snapshot()).toMatchObject({ activeLayers: ['magnet'], tempo, loop })
    }
    rig.layer('magnet', false)
    rig.state('run')
    expect(rig.snapshot().activeLayers).toEqual([])
    expect(rig.synth.getKey(3).scale).toBe('Dorian')
    rig.dispose()
  })
})

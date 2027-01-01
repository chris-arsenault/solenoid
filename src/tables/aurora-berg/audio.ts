import { CabinetAudio, mechanicalImpacts } from '../../engine/audio'
import score from './audio/berg.vf?raw'
import type { Cue, Play } from './events'
import type { Game } from './game'

function musicState(game: Game) {
  if (game.gameOver || game.tilted) return 'over'
  if (game.physics.ready) return 'idle'
  if (game.mode !== 'single') return game.mode
  if (game.activeMission) return 'mission'
  return 'explore'
}

// Physical mechanical impulses tailored to Aurora Berg's ~50-mechanism widebody cavern hardware.
// Tuple: [initial Hz, final pitch ratio, decay seconds, striker noise, peak gain].
const impacts = {
  ...mechanicalImpacts,
  upperFlip: [365, 0.52, 0.05, 0.9, 0.17],
  captive: [1920, 0.94, 0.052, 0.94, 0.34],
  obelisk: [112, 0.28, 0.46, 0.36, 0.38],
  shieldOpen: [340, 1.68, 0.18, 0.8, 0.28],
  resonator: [1046, 0.98, 0.32, 0.14, 0.3],
  prism: [1840, 1.32, 0.105, 0.38, 0.2],
  bridge: [1680, 1.24, 0.115, 0.42, 0.2],
  vein: [1280, 1.18, 0.12, 0.56, 0.22],
  divert: [760, 0.58, 0.085, 0.88, 0.24],
  scoop: [285, 0.44, 0.115, 0.91, 0.3],
  scoopEject: [230, 1.92, 0.155, 0.86, 0.32],
  chute: [380, 1.85, 0.145, 0.88, 0.24],
  abyssChute: [240, 0.22, 0.34, 0.72, 0.34],
  lock: [310, 0.56, 0.11, 0.9, 0.28],
  release: [245, 1.48, 0.125, 0.84, 0.25],
  post: [475, 0.42, 0.105, 0.68, 0.26],
  postUp: [210, 2.35, 0.19, 0.58, 0.26],
  rebound: [188, 0.54, 0.072, 0.48, 0.22],
  lane: [1420, 0.9, 0.042, 0.6, 0.11],
} as const

type Degree = number | number[]
type Chime = [contact: Degree, response?: Degree]

// Scale-degree responses played by Instrument 3 ("IceXylo"), automatically
// harmonizing with C Minor, G Minor, Eb Lydian, C Phrygian, and Eb Major.
const chimes: Partial<Record<Cue, Chime>> = {
  inlane: [2],
  outlane: [-3],
  resonator: [[7, 11], 14],
  captive: [[4, 7], 11],
  abyssChute: [[-7, -3], 0],
  shieldOpen: [
    [-7, 0, 4],
    [7, 11],
  ],
  post: [4],
  postUp: [[0, 4], 7],
  kickback: [-3, 4],
  save: [[-3, 0], 4],
  lock: [
    [-7, -3],
    [0, 4],
  ],
  lockBall: [
    [-7, -3],
    [0, 4],
  ],
  release: [[0, 4], 7],
  converge: [
    [0, 4, 7],
    [7, 11, 14],
  ],
  multiplier: [
    [2, 5, 9],
    [9, 12],
  ],
  upgrade: [
    [4, 7, 11],
    [11, 14],
  ],
  commendation: [
    [0, 4, 7],
    [11, 14],
  ],
  booster: [
    [2, 6, 9],
    [9, 13],
  ],
  missionStart: [
    [0, 4],
    [7, 9],
  ],
  missionStage: [[2, 5], 9],
  missionDone: [
    [0, 4, 7],
    [9, 11, 14],
  ],
  missionAbort: [[-3, -5], -7],
  breach: [[-7, -5, -2], -7],
  rankUp: [
    [0, 4, 7, 11],
    [11, 14, 16],
  ],
  accord: [
    [0, 4, 7],
    [7, 11],
  ],
  abyss: [
    [-7, -4, 0],
    [0, 3, 7],
  ],
  transition: [
    [-7, 0, 4, 7],
    [7, 11, 14],
  ],
  jackpot: [
    [4, 7, 9],
    [7, 11, 14],
  ],
  super: [
    [0, 7, 11],
    [7, 14, 16],
  ],
  victory: [
    [0, 4, 7],
    [9, 11, 14],
  ],
  bonus: [[2, 4]],
  gameover: [[-7, -5, -3], -7],
  skill: [[4, 7], 9],
  extra: [
    [2, 7, 11],
    [9, 14],
  ],
  combo: [[4, 9], 11],
}

function voiceFor(cue: Cue, index: number): Chime | undefined {
  switch (cue) {
    case 'pop':
      // 0..3: Crystal Attack Bumpers (high ice notes); 4..5: Veil-Vent Thermal Bumpers (deep embers)
      return [index < 4 ? 4 + index * 2 : -3 + (index - 4) * 3]
    case 'obelisk':
      return [[-7, 0], 4 + index]
    case 'prism':
      return [4 + index * 2, 9 + index * 2]
    case 'bridge':
      return [2 + index * 2, 7 + index * 2]
    case 'vein':
      return [index * 2, 4 + index * 2]
    case 'divert':
      return index === 0 ? [[4, 7], 11] : [[2, 5], 9]
    case 'scoop':
      return index === 0 ? [[0, 4], 9] : [[-3, 2], 6]
    case 'scoopEject':
      return index === 0 ? [[4, 9], 14] : [[2, 6], 11]
    case 'chute':
      return [index, index + 4]
    case 'drop':
      // 0..2 Snowdrift, 3..5 Obelisk Shield, 6..8 Forge Booster
      return [
        index < 3
          ? 4 + index * 2
          : index < 6
            ? -2 + (index - 3) * 2
            : 1 + (index - 6) * 2,
      ]
    case 'bank':
      return [(index % 3) * 2 + (index >= 6 ? 4 : 0)]
    case 'lane':
      return [2 + index * 2]
    default:
      return chimes[cue]
  }
}

export class Sound extends CabinetAudio {
  private energy = -1
  private chime?: Chime
  private velocity = 0

  constructor() {
    super(score, 'idle', impacts)
  }

  update(game: Game) {
    const section = musicState(game)
    const rig = this.rig
    if (section !== this.section) {
      this.section = section
      rig?.state(section, { keepLayers: true, fade: 0.16, quantize: 'bar' })
      this.energy = -1
    }
    if (!rig) return

    const playing = section !== 'idle' && section !== 'over'

    // Modulate musical layers live from the Triad Alignment Gauge & mission stability.
    rig.layer('auroraHigh', playing && game.triad.aurora > 0.48)
    rig.layer('fireHigh', playing && game.triad.fire > 0.48)
    rig.layer('pressureHigh', playing && game.triad.pressure > 0.48 && section !== 'victory')
    rig.layer('lowStability', playing && !!game.activeMission && game.stability < 35)

    let speed = 0
    for (const b of game.physics.balls) {
      const pace = Math.min(1, Math.hypot(b.vx, b.vy, b.vz) / 3200)
      speed = Math.max(speed, pace)
    }

    const energy = 0.45 * game.triad.pressure + 0.55 * speed
    if (Math.abs(energy - this.energy) > 0.035) {
      this.energy = energy
      rig.set({ 'energy.A': energy }, { fade: 0.1 })
    }

    if (this.chime && !this.silent) {
      const [degree, response] = this.chime
      rig.trigger({ instrument: 3, degree, velocity: this.velocity, duration: 0.12 })
      if (response !== undefined) {
        rig.trigger({
          instrument: 3,
          degree: response,
          quantize: '1/8',
          duration: '1/8',
          velocity: 0.88,
        })
      }
    }
    this.chime = undefined
  }

  play: Play = (cue, strength = 1, pan = 0, index = 0) => {
    const force = Math.max(0, Math.min(1, strength))
    this.impact(cue === 'flip' && index >= 2 ? 'upperFlip' : cue, force, pan)
    if (!this.rig || this.silent) return
    const next = voiceFor(cue, index)
    if (!next) return
    const size = (c: Chime) => (Array.isArray(c[0]) ? c[0].length : 1)
    if (this.chime && size(this.chime) > size(next)) return
    this.chime = next
    this.velocity = 0.42 + 0.46 * force
  }
}

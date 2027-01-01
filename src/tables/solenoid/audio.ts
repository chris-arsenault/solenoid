import { CabinetAudio, mechanicalImpacts } from '../../engine/audio'
import score from './audio/induction.vf?raw'
import type { Cue, Play } from './events'
import type { Game } from './game'

function musicState(game: Game) {
  if (game.gameOver || game.tilted) return 'over'
  if (game.physics.ready) return 'idle'
  if (game.mode === 'black') {
    if (game.strikeSide >= 0) return 'strike'
    return game.spinSide >= 0 ? 'spin' : 'ground'
  }
  if (game.mode !== 'single') return game.mode
  if (game.lastChance) return 'chance'
  if (game.physics.locked) return 'lock'
  return game.seals.some(Boolean) ? 'online' : 'run'
}

const impacts = {
  ...mechanicalImpacts,
  upperFlip: [336, 0.56, 0.052, 0.94, 0.15],
  core: [255, 0.36, 0.52, 0.25, 0.25],
  fire: [96, 4.9, 0.31, 0.88, 0.35],
  rack: [320, 0.51, 0.16, 0.9, 0.28],
  release: [215, 1.27, 0.14, 0.84, 0.23],
  dispatch: [155, 0.42, 0.28, 0.6, 0.35],
  divert: [945, 0.74, 0.111, 0.79, 0.19],
  hold: [314, 0.21, 0.36, 0.44, 0.26],
  unhold: [88, 2.16, 0.19, 0.65, 0.22],
} as const

// Porcelain bells follow the active key. Switches give a pitched contact,
// awards answer on the next eighth. Larger chords take precedence when a
// single shot closes multiple switches and completes a goal.
type Degree = number | number[]
type Bell = [contact: Degree, response?: Degree]
const bells: Partial<Record<Cue, Bell>> = {
  inlane: [2],
  outlane: [-3],
  core: [-7],
  upper: [9, 7],
  divert: [9, 7],
  passage: [4],
  spill: [6, 4],
  dispatch: [0, 7],
  zinger: [9],
  kickback: [-3, 4],
  save: [[-3, 0], 4],
  lock: [
    [-7, -3],
    [0, 4],
  ],
  surge: [
    [0, 4, 7],
    [7, 11],
  ],
  jackpot: [
    [4, 7, 9],
    [7, 11, 14],
  ],
  bonus: [[2, 4]],
  gameover: [[-7, -5, -3], -7],
  skill: [[4, 7], 9],
  extra: [
    [2, 7, 11],
    [9, 14],
  ],
  power: [[-3, 0], 7],
  combo: [[4, 9], 11],
  phase: [
    [0, 7, 8],
    [4, 11],
  ],
  pair: [
    [2, 4, 7],
    [9, 11],
  ],
  black: [
    [-7, -6, -3],
    [-7, 0],
  ],
  victory: [
    [0, 4, 7],
    [9, 11, 14],
  ],
  super: [
    [0, 7, 11],
    [7, 14, 16],
  ],
  peak: [[2, 6, 9], 11],
}

function chime(cue: Cue, index: number): Bell | undefined {
  switch (cue) {
    case 'pop':
      return [index * 2]
    case 'bank':
      return [index - 3]
    case 'lane':
      return [2 + index * 2]
    case 'drop':
      return [4 + index]
    case 'ramp':
      return [index ? 4 : 2, index ? 11 : 9]
    case 'orbit':
      return [index ? 0 : 4, index ? 7 : 0]
    case 'seal':
      return [[0, 4], 7 + index]
    default:
      return bells[cue]
  }
}

export class Sound extends CabinetAudio {
  private victoryUntil = 0
  private energy = -1
  private pan = -1
  private chorus = false
  private reprise = false
  private lifting = 0
  private bell?: Bell
  private velocity = 0

  constructor() {
    super(score, 'idle', impacts)
  }

  // The worklet reports the bar that just started. Queue each key change
  // one bar ahead so the first note of the new phrase lands in the new key.
  protected override onBar = (bar: number) => {
    if (bar !== 8 && bar !== 16) return
    this.chorus = bar === 8
    if (bar === 16) this.reprise = !this.reprise
    this.arrange()
  }

  private arrange() {
    // Black Start, Last Chance and game over keep their darker harmonies.
    const dark = ['ground', 'spin', 'strike', 'chance', 'over'].includes(this.section)
    this.rig?.layer('chorus', this.chorus && !dark)
    this.rig?.layer('reprise', this.reprise && !dark)
  }

  update(game: Game) {
    let section: ReturnType<typeof musicState> = musicState(game)
    // Even a lone surviving ball can restore the city. Let the fanfare
    // finish when the rules have already returned to single-ball play.
    if (section === 'idle' || section === 'over') this.victoryUntil = 0
    if (section === 'run' && this.victoryUntil > (this.ctx?.currentTime ?? 0)) section = 'victory'
    const rig = this.rig
    if (section !== this.section) {
      this.section = section
      rig?.state(section, { keepLayers: true, fade: 0.12, quantize: 'bar' })
      this.arrange()
      this.energy = -1
      this.pan = -1
    }
    if (!rig) return
    const p = game.physics
    const playing = section !== 'idle' && section !== 'over'
    const magnet = playing && p.magnet
    rig.layer('magnet', magnet)
    // The lead follows the core's sweep without interrupting its melody.
    if (magnet) {
      const pan = 0.5 + 0.42 * Math.sin(p.coreAngle)
      if (Math.abs(pan - this.pan) > 0.025) {
        this.pan = pan
        rig.set({ 'strips.Inst2Pan': pan }, { fade: 0.08 })
      }
    } else this.pan = -1
    // The pulse points across the table at the open shot.
    const held = section === 'phase' ? p.holdSide : -1
    rig.layer('pairLeft', held === 1)
    rig.layer('pairRight', held === 0)
    const hurry =
      section === 'phase' ? held >= 0 && game.pairTime <= 2 : game.peakTime > 0 || game.superSide >= 0
    rig.layer('hurry', playing && hurry)

    let speed = 0
    let lifting = 0
    for (const b of p.balls) {
      const pace = Math.min(1, Math.hypot(b.vx, b.vy, b.vz) / 3200)
      speed = Math.max(speed, pace)
      if (b.lift !== undefined) {
        const side = 1 << b.lift
        if (!(this.lifting & side)) this.impact('lift', pace, b.lift ? 0.8 : -0.8)
        lifting |= side
      }
    }
    this.lifting = lifting
    const energy = 0.55 * (game.charge / 8) + 0.45 * speed
    if (Math.abs(energy - this.energy) > 0.035) {
      this.energy = energy
      rig.set({ 'energy.A': energy }, { fade: 0.1 })
    }
    if (this.bell && !this.silent) {
      const [degree, response] = this.bell
      rig.trigger({ instrument: 3, degree, velocity: this.velocity, duration: 0.14 })
      if (response !== undefined) {
        rig.trigger({ instrument: 3, degree: response, quantize: '1/8', duration: '1/4', velocity: 0.9 })
      }
    }
    this.bell = undefined
  }

  play: Play = (cue, strength = 1, pan = 0, index = 0) => {
    if (cue === 'victory' && this.ctx) this.victoryUntil = this.ctx.currentTime + 3.5
    const force = Math.max(0, Math.min(1, strength))
    // The right button also fires the smaller upper coil. Doubling the
    // lower coil sample here adds a large, phase-aligned transient.
    this.impact(cue === 'flip' && index === 2 ? 'upperFlip' : cue, force, pan)
    if (!this.rig || this.silent) return
    const bell = chime(cue, index)
    if (!bell) return
    const size = (b: Bell) => (Array.isArray(b[0]) ? b[0].length : 1)
    if (this.bell && size(this.bell) > size(bell)) return
    this.bell = bell
    this.velocity = 0.4 + 0.48 * force
  }
}

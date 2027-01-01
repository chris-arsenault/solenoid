import { createRig, type Rig } from 'voltaflora/rig'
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

// Cabinet impulses. Initial resonance in Hz, final pitch ratio, decay in
// seconds, striker noise, and peak gain. Build once so a flurry of impacts
// costs one buffer source, gain and panner per contact.
const impacts = {
  flip: [217, 0.58, 0.085, 0.85, 0.32],
  upperFlip: [336, 0.56, 0.052, 0.94, 0.15],
  bat: [425, 0.45, 0.058, 0.7, 0.18],
  wall: [630, 0.94, 0.053, 0.85, 0.14],
  pop: [345, 0.28, 0.155, 0.33, 0.36],
  sling: [410, 0.31, 0.115, 0.59, 0.26],
  launch: [140, 3.36, 0.27, 0.56, 0.28],
  entry: [1360, 0.92, 0.064, 0.71, 0.14],
  drop: [810, 0.67, 0.088, 0.92, 0.24],
  bank: [522, 0.96, 0.115, 0.64, 0.17],
  spinner: [1130, 0.82, 0.043, 0.54, 0.13],
  drain: [195, 0.52, 0.25, 0.89, 0.34],
  zinger: [630, 3.4, 0.18, 0.12, 0.2],
  kickback: [360, 0.19, 0.24, 0.87, 0.41],
  core: [255, 0.36, 0.52, 0.25, 0.25],
  fire: [96, 4.9, 0.31, 0.88, 0.35],
  rack: [320, 0.51, 0.16, 0.9, 0.28],
  release: [215, 1.27, 0.14, 0.84, 0.23],
  dispatch: [155, 0.42, 0.28, 0.6, 0.35],
  gate: [815, 0.64, 0.08, 0.89, 0.14],
  lift: [256, 3.12, 0.28, 0.4, 0.17],
  ramp: [1550, 0.79, 0.075, 0.75, 0.14],
  divert: [945, 0.74, 0.111, 0.79, 0.19],
  hold: [314, 0.21, 0.36, 0.44, 0.26],
  unhold: [88, 2.16, 0.19, 0.65, 0.22],
  tilt: [124, 0.32, 0.72, 0.06, 0.34],
} as const

function strike(ctx: AudioContext, [hz, end, seconds, noise, gain]: readonly number[]) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  let phase = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length
    phase += (Math.PI * 2 * hz * (end + (1 - end) * Math.exp(-5 * t))) / ctx.sampleRate
    const body = Math.sin(phase) + 0.34 * Math.sin(phase * 2.72)
    const attack = (Math.random() * 2 - 1) * noise * Math.exp(-31 * t)
    samples[i] = gain * (body * Math.exp(-5 * t) + attack)
  }
  return buffer
}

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

// Parsing a project on the first key press can stall the plunger. Prepare
// the shared graph while artwork loads, leaving transport and output silent.
function createCabinet(onBar: (bar: number) => void) {
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const output = ctx.createGain()
  output.gain.value = 0
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -8
  limiter.ratio.value = 10
  limiter.knee.value = 4
  output.connect(limiter).connect(ctx.destination)
  let rig: Rig | undefined
  if (ctx.audioWorklet) {
    try {
      rig = createRig({
        document: score,
        context: ctx,
        destination: output,
        onBar,
        onStatusChange: (_, error) => {
          if (error) console.error('Voltaflora', error)
        },
      })
    } catch (error) {
      console.error('Voltaflora score could not be prepared', error)
    }
  } else {
    console.warn('Solenoid requires HTTPS or localhost for Voltaflora playback.')
  }
  return { ctx, output, rig }
}

export class Sound {
  private prepared?: ReturnType<typeof createCabinet>
  private ctx?: AudioContext
  private output?: GainNode
  private rig?: Rig
  private buffers = new Map<string, AudioBuffer>()
  private section: ReturnType<typeof musicState> = 'idle'
  private victoryUntil = 0
  private energy = -1
  private pan = -1
  private chorus = false
  private reprise = false
  private lifting = 0
  private bell?: Bell
  private velocity = 0
  private paused = false
  private muted = false

  prepare() {
    if (!window.AudioContext || this.prepared || this.ctx) return
    try {
      this.prepared = createCabinet(this.onBar)
      void this.prepared.ctx.suspend()
    } catch {
      // Some browsers only allow context creation during a user gesture.
      // In that case unlock() will build the cabinet on the first press.
    }
  }

  async unlock() {
    if (!window.AudioContext) return
    if (this.ctx) {
      if (!this.paused && this.ctx.state !== 'running') await this.ctx.resume()
      return
    }
    const { ctx, output, rig } = this.prepared ?? createCabinet(this.onBar)
    this.prepared = undefined
    this.ctx = ctx
    this.output = output
    this.setLevel()
    const started = ctx.resume()
    for (const [name, params] of Object.entries(impacts)) this.buffers.set(name, strike(ctx, params))
    await started
    if (!rig) return
    // Voltaflora 40 flattens the initial song into notes on startup. Load
    // the Bench sequence once the worklet is live to retain the pattern
    // banks for in-place changes. A late unlock goes straight to live play.
    await rig.play({ fade: 0.12 })
    rig.state(this.section)
    this.rig = rig
  }

  // The worklet reports the bar that just started. Queue each key change
  // one bar ahead so the first note of the new phrase lands in the new key.
  private onBar = (bar: number) => {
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

  private setLevel() {
    if (!this.output || !this.ctx) return
    this.output.gain.setTargetAtTime(this.paused || this.muted ? 0 : 0.84, this.ctx.currentTime, 0.008)
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.setLevel()
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return
    // WebKit can hang when repeatedly suspending and restarting a live
    // worklet. Silence the whole cabinet while the sequencer keeps time.
    this.paused = paused
    this.setLevel()
    if (!paused && this.ctx && this.ctx.state !== 'running') void this.ctx.resume()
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
    if (this.bell && !this.muted && !this.paused) {
      const [degree, response] = this.bell
      rig.trigger({ instrument: 3, degree, velocity: this.velocity, duration: 0.14 })
      if (response !== undefined) {
        rig.trigger({ instrument: 3, degree: response, quantize: '1/8', duration: '1/4', velocity: 0.9 })
      }
    }
    this.bell = undefined
  }

  private impact(cue: string, force: number, pan: number) {
    const buffer = this.buffers.get(cue)
    if (!buffer || !this.ctx || !this.output || this.muted || this.paused) return
    const hit = this.ctx.createBufferSource()
    hit.buffer = buffer
    hit.playbackRate.value = 0.9 + force * 0.14 + 0.05 * Math.random()
    const spatial = this.ctx.createStereoPanner()
    spatial.pan.value = 0.75 * Math.min(1, Math.max(-1, pan))
    const volume = this.ctx.createGain()
    volume.gain.value = 0.16 + 0.84 * force
    hit.connect(volume).connect(spatial).connect(this.output)
    hit.start()
  }

  play: Play = (cue, strength = 1, pan = 0, index = 0) => {
    if (cue === 'victory' && this.ctx) this.victoryUntil = this.ctx.currentTime + 3.5
    const force = Math.max(0, Math.min(1, strength))
    // The right button also fires the smaller upper coil. Doubling the
    // lower coil sample here adds a large, phase-aligned transient.
    this.impact(cue === 'flip' && index === 2 ? 'upperFlip' : cue, force, pan)
    if (!this.rig || this.muted || this.paused) return
    const bell = chime(cue, index)
    if (!bell) return
    const size = (b: Bell) => (Array.isArray(b[0]) ? b[0].length : 1)
    if (this.bell && size(this.bell) > size(bell)) return
    this.bell = bell
    this.velocity = 0.4 + 0.48 * force
  }
}

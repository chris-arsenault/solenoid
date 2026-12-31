import { createRig, type Rig } from 'voltaflora/rig'
import score from './audio/induction.vf?raw'
import type { Cue, Play } from './events'

type Phase = 'idle' | 'run' | 'lock' | 'surge' | 'over'

// Cabinet impulses. Initial resonance in Hz, final pitch ratio, decay in
// seconds, striker noise, and peak gain. Build once so a flurry of impacts
// costs one buffer source and panner per contact.
const impacts = {
  flip: [217, 0.58, 0.085, 0.85, 0.35],
  wall: [630, 0.94, 0.053, 0.85, 0.14],
  pop: [345, 0.28, 0.155, 0.33, 0.36],
  sling: [410, 0.31, 0.115, 0.59, 0.26],
  launch: [140, 3.36, 0.27, 0.56, 0.28],
  fuse: [810, 0.67, 0.088, 0.92, 0.24],
  spinner: [1130, 0.82, 0.043, 0.54, 0.13],
  drain: [195, 0.52, 0.25, 0.89, 0.34],
  zinger: [630, 3.4, 0.18, 0.12, 0.2],
  core: [255, 0.36, 0.52, 0.25, 0.25],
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

// Porcelain bells resolve to the live mode's key. The second strike on
// awards lands on the sequencer grid while the contact sounds immediately.
const bells: Partial<Record<Cue, [number | number[], number?]>> = {
  lane: [4],
  inlane: [2],
  outlane: [-3],
  pop: [0],
  fuse: [7],
  core: [-7],
  ramp: [[2, 7], 9],
  orbit: [[0, 4], 7],
  zinger: [9],
  save: [[-3, 0], 4],
  lock: [[-7, -3], 0],
  surge: [[0, 4, 7], 11],
  jackpot: [[4, 7, 9], 14],
  bonus: [[2, 4]],
  gameover: [[-7, -5, -3], -7],
  skill: [[4, 7], 9],
  extra: [[2, 7, 11], 14],
  power: [[-3, 0, 4], 7],
  combo: [[4, 9], 11],
}

export class Sound {
  private ctx?: AudioContext
  private output?: GainNode
  private rig?: Rig
  private buffers = new Map<string, AudioBuffer>()
  private phase: Phase = 'idle'
  private magnet = false
  private energy = -1
  private paused = false
  private muted = false

  async unlock() {
    if (!window.AudioContext) return
    if (this.ctx) {
      if (!this.paused && this.ctx.state !== 'running') await this.ctx.resume()
      return
    }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
    const output = (this.output = ctx.createGain())
    output.gain.value = this.muted || this.paused ? 0 : 0.84
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.ratio.value = 10
    limiter.knee.value = 4
    output.connect(limiter).connect(ctx.destination)
    const started = ctx.resume()
    for (const [name, params] of Object.entries(impacts)) this.buffers.set(name, strike(ctx, params))
    await started
    if (!ctx.audioWorklet) {
      console.warn('Solenoid requires HTTPS or localhost for Voltaflora playback.')
      return
    }
    const rig = createRig({
      document: score,
      context: ctx,
      destination: output,
      onStatusChange: (_, error) => {
        if (error) console.error('Voltaflora', error)
      },
    })
    // Sync control changes in the next frame, including any made while the
    // worklet was starting. Cabinet impulses can already play in the meantime.
    const initial = this.phase
    await rig.play(initial, { fade: 0.18 })
    this.rig = rig
    rig.state(this.phase)
    rig.layer('magnet', this.magnet)
    this.energy = -1
    if (this.paused) await ctx.suspend()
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
    this.paused = paused
    this.setLevel()
    if (paused) void this.ctx?.suspend()
    else void this.ctx?.resume()
  }

  update(phase: Phase, charge: number, magnet: boolean, speed: number) {
    if (phase !== this.phase) {
      this.phase = phase
      this.rig?.state(phase, { keepLayers: true, fade: 0.12 })
      this.energy = -1
    }
    if (magnet !== this.magnet) {
      this.magnet = magnet
      this.rig?.layer('magnet', magnet)
    }
    const energy = 0.55 * charge + 0.45 * speed
    if (Math.abs(energy - this.energy) > 0.035) {
      this.energy = energy
      this.rig?.set({ 'energy.A': energy }, { fade: 0.1 })
    }
  }

  play: Play = (cue, strength = 1, pan = 0) => {
    if (!this.ctx || !this.output || this.muted || this.paused) return
    const force = Math.max(0, Math.min(1, strength))
    const buffer = this.buffers.get(cue)
    if (buffer) {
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

    const strike = bells[cue]
    if (!strike || !this.rig) return
    const [degree, response] = strike
    this.rig.trigger({ instrument: 3, degree, velocity: 0.45 + 0.48 * force, duration: 0.16 })
    if (response !== undefined) {
      this.rig.trigger({
        instrument: 3,
        degree: response,
        quantize: '1/8',
        duration: '1/4',
        velocity: 0.9,
      })
    }
  }
}

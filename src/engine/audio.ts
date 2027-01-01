import { createRig, type Rig } from 'voltaflora/rig'

// Cabinet impulses. Initial resonance in Hz, final pitch ratio, decay in
// seconds, striker noise, and peak gain. Build once so a flurry of impacts
// costs one buffer source, gain and panner per contact.
type Impulse = readonly [hz: number, end: number, seconds: number, noise: number, gain: number]
export const mechanicalImpacts = {
  flip: [217, 0.58, 0.085, 0.85, 0.32],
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
  gate: [815, 0.64, 0.08, 0.89, 0.14],
  lift: [256, 3.12, 0.28, 0.4, 0.17],
  ramp: [1550, 0.79, 0.075, 0.75, 0.14],
  tilt: [124, 0.32, 0.72, 0.06, 0.34],
} as const satisfies Record<string, Impulse>

function strike(ctx: AudioContext, [hz, end, seconds, noise, gain]: Impulse) {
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

// Parsing a project on the first key press can stall the plunger. Prepare
// the shared graph while artwork loads, leaving transport and output silent.
function createCabinet(score: string, onBar?: (bar: number) => void) {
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
    console.warn('Voltaflora playback requires HTTPS or localhost.')
  }
  return { ctx, output, rig }
}

export class CabinetAudio {
  private prepared?: ReturnType<typeof createCabinet>
  protected ctx?: AudioContext
  private output?: GainNode
  protected rig?: Rig
  private buffers = new Map<string, AudioBuffer>()
  protected onBar?: (bar: number) => void
  private paused = false
  private muted = false

  constructor(
    private readonly score: string,
    protected section: string,
    private readonly impacts: Record<string, Impulse> = mechanicalImpacts,
  ) {}

  protected get silent() {
    return this.muted || this.paused
  }

  prepare() {
    if (!window.AudioContext || this.prepared || this.ctx) return
    try {
      this.prepared = createCabinet(this.score, this.onBar)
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
    const { ctx, output, rig } = this.prepared ?? createCabinet(this.score, this.onBar)
    this.prepared = undefined
    this.ctx = ctx
    this.output = output
    this.setLevel()
    const started = ctx.resume()
    for (const [name, params] of Object.entries(this.impacts))
      this.buffers.set(name, strike(ctx, params))
    await started
    if (!rig) return
    // Voltaflora 40 flattens the initial song into notes on startup. Load
    // the Bench sequence once the worklet is live to retain the pattern
    // banks for in-place changes. A late unlock goes straight to live play.
    await rig.play({ fade: 0.12 })
    rig.state(this.section)
    this.rig = rig
  }

  private setLevel() {
    if (!this.output || !this.ctx) return
    this.output.gain.setTargetAtTime(this.silent ? 0 : 0.84, this.ctx.currentTime, 0.008)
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

  protected impact(cue: string, force: number, pan: number) {
    const buffer = this.buffers.get(cue)
    if (!buffer || !this.ctx || !this.output || this.silent) return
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

  dispose() {
    this.muted = true
    this.setLevel()
    this.rig?.dispose()
    this.rig = undefined
    this.buffers.clear()
    const ctx = this.ctx ?? this.prepared?.ctx
    this.prepared?.rig?.dispose()
    this.ctx = undefined
    this.output = undefined
    this.prepared = undefined
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
  }
}

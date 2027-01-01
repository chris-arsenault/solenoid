// Decoupled pinball testing, 3D spatial clearance, plunge exit dwell,
// contiguous shot-window, and reactive playtest telemetry harness.
// Operates on any programmatic machine through a minimal adapter interface,
// with zero coupling to how a table constructs its geometry or rules.

import type { PhysicsWorld3D } from './physics3d'
import type { OverlapPair3D, SphereSweepHit3D, Vec3, World3D } from './world3d'

export interface PinballControlState {
  left?: boolean
  right?: boolean
}

export interface PinballBallSnapshot {
  id?: string | number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  captured?: boolean
}

export interface PinballMachineAdapter {
  readonly world?: World3D
  readonly physics?: PhysicsWorld3D
  step(dt: number, controls?: PinballControlState): void
  balls(): readonly PinballBallSnapshot[]
  launch?(power: number): void
  readyToLaunch?(): boolean
  nudge?(dx: number, dy: number): void
}

export interface QuantileSummary {
  count: number
  min: number
  p50: number
  p90: number
  p95: number
  p99: number
  max: number
  mean: number
}

export function summarizeQuantiles(values: readonly number[]): QuantileSummary {
  if (values.length === 0) {
    return { count: 0, min: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0, mean: 0 }
  }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (q: number) => {
    const pos = Math.min(sorted.length - 1, Math.max(0, (sorted.length - 1) * q))
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    const f = pos - lo
    return sorted[lo] * (1 - f) + sorted[hi] * f
  }
  const sum = sorted.reduce((acc, v) => acc + v, 0)
  return {
    count: sorted.length,
    min: sorted[0],
    p50: at(0.5),
    p90: at(0.9),
    p95: at(0.95),
    p99: at(0.99),
    max: sorted[sorted.length - 1],
    mean: sum / sorted.length,
  }
}

// ─── 1. 3D Spatial & Passage Clearance Audit ─────────────────────────────────

export interface BallPassageSpec3D {
  name: string
  waypoints: readonly Vec3[]
  radius?: number
}

export interface BallPassageResult3D {
  name: string
  clear: boolean
  minClearanceMm: number
  blockingHit: SphereSweepHit3D | null
  segmentIndex: number
}

export interface SpatialAuditOptions3D {
  physics?: PhysicsWorld3D
  jointSamples?: number
  overlapToleranceMm?: number
  ignorePair?: (aId: string, bId: string) => boolean
  passages?: readonly BallPassageSpec3D[]
  defaultBallRadius?: number
}

export interface SpatialAuditReport3D {
  staticOverlaps: OverlapPair3D[]
  sweptJointOverlaps: OverlapPair3D[]
  passageResults: BallPassageResult3D[]
}

export function auditSpatial3D(
  world: World3D,
  options: SpatialAuditOptions3D = {},
): SpatialAuditReport3D {
  const tolerance = options.overlapToleranceMm ?? 0.4
  const ignorePair = options.ignorePair
    ? (a: { id: string }, b: { id: string }) => options.ignorePair!(a.id, b.id)
    : undefined

  const staticOverlaps = world.findOverlaps3D({ tolerance, ignorePair })
  const rawSwept = options.physics
    ? options.physics.auditSweptJointOverlaps3D(options.jointSamples ?? 6, tolerance)
    : []
  const sweptJointOverlaps = ignorePair
    ? rawSwept.filter((ov) => !ignorePair(ov.objectA, ov.objectB) && !ignorePair(ov.objectB, ov.objectA))
    : rawSwept

  const passageResults: BallPassageResult3D[] = []
  const defaultR = options.defaultBallRadius ?? 13.5

  for (const spec of options.passages ?? []) {
    const r = spec.radius ?? defaultR
    let minClearance = Infinity
    let blockingHit: SphereSweepHit3D | null = null
    let blockedSeg = -1

    for (let i = 0; i + 1 < spec.waypoints.length; i++) {
      const res = world.sweepSphere3D(r, spec.waypoints[i], spec.waypoints[i + 1])
      if (res.minClearance < minClearance) minClearance = res.minClearance
      if (res.hit && !blockingHit) {
        blockingHit = res.hit
        blockedSeg = i
      }
    }

    passageResults.push({
      name: spec.name,
      clear: blockingHit === null,
      minClearanceMm: minClearance,
      blockingHit,
      segmentIndex: blockedSeg,
    })
  }

  return { staticOverlaps, sweptJointOverlaps, passageResults }
}

// ─── 2. Plunge & Upper-Playfield Dwell Distribution Profiler ─────────────────

export interface PlungeDwellOptions {
  /** Number of plunge power settings to sweep (default 60) */
  samples?: number
  minPower?: number
  maxPower?: number
  /** Y coordinate threshold marking exit from upper playfield into mid/lower deck */
  exitY: number
  /** Optional X threshold below which the ball has left a right-side shooter lane */
  shooterExitX?: number
  /** Maximum simulation duration per plunge in seconds (default 45s — catches 30-60s upper traps) */
  maxSeconds?: number
  stepDt?: number
  stallSpeedMmPerSec?: number
  stallSeconds?: number
}

export interface PlungeSampleRecord {
  power: number
  escapedShooter: boolean
  exitedUpper: boolean
  dwellSeconds: number
  stalled: boolean
  minYReached: number
}

export interface PlungeDwellReport {
  samples: PlungeSampleRecord[]
  escapedShooterCount: number
  exitedUpperCount: number
  stallCount: number
  dwellQuantiles: QuantileSummary
  worstSample: PlungeSampleRecord | null
}

export function profilePlungeExitDwell<M extends PinballMachineAdapter>(
  createMachine: () => M,
  options: PlungeDwellOptions,
): PlungeDwellReport {
  const count = Math.max(1, options.samples ?? 60)
  const minP = options.minPower ?? 0.2
  const maxP = options.maxPower ?? 1.0
  const maxSeconds = options.maxSeconds ?? 45
  const dt = options.stepDt ?? 1 / 120
  const stallSpeed = options.stallSpeedMmPerSec ?? 10
  const stallLimit = options.stallSeconds ?? 2.5

  const records: PlungeSampleRecord[] = []
  let escapedShooterCount = 0
  let exitedUpperCount = 0
  let stallCount = 0

  for (let i = 0; i < count; i++) {
    const power = count === 1 ? maxP : minP + ((maxP - minP) * i) / (count - 1)
    const machine = createMachine()
    machine.launch?.(power)

    let elapsed = 0
    let escapedShooter = options.shooterExitX === undefined
    let exitedUpper = false
    let dwellSeconds = maxSeconds
    let lowSpeedTimer = 0
    let stalled = false
    let minYReached = Infinity

    while (elapsed < maxSeconds) {
      machine.step(dt, { left: false, right: false })
      elapsed += dt
      const balls = machine.balls()
      if (balls.length === 0) {
        // Ball drained past lower deck
        if (escapedShooter && !exitedUpper) {
          exitedUpper = true
          dwellSeconds = elapsed
        }
        break
      }

      const b = balls[0]
      if (b.y < minYReached) minYReached = b.y

      if (!escapedShooter && options.shooterExitX !== undefined && b.x < options.shooterExitX) {
        escapedShooter = true
      }

      if (escapedShooter && b.y >= options.exitY) {
        exitedUpper = true
        dwellSeconds = elapsed
        break
      }

      if (!b.captured) {
        const spd = Math.hypot(b.vx, b.vy, b.vz)
        if (spd < stallSpeed) {
          lowSpeedTimer += dt
          if (lowSpeedTimer >= stallLimit) {
            stalled = true
            break
          }
        } else {
          lowSpeedTimer = 0
        }
      }
    }

    if (escapedShooter) escapedShooterCount++
    if (exitedUpper) exitedUpperCount++
    if (stalled) stallCount++

    records.push({
      power,
      escapedShooter,
      exitedUpper,
      dwellSeconds,
      stalled,
      minYReached,
    })
  }

  const exitingDwells = records.map((r) => r.dwellSeconds)
  let worstSample: PlungeSampleRecord | null = null
  for (const r of records) {
    if (!worstSample || r.dwellSeconds > worstSample.dwellSeconds) {
      worstSample = r
    }
  }

  return {
    samples: records,
    escapedShooterCount,
    exitedUpperCount,
    stallCount,
    dwellQuantiles: summarizeQuantiles(exitingDwells),
    worstSample,
  }
}

// ─── 3. Contiguous Shot Timing-Window Profiler ───────────────────────────────

export interface ShotWindowScenario<M extends PinballMachineAdapter> {
  name: string
  side: 'left' | 'right' | 'both'
  /** Place or feed a ball into the desired approach state before timing begins */
  prepare: (machine: M) => void
  /** Return true once the target shot/trigger/ramp has been achieved */
  didHit: (machine: M) => boolean
  /** Range of flip delays [startMs, endMs] to sweep (default [0, 320]) */
  delayRangeMs?: readonly [number, number]
  /** Sweep resolution in milliseconds (default 2 ms) */
  stepMs?: number
  /** Duration to hold flipper energized in milliseconds (default 110 ms) */
  holdMs?: number
  /** Post-flip flight window in seconds to observe target arrival (default 1.6 s) */
  followThroughSeconds?: number
}

export interface ShotWindowResult {
  name: string
  hitDelaysMs: number[]
  maxContiguousWindowMs: number
  bestWindowRangeMs: [number, number] | null
}

export function profileShotWindows<M extends PinballMachineAdapter>(
  createMachine: () => M,
  scenarios: readonly ShotWindowScenario<M>[],
): ShotWindowResult[] {
  const results: ShotWindowResult[] = []

  for (const sc of scenarios) {
    const [startMs, endMs] = sc.delayRangeMs ?? [0, 320]
    const stepMs = Math.max(1, sc.stepMs ?? 2)
    const holdMs = sc.holdMs ?? 110
    const flightSec = sc.followThroughSeconds ?? 1.6
    const hitDelaysMs: number[] = []

    const activeControls: PinballControlState = {
      left: sc.side === 'left' || sc.side === 'both',
      right: sc.side === 'right' || sc.side === 'both',
    }

    for (let delayMs = startMs; delayMs <= endMs; delayMs += stepMs) {
      const machine = createMachine()
      sc.prepare(machine)

      // 1. Wait `delayMs` in 1ms / 2ms increments before energizing flipper
      let waitedMs = 0
      let hit = false
      while (waitedMs < delayMs) {
        const chunkMs = Math.min(2, delayMs - waitedMs)
        machine.step(chunkMs / 1000, { left: false, right: false })
        waitedMs += chunkMs
        if (sc.didHit(machine)) {
          hit = true
          break
        }
      }

      // 2. Energize flipper for `holdMs`
      let heldMs = 0
      while (!hit && heldMs < holdMs) {
        const chunkMs = Math.min(2, holdMs - heldMs)
        machine.step(chunkMs / 1000, activeControls)
        heldMs += chunkMs
        if (sc.didHit(machine)) {
          hit = true
          break
        }
      }

      // 3. Follow-through flight
      let postSec = 0
      const postDt = 1 / 120
      while (!hit && postSec < flightSec) {
        machine.step(postDt, { left: false, right: false })
        postSec += postDt
        if (sc.didHit(machine)) {
          hit = true
          break
        }
      }

      if (hit) hitDelaysMs.push(delayMs)
    }

    // Compute widest contiguous timing window
    let bestSpan = 0
    let bestRange: [number, number] | null = null
    if (hitDelaysMs.length > 0) {
      let runStart = hitDelaysMs[0]
      let runPrev = hitDelaysMs[0]
      for (let i = 1; i <= hitDelaysMs.length; i++) {
        const curr = hitDelaysMs[i]
        if (curr !== undefined && curr - runPrev <= stepMs + 1e-6) {
          runPrev = curr
        } else {
          const span = runPrev - runStart + stepMs
          if (span > bestSpan) {
            bestSpan = span
            bestRange = [runStart, runPrev]
          }
          if (curr !== undefined) {
            runStart = curr
            runPrev = curr
          }
        }
      }
    }

    results.push({
      name: sc.name,
      hitDelaysMs,
      maxContiguousWindowMs: bestSpan,
      bestWindowRangeMs: bestRange,
    })
  }

  return results
}

// ─── 4. Reactive Playtest Bot & Passive Tilt Drain Verification ──────────────

export interface FlipperReachZone3D {
  side: 'left' | 'right'
  minX: number
  maxX: number
  minY: number
  maxY: number
  maxZ?: number
}

export interface ReactiveBotOptions {
  flipperZones: readonly FlipperReachZone3D[]
  durationSeconds?: number
  stepDt?: number
  flipHoldSeconds?: number
  flipCooldownSeconds?: number
  launchPowers?: readonly number[]
  stallSpeedMmPerSec?: number
  stallSeconds?: number
}

export interface ReactiveBotReport {
  simulatedSeconds: number
  launches: number
  flipsTriggered: number
  batContacts: number
  contactsPerMinute: number
  interContactGapSeconds: QuantileSummary
  stallsDetected: number
}

export function runReactiveBotSession<M extends PinballMachineAdapter>(
  createMachine: () => M,
  options: ReactiveBotOptions,
): ReactiveBotReport {
  const machine = createMachine()
  const duration = options.durationSeconds ?? 60
  const dt = options.stepDt ?? 1 / 120
  const holdDur = options.flipHoldSeconds ?? 0.11
  const cooldownDur = options.flipCooldownSeconds ?? 0.14
  const powers = options.launchPowers ?? [0.92, 0.78, 0.98, 0.85, 0.68]
  const stallSpeed = options.stallSpeedMmPerSec ?? 10
  const stallLimit = options.stallSeconds ?? 3.0

  let time = 0
  let launches = 0
  let flipsTriggered = 0
  let batContacts = 0
  let lastContactTime = 0
  const interContactGaps: number[] = []

  let leftHold = 0
  let rightHold = 0
  let leftCooldown = 0
  let rightCooldown = 0
  let leftContactLatched = false
  let rightContactLatched = false
  let stallTimer = 0
  let stallsDetected = 0

  while (time < duration) {
    if (machine.readyToLaunch?.()) {
      const p = powers[launches % powers.length]
      machine.launch?.(p)
      launches++
      lastContactTime = time
    }

    const balls = machine.balls()
    let wantLeft = false
    let wantRight = false

    for (const b of balls) {
      if (b.captured) continue
      for (const z of options.flipperZones) {
        if (
          b.x >= z.minX &&
          b.x <= z.maxX &&
          b.y >= z.minY &&
          b.y <= z.maxY &&
          b.z <= (z.maxZ ?? 42)
        ) {
          if (z.side === 'left') wantLeft = true
          else wantRight = true
        }
      }
    }

    if (wantLeft && leftHold <= 0 && leftCooldown <= 0) {
      leftHold = holdDur
      leftCooldown = holdDur + cooldownDur
      leftContactLatched = false
      flipsTriggered++
    }
    if (wantRight && rightHold <= 0 && rightCooldown <= 0) {
      rightHold = holdDur
      rightCooldown = holdDur + cooldownDur
      rightContactLatched = false
      flipsTriggered++
    }

    const leftActive = leftHold > 0
    const rightActive = rightHold > 0

    // Snapshot pre-step vy to detect crisp upward bat strikes
    const prevVyByIdx = balls.map((b) => b.vy)
    machine.step(dt, { left: leftActive, right: rightActive })
    time += dt

    leftHold = Math.max(0, leftHold - dt)
    rightHold = Math.max(0, rightHold - dt)
    leftCooldown = Math.max(0, leftCooldown - dt)
    rightCooldown = Math.max(0, rightCooldown - dt)

    const nextBalls = machine.balls()
    for (let i = 0; i < nextBalls.length; i++) {
      const b = nextBalls[i]
      const prevVy = prevVyByIdx[i] ?? 0
      if (b.vy < -220 && prevVy - b.vy > 260) {
        for (const z of options.flipperZones) {
          if (
            b.x >= z.minX - 18 &&
            b.x <= z.maxX + 18 &&
            b.y >= z.minY - 28 &&
            b.y <= z.maxY + 24 &&
            b.z <= (z.maxZ ?? 42) + 12
          ) {
            if (z.side === 'left' && leftActive && !leftContactLatched) {
              leftContactLatched = true
              batContacts++
              interContactGaps.push(time - lastContactTime)
              lastContactTime = time
            } else if (z.side === 'right' && rightActive && !rightContactLatched) {
              rightContactLatched = true
              batContacts++
              interContactGaps.push(time - lastContactTime)
              lastContactTime = time
            }
          }
        }
      }
    }

    // Stall check across free balls when not waiting to launch
    if (nextBalls.length > 0 && !machine.readyToLaunch?.()) {
      const anyMovingOrCaptured = nextBalls.some(
        (b) => b.captured || Math.hypot(b.vx, b.vy, b.vz) >= stallSpeed,
      )
      if (!anyMovingOrCaptured) {
        stallTimer += dt
        if (stallTimer >= stallLimit) {
          stallsDetected++
          stallTimer = 0
          machine.nudge?.(65, -45)
        }
      } else {
        stallTimer = 0
      }
    } else {
      stallTimer = 0
    }
  }

  return {
    simulatedSeconds: time,
    launches,
    flipsTriggered,
    batContacts,
    contactsPerMinute: duration > 0 ? (batContacts * 60) / duration : 0,
    interContactGapSeconds: summarizeQuantiles(interContactGaps),
    stallsDetected,
  }
}

export interface PassiveDrainResult {
  clearedAll: boolean
  elapsedSeconds: number
  remainingBalls: PinballBallSnapshot[]
}

export function verifyPassiveTiltDrain<M extends PinballMachineAdapter>(
  createMachine: () => M,
  setup: (machine: M) => void,
  options: { maxSeconds?: number; drainY?: number; stepDt?: number } = {},
): PassiveDrainResult {
  const machine = createMachine()
  setup(machine)
  const maxSeconds = options.maxSeconds ?? 25
  const dt = options.stepDt ?? 1 / 120
  let elapsed = 0

  while (elapsed < maxSeconds) {
    machine.step(dt, { left: false, right: false })
    elapsed += dt
    const active = machine
      .balls()
      .filter((b) => !b.captured && (options.drainY === undefined || b.y < options.drainY))
    if (active.length === 0) {
      return { clearedAll: true, elapsedSeconds: elapsed, remainingBalls: [] }
    }
  }

  const remaining = machine
    .balls()
    .filter((b) => !b.captured && (options.drainY === undefined || b.y < options.drainY))
  return {
    clearedAll: remaining.length === 0,
    elapsedSeconds: elapsed,
    remainingBalls: remaining,
  }
}

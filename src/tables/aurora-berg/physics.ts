import { clamp, collide, contact, edge, R, type Sphere } from '../../engine/contact'
import { batContact, driveBat, makeBat } from '../../engine/flipper'
import { Bumper, CenterPost, kickSling, Spinner } from '../../engine/mechanisms'
import { spinBall, type Orientation } from '../../engine/orientation'
import { Plunger } from '../../engine/plunger'
import { railIndex } from '../../engine/rails'
import type { Hit } from './events'
import { bridgeRamp, rampContact, type RampState } from './ramps'
import {
  abyssGate,
  captiveChannel,
  center,
  centerPost,
  chuteRollovers,
  deck,
  glass,
  inlanes,
  lanes,
  length,
  outlanes,
  pivots,
  pops,
  resonator,
  shooter,
  spinners as spinnerSpecs,
  walls,
} from './table'

// ZERO MAGNETS: no driveMagnet or seat calls anywhere on Aurora Berg.
type Route = 'launch' | 'plunge' | null

export interface Ball extends Sphere, RampState {
  id: number
  orientation?: Orientation
  waiting: boolean
  auto: boolean
  lockedSlot: number // -1 = free, 0 or 1 = held physically by gravity lock bar
  route: Route
  kick: number
  noise: number
  switchTime: number
  batTime: number
  reboundTime: number
  obeliskTime: number
  abyssEntered: boolean
  chuteCooldown: number
}

export interface CaptiveBall extends Sphere {
  orientation?: Orientation
  targetCooldown: number
}

const pan = (x: number) => clamp((x - center) / center, -1, 1)

// Elevated bridge sections lower underlying clear playfield guards so
// bridge balls fly cleanly over the Omega Obelisk and upper-right walls.
const overhead = bridgeRamp.all.filter((s) => s.z >= 26)
const railsAt = railIndex(walls, length, glass, overhead)

function makeBall(id: number, auto: boolean): Ball {
  return {
    id,
    x: shooter.x,
    y: shooter.y,
    z: R,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    bridgeStage: -1,
    waiting: true,
    auto,
    lockedSlot: -1,
    route: null,
    kick: 0,
    noise: 0,
    switchTime: 0,
    batTime: 0,
    reboundTime: 0,
    obeliskTime: 0,
    abyssEntered: false,
    chuteCooldown: 0,
  }
}

function makeCaptiveBall(): CaptiveBall {
  return {
    x: captiveChannel.start.x,
    y: captiveChannel.start.y,
    z: R,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    targetCooldown: 0,
  }
}

function inLockAlley(b: Sphere) {
  return b.x > 134 && b.x < 190 && b.y > 220 && b.y < 312 && b.z < 33
}

function inLockExitZone(b: Sphere) {
  return b.x > 126 && b.x < 198 && b.y > 218 && b.y < 352 && b.z < 33
}

export class Physics {
  balls: Ball[] = []
  captive: CaptiveBall = makeCaptiveBall()
  readonly plunger = new Plunger(shooter.y)
  flippers = pivots.map(makeBat)
  readonly post = new CenterPost(centerPost)
  readonly spinners = [new Spinner(), new Spinner()]
  drops = [false, false, false, false, false, false]
  acceptLock = true
  lockGateOpen = false
  kickbacks: [boolean, boolean] = [false, false]
  pressureTurbulence = false

  private readonly bumpers = pops.map((ring) => new Bumper(ring))
  private readonly resonatorBumper = new Bumper(resonator)
  private readonly spinnerBall = [-1, -1]
  private dark = false
  private queued: boolean[] = []
  private nextId = 1
  private stepping = false
  private pendingReset: [boolean, boolean] = [false, false]
  private lockCooldown = 0

  constructor(public readonly hit: Hit) {}

  get disabled() {
    return this.dark
  }
  set disabled(value: boolean) {
    this.dark = value
    if (!value) return
    this.cancelServes()
  }

  get ready() {
    return !this.plunger.travel && this.balls.some((b) => b.waiting && !b.auto)
  }

  get locked() {
    return this.balls.reduce((n, b) => n + Number(b.lockedSlot >= 0), 0)
  }

  get pending() {
    return this.queued.length
  }

  get live() {
    return this.pending + this.balls.length - this.locked
  }

  private shooterBusy() {
    return this.balls.some((b) => (b.x > 600 && b.y > 195 && b.z < 33) || b.route === 'launch')
  }

  serve(auto = false) {
    if (this.disabled || this.pending + this.balls.length >= 3) return false
    if (this.stepping || this.pending || this.shooterBusy()) this.queued.push(auto)
    else this.balls.push(makeBall(this.nextId++, auto))
    return true
  }

  cancelServes() {
    this.queued.length = 0
  }

  plunge(power: number) {
    if (this.ready && !this.disabled) this.plunger.release(power)
  }

  nudge(dir: number) {
    if (this.disabled) return
    for (const b of this.balls) {
      if (b.waiting) continue
      b.vx += dir * 315
      b.vy -= dir ? 90 : 360
    }
    this.captive.vx += dir * 160
    this.captive.vy -= dir ? 45 : 180
  }

  resetDrops(bank: 0 | 1) {
    this.pendingReset[bank] = true
    this.tryResetDrops()
  }

  private tryResetDrops() {
    if (this.pendingReset[0]) {
      const blocked =
        this.lockGateOpen ||
        this.balls.some(
          (b) =>
            (b.lockedSlot < 0 && inLockExitZone(b)) ||
            (b.x > 124 && b.x < 200 && Math.abs(b.y - 335) < 22 && b.z < 33),
        )
      if (!blocked) {
        this.drops[0] = this.drops[1] = this.drops[2] = false
        this.pendingReset[0] = false
      }
    }
    if (this.pendingReset[1]) {
      const blocked = this.balls.some(
        (b) => b.x > 432 && b.x < 516 && b.y > 668 && b.y < 744 && b.z < 33,
      )
      if (!blocked) {
        this.drops[3] = this.drops[4] = this.drops[5] = false
        this.pendingReset[1] = false
      }
    }
  }

  // Open the physical gravity retainer bar (zero magnets) so locked balls roll
  // naturally down and out of the Snowdrift Lock Alley under deck gravity.
  releaseLock() {
    this.lockGateOpen = true
    this.lockCooldown = 0.5
    let releasedAny = false
    for (const b of this.balls) {
      if (b.lockedSlot < 0) continue
      const slot = b.lockedSlot
      b.lockedSlot = -1
      // Gentle mechanical release-bar tap if resting so steel rolls briskly out.
      if (b.vy < 320) b.vy = 320
      this.hit('release', slot, 1, pan(b.x), b.id)
      releasedAny = true
    }
    if (releasedAny) this.hit('gate', 2, 0.85, pan(162), -1)
  }

  step(dt: number, left: boolean, right: boolean) {
    if (this.pending && !this.shooterBusy()) {
      this.balls.push(makeBall(this.nextId++, this.queued.shift()!))
    }
    this.stepping = true

    if (this.lockCooldown > 0) this.lockCooldown = Math.max(0, this.lockCooldown - dt)
    for (const bumper of this.bumpers) bumper.step(dt)
    this.resonatorBumper.step(dt)
    this.post.step(dt, this.balls)

    for (let i = 0; i < this.spinners.length; i++) {
      const turn = this.spinners[i].step(dt)
      if (turn && !this.disabled) {
        this.hit('spinner', i, turn, pan(spinnerSpecs[i].x), this.spinnerBall[i])
      }
    }

    // Close the mechanical gravity lock gate once all releasing balls clear the alley.
    if (this.lockGateOpen && this.lockCooldown <= 0 && !this.balls.some(inLockExitZone)) {
      this.lockGateOpen = false
    }

    if (this.pendingReset[0] || this.pendingReset[1]) this.tryResetDrops()

    this.driveBats(dt, left, right)
    this.plunger.step(dt)

    // Step the physical captive steel ball every tick (never drains).
    this.stepCaptive(dt)

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]
      if (b.waiting) {
        const speed = this.plunger.strike(b)
        if (speed) {
          b.waiting = false
          b.route = 'launch'
          this.hit('launch', 0, clamp(speed / 2400), 1, b.id)
        } else if (
          !this.plunger.travel &&
          (b.auto || this.disabled) &&
          !this.balls.some((o) => o !== b && o.z < 33 && (o.x > 596 || o.y < 140))
        ) {
          this.plunger.release(1)
        }
        continue
      }

      this.move(b, dt)
      spinBall(b, dt)

      if (b.y > 1175) {
        this.balls.splice(i, 1)
        this.hit('drain', 0, 1, pan(b.x), b.id)
        continue
      }

      // Live steel vs. real physical captive steel ball momentum transfer!
      if (b.z < 32.5) {
        collide(b, this.captive, false, false)
      }

      // Live steel vs. live steel (including locked balls physically resting in alley).
      for (let j = i + 1; j < this.balls.length; j++) {
        if (!this.balls[j].waiting) collide(b, this.balls[j], false, false)
      }
    }

    this.stepping = false
  }

  private driveBats(dt: number, left: boolean, right: boolean) {
    for (let i = 0; i < this.flippers.length; i++) {
      const f = this.flippers[i]
      const p = pivots[i]
      const on = !this.disabled && (p.button === 'left' ? left : right)
      if (on && !f.energized) this.hit('flip', i, 0.75, pan(f.x), -1)
      driveBat(f, p, on, dt)
    }
  }

  private stepCaptive(dt: number) {
    const c = this.captive
    if (c.targetCooldown > 0) c.targetCooldown = Math.max(0, c.targetCooldown - dt)
    deck.advance(c, dt)

    // Channel side rails & top end-stop target.
    edge(c, captiveChannel.leftWall.x, captiveChannel.leftWall.y, captiveChannel.leftWall.x2, captiveChannel.leftWall.y2, 3, 0.42, 0.1)
    edge(c, captiveChannel.rightWall.x, captiveChannel.rightWall.y, captiveChannel.rightWall.x2, captiveChannel.rightWall.y2, 3, 0.42, 0.1)

    const uphillSpeed = c.vx * captiveChannel.tx + c.vy * captiveChannel.ty
    const stopHit = edge(
      c,
      captiveChannel.topStop.x,
      captiveChannel.topStop.y,
      captiveChannel.topStop.x2,
      captiveChannel.topStop.y2,
      3,
      0.88,
      0.12,
    )

    const distToTarget = Math.hypot(c.x - captiveChannel.target.x, c.y - captiveChannel.target.y)
    if (
      !this.disabled &&
      c.targetCooldown <= 0 &&
      distToTarget < 18 &&
      (stopHit > 120 || uphillSpeed > 180)
    ) {
      c.targetCooldown = 0.16
      // Crisp mechanical rebound off the Forge Core impact plate.
      const rebound = Math.max(360, stopHit * 0.35)
      c.vx -= captiveChannel.tx * rebound
      c.vy -= captiveChannel.ty * rebound
      this.hit('captive', 0, clamp(Math.max(stopHit, uphillSpeed) / 1400), pan(c.x), -1)
    }

    // Two pinched retainer posts at the bottom mouth (23.5 mm clear gap < 27 mm ball).
    for (const post of captiveChannel.posts) {
      const dx = c.x - post.x
      const dy = c.y - post.y
      const d = Math.hypot(dx, dy)
      if (d > 0 && d < R + post.r) {
        contact(c, dx / d, dy / d, 0, R + post.r - d, 0.45, 0.12)
      }
    }

    // Safety invariant: keep captive ball strictly inside its forged channel (never escapes/drains).
    const relX = c.x - captiveChannel.start.x
    const relY = c.y - captiveChannel.start.y
    const along = relX * captiveChannel.tx + relY * captiveChannel.ty
    const across = relX * captiveChannel.nx + relY * captiveChannel.ny
    const maxAlong = Math.hypot(
      captiveChannel.end.x - captiveChannel.start.x,
      captiveChannel.end.y - captiveChannel.start.y,
    )
    if (along < -2 || along > maxAlong + 2 || Math.abs(across) > 5) {
      const clampedAlong = clamp(along, 0, maxAlong)
      const clampedAcross = clamp(across, -2, 2)
      c.x = captiveChannel.start.x + clampedAlong * captiveChannel.tx + clampedAcross * captiveChannel.nx
      c.y = captiveChannel.start.y + clampedAlong * captiveChannel.ty + clampedAcross * captiveChannel.ny
      c.vx *= 0.3
      c.vy *= 0.3
    }

    spinBall(c, dt)
  }

  private move(b: Ball, dt: number) {
    const x = b.x
    const y = b.y
    const z = b.z
    b.kick -= dt
    b.noise -= dt
    b.switchTime -= dt
    b.batTime -= dt
    b.reboundTime -= dt
    b.obeliskTime -= dt
    b.chuteCooldown -= dt

    deck.advance(b, dt)
    rampContact(b, x, y, z, dt, this)
    this.playfieldContacts(b)
    if (b.z >= 32.5) return

    // Shooter lane rollback settling against the flat plunger tip.
    if (b.x > 602 && b.y >= shooter.y) {
      this.plunger.strike(b)
      if (
        !this.plunger.travel &&
        Math.abs(this.plunger.velocity) < 8 &&
        Math.hypot(b.vx, b.vy, b.vz) < 8 &&
        Math.hypot(b.wx, b.wy) < 20
      ) {
        b.auto ||= this.disabled || b.route !== 'launch'
        b.route = null
        b.waiting = true
        this.plunger.velocity = 0
        b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0
      }
      return
    }

    this.switches(b, x, y)
  }

  private canEnterLock(b: Ball) {
    return (
      !this.disabled &&
      this.acceptLock &&
      !this.lockGateOpen &&
      this.lockCooldown <= 0 &&
      b.lockedSlot < 0 &&
      this.drops[0] &&
      this.drops[1] &&
      this.drops[2] &&
      this.locked < 2
    )
  }

  private switches(b: Ball, prevX: number, prevY: number) {
    const p = pan(b.x)

    // Shooter exit gate cleared.
    if (b.route === 'launch' && b.x <= 592) {
      b.route = 'plunge'
      this.hit('entry', 0, 1, p, b.id)
    }

    // Soft plunge drop directly onto Upper-Right Terrace Flipper.
    if (b.route === 'plunge' && prevY < 340 && b.y >= 340 && b.x > 410 && b.x < 548) {
      b.route = null
      this.hit('upper', 0, 1, p, b.id)
    }

    // Top I-C-E rollover lanes (x = 244, 304, 364, y = 108).
    if (prevY < 108 && b.y >= 108) {
      const i = lanes.findIndex((l) => Math.abs(l.x - b.x) < 28)
      if (i >= 0) {
        b.route = null
        this.hit('lane', i, 0.7, p, b.id)
      }
    }

    if (prevY < 460 && b.y >= 460 && b.x < 598) {
      b.route = null
    }

    // Mechanical Gravity Lock Alley sensors (behind Snowdrift Multiplier Drops).
    // Slot 0 sits above the upper pawl (y < 264); Slot 1 sits above the lower bar (y < 306).
    if (this.canEnterLock(b) && inLockAlley(b)) {
      const slot0Taken = this.balls.some((o) => o.lockedSlot === 0)
      const slot1Taken = this.balls.some((o) => o.lockedSlot === 1)
      if (!slot0Taken && b.y < 264) {
        b.lockedSlot = 0
        this.hit('lock', 0, 1, p, b.id)
      } else if (slot0Taken && !slot1Taken && b.y < 306 && b.y > 268) {
        b.lockedSlot = 1
        this.hit('lock', 1, 1, p, b.id)
      }
    }

    // Upper-Left 5-Step Abyssal Pressure Chute (fast 1-way pass-through lane, zero hold).
    if (b.x < 72) {
      if (prevY >= 380 && b.y < 380 && b.vy < -120) {
        b.abyssEntered = true
      }
      if (b.abyssEntered && prevY >= 242 && b.y < 242 && !this.disabled) {
        b.abyssEntered = false
        this.hit('abyssChute', 0, 1, p, b.id)
      }
      if (b.y > 445) b.abyssEntered = false
    } else if (b.x > 110) {
      b.abyssEntered = false
    }

    // Right 6-Light Heat-Vein Chute sequential rollovers (x = 550..598, uphill crossings).
    if (b.x > 548 && b.x < 600 && !this.disabled && b.chuteCooldown <= 0) {
      for (let i = 0; i < chuteRollovers.length; i++) {
        const cy = chuteRollovers[i].y
        if (prevY >= cy && b.y < cy) {
          b.chuteCooldown = 0.015
          this.hit('chute', i, 0.85, p, b.id)
          break
        }
      }
    }

    // Dual Spinners: 0 West Harp Spinner (36, 720), 1 East Vent Spinner (573, 730).
    for (let i = 0; i < spinnerSpecs.length; i++) {
      const s = spinnerSpecs[i]
      if (b.x < s.x1 - 4 || b.x > s.x2 + 4) continue
      const before = prevY - s.y + (prevX - s.x) * s.slope
      const after = b.y - s.y + (b.x - s.x) * s.slope
      if (before < 0 !== after < 0) {
        this.spinners[i].strike(b, s.slope)
        this.spinnerBall[i] = b.id
      }
    }

    // Dual Inlanes & Dual Outlanes (y = 925).
    if (prevY < 925 && b.y >= 925 && !this.disabled) {
      for (const i of [0, 1] as const) {
        if (Math.abs(b.x - inlanes[i].x) < 22) this.hit('inlane', i, 0.65, p, b.id)
        if (Math.abs(b.x - outlanes[i].x) < 22) this.hit('outlane', i, 0.7, p, b.id)
      }
    }

    // Dual Outlane Kickbacks (Spire Ward Left, Shelf Bypass Right).
    if (!this.disabled && prevY < 962 && b.y >= 962) {
      if (this.kickbacks[0] && b.x < 88) {
        this.kickbacks[0] = false
        b.vx = -310
        b.vy = -2450
        this.hit('kickback', 0, 1, p, b.id)
      } else if (this.kickbacks[1] && b.x > 520 && b.x < 596) {
        this.kickbacks[1] = false
        b.vx = 380
        b.vy = -2450
        this.hit('kickback', 1, 1, p, b.id)
      }
    }
  }

  private playfieldContacts(b: Ball) {
    const p = pan(b.x)

    for (const w of railsAt(b.y)) {
      if (
        b.x < Math.min(w.x, w.x2) - 22 ||
        b.x > Math.max(w.x, w.x2) + 22 ||
        b.y < Math.min(w.y, w.y2) - 22 ||
        b.y > Math.max(w.y, w.y2) + 22
      ) {
        continue
      }
      const { kind, index } = w

      // Dropped targets are recessed below the playfield.
      if (kind === 'drop' && this.drops[index]) continue

      // Gate 0: one-way shooter exit gate (open while launching).
      if (kind === 'gate' && index === 0 && b.route === 'launch') continue

      // Gate 2: plunge-only stop gate at left edge of I-C-E lanes (open during normal play).
      if (kind === 'gate' && index === 2 && b.route !== 'plunge') continue

      // Gate 1: sloped one-way Abyssal Pressure Chute gate (allows uphill pass, deflects downhill right).
      if (kind === 'gate' && index === 1 && b.vy < 0) {
        const gateY =
          abyssGate.y1 +
          ((abyssGate.y2 - abyssGate.y1) * clamp((b.x - abyssGate.x1) / (abyssGate.x2 - abyssGate.x1)))
        if (b.y >= gateY - 6) continue
      }

      // Dual physical mechanical gravity lock pawls (zero magnets):
      // - index 0 (y = 268): upper slot 0 pawl; open on release or for uphill entry when slot 0 is empty.
      // - index 1 (y = 315): lower slot 1 bar; open on release or for uphill entry when lock is open.
      if (kind === 'lockGate') {
        if (this.lockGateOpen) continue
        if (index === 0) {
          const slot0Taken = this.balls.some((o) => o.lockedSlot === 0)
          if (!slot0Taken && this.canEnterLock(b) && b.vy < 0 && b.y >= 264) continue
        } else {
          if (this.canEnterLock(b) && b.vy < 0 && b.y >= 312) continue
        }
      }

      // Low-elevation ramp underside shroud only interacts with playfield balls NOT climbing the bridge.
      if (kind === 'rampShroud' && (b.bridgeStage >= 0 || b.z > 24)) continue

      // Elevated balls on the Aurora Bridge fly cleanly above low guards.
      if (b.z >= 32.5) {
        if (kind !== 'gate' && kind !== 'lockGate') {
          edge(b, w.x, w.y, w.x2, w.y2, w.r, 0.45, 0.12, undefined, w.heightAt(b))
        }
        continue
      }

      const isObelisk = kind === 'obelisk'
      const soft = kind === 'rubber' || kind === 'sling'
      const bounce = isObelisk ? 0.92 : soft ? 0.9 : 0.36
      const grip = isObelisk ? 0.14 : soft ? 0.42 : 0.12
      const speed = edge(b, w.x, w.y, w.x2, w.y2, w.r, bounce, grip)
      if (speed < 55) continue

      if (kind === 'obelisk') {
        // Pure kinetic monolith bash — NEVER traps or holds steel!
        const kick = this.pressureTurbulence ? 520 : 350
        const nx = w.nx ?? 0
        const ny = w.ny ?? 1
        b.vx += nx * kick
        b.vy += ny * kick
        if (!this.disabled && b.obeliskTime <= 0) {
          b.obeliskTime = 0.065
          this.hit('obelisk', index, clamp(speed / 1300), p, b.id)
        }
      } else if (kind === 'drop' && !this.disabled) {
        this.drops[index] = true
        this.hit('drop', index, clamp(speed / 1250), p, b.id)
      } else if (kind === 'bank' && !this.disabled && b.switchTime <= 0) {
        b.switchTime = 0.045
        this.hit('bank', index, clamp(speed / 1250), p, b.id)
      } else if (kind === 'sling' && !this.disabled && b.kick <= 0) {
        if (!kickSling(b, w, index ? -1 : 1)) continue
        b.kick = 0.065
        this.hit('sling', index, 1, p, b.id)
      } else if (kind === 'rubber' && !this.disabled && speed > 280 && b.reboundTime <= 0) {
        b.reboundTime = 0.08
        this.hit('rebound', index, clamp(speed / 1600), p, b.id)
      } else if (b.noise <= 0 && speed > 320) {
        b.noise = 0.034
        this.hit('wall', 0, clamp(speed / 2200), p, b.id)
      }
    }

    if (b.z >= 32.5) return

    // Live balls also bounce cleanly off the captive channel's two pinched retainer posts.
    for (const post of captiveChannel.posts) {
      const dx = b.x - post.x
      const dy = b.y - post.y
      const d = Math.hypot(dx, dy)
      if (d > 0 && d < R + post.r) {
        contact(b, dx / d, dy / d, 0, R + post.r - d, 0.55, 0.14)
      }
    }

    // 4 Veil Vents Thermal Bumpers (mid-right cavern).
    for (let i = 0; i < this.bumpers.length; i++) {
      if (this.bumpers[i].contact(b, !this.disabled)) {
        if (this.pressureTurbulence) {
          const dx = b.x - pops[i].x
          const dy = b.y - pops[i].y
          const d = Math.hypot(dx, dy) || 1
          b.vx += (dx / d) * 320
          b.vy += (dy / d) * 320
        }
        this.hit('pop', i, 1, p, b.id)
      }
    }

    // 1 isolated Harp Resonator Bumper (upper-left prism alcove).
    if (this.resonatorBumper.contact(b, !this.disabled)) {
      if (this.pressureTurbulence) {
        const dx = b.x - resonator.x
        const dy = b.y - resonator.y
        const d = Math.hypot(dx, dy) || 1
        b.vx += (dx / d) * 280
        b.vy += (dy / d) * 280
      }
      this.hit('resonator', 0, 1, p, b.id)
    }

    // Deployable Center Post (Hearth Seal) physical rebound.
    const postSpeed = this.post.contact(b)
    if (postSpeed > 0 && Math.abs(b.x - centerPost.x) < 2 && Math.abs(b.vx) < 35) {
      b.vx += (b.id % 2 ? 1 : -1) * 140
    }
    if (postSpeed > 75 && !this.disabled && b.switchTime <= 0) {
      b.switchTime = 0.05
      this.hit('post', 0, clamp(postSpeed / 1600), p, b.id)
    }

    // 4 Asymmetric Flippers.
    for (let i = 0; i < this.flippers.length; i++) {
      const f = this.flippers[i]
      const speed = batContact(b, f)
      if (speed > 85 && b.batTime <= 0) {
        b.batTime = 0.03
        this.hit('bat', i, clamp(speed / 2800), p, b.id)
      }
    }
  }
}

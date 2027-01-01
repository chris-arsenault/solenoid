import { clamp, collide, contact, edge, R, type Sphere } from '../../engine/contact'
import { batContact, driveBat, makeBat } from '../../engine/flipper'
import { Bumper, CenterPost, kickSling, Spinner } from '../../engine/mechanisms'
import { spinBall, type Orientation } from '../../engine/orientation'
import { Plunger } from '../../engine/plunger'
import { railIndex } from '../../engine/rails'
import type { Hit } from './events'
import {
  bridgeRamp,
  prismRamp,
  rampContact,
  updateDiverters,
  veinRamp,
  type RampState,
} from './ramps'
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
  lockBar,
  lockBayPart,
  lockUpperBar,
  outlanes,
  pivots,
  plungeDeflectorGate,
  pops,
  resonator,
  scoops,
  shooter,
  spinners as spinnerSpecs,
  walls,
} from './table'

// ZERO MAGNETS: no driveMagnet or wide-range seat() magnetic traps anywhere on Aurora Berg.
type Route = 'launch' | 'plunge' | null

export interface Ball extends Sphere, RampState {
  id: number
  orientation?: Orientation
  waiting: boolean
  auto: boolean
  inScoop: -1 | 0 | 1
  scoopCooldown: number
  lockedSlot: number // -1 = free, 0 or 1 = held physically by gravity lock pawl
  route: Route
  kick: number
  noise: number
  switchTime: number
  batTime: number
  reboundTime: number
  obeliskTime: number
  abyssEntered: boolean
  chuteCooldown: number
  popStreak: number
}

export interface CaptiveBall extends Sphere {
  orientation?: Orientation
  targetCooldown: number
}

const pan = (x: number) => clamp((x - center) / center, -1, 1)

// All elevated 3D ramp, diverter, and wireform sections (z >= 26 mm) lower
// underlying clear playfield guards so elevated steel flies cleanly overhead.
const overhead = [
  ...prismRamp.lift,
  ...prismRamp.fork,
  ...prismRamp.shelfBranch.filter((s) => s.z >= 40),
  ...prismRamp.returnBranch,
  ...bridgeRamp.all,
  ...veinRamp.lift,
  ...veinRamp.fork,
  ...veinRamp.terraceBranch,
  ...veinRamp.returnBranch,
].filter((s) => s.z >= 26)

const railsAt = railIndex(walls, length, glass, overhead)

const lockLeftX = lockUpperBar.x1
const lockRightX = lockUpperBar.x2
const lockTopY = lockBayPart.mouthY - lockBayPart.depth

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
    prismStage: -1,
    bridgeStage: -1,
    veinStage: -1,
    waiting: true,
    auto,
    inScoop: -1,
    scoopCooldown: 0,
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
    popStreak: 0,
  }
}

function makeCaptivePair(): [CaptiveBall, CaptiveBall] {
  return [
    {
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
    },
    {
      x: captiveChannel.innerRest.x,
      y: captiveChannel.innerRest.y,
      z: R,
      vx: 0,
      vy: 0,
      vz: 0,
      wx: 0,
      wy: 0,
      wz: 0,
      targetCooldown: 0,
    },
  ]
}

function inLockAlley(b: Sphere) {
  return (
    b.x > lockLeftX - 2 &&
    b.x < lockRightX + 2 &&
    b.y > lockTopY - 4 &&
    b.y < lockBar.y1 + 2 &&
    b.z < 33
  )
}

function inLockExitZone(b: Sphere) {
  return (
    b.x > lockLeftX - 12 &&
    b.x < lockRightX + 12 &&
    b.y > lockTopY - 6 &&
    b.y < lockBayPart.mouthY + 14 &&
    b.z < 33
  )
}

function inScoopCup(b: Ball) {
  return b.inScoop >= 0
}

export class Physics {
  balls: Ball[] = []
  captiveBalls: [CaptiveBall, CaptiveBall] = makeCaptivePair()
  anvilRecoil = 0
  readonly plunger = new Plunger(shooter.y)
  flippers = pivots.map(makeBat)
  readonly post = new CenterPost(centerPost)
  readonly spinners: [Spinner, Spinner, Spinner] = [new Spinner(), new Spinner(), new Spinner()]
  drops: boolean[] = [false, false, false, false, false, false, false, false, false]
  scoopTimers: [number, number] = [0, 0]
  divertWest = false
  westShelfRoute = false
  divertEast = false
  eastTerraceRoute = false
  acceptLock = true
  lockGateOpen = false
  kickbacks: [boolean, boolean] = [false, false]
  pressureTurbulence = false

  private readonly bumpers = pops.map((ring) => new Bumper(ring))
  private readonly resonatorBumper = new Bumper(resonator)
  private readonly spinnerBall = [-1, -1, -1]
  private dark = false
  private queued: boolean[] = []
  private nextId = 1
  private stepping = false
  private pendingReset: [boolean, boolean, boolean] = [false, false, false]
  private lockCooldown = 0

  constructor(public readonly hit: Hit) {}

  get captive(): CaptiveBall {
    return this.captiveBalls[0]
  }

  get disabled() {
    return this.dark
  }
  set disabled(value: boolean) {
    this.dark = value
    if (!value) return
    this.cancelServes()
    for (const b of this.balls) {
      if (b.inScoop === 0 || b.inScoop === 1) this.ejectScoop(b, b.inScoop)
    }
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
    return this.balls.some((b) => (b.x > 600 && b.y > 180 && b.z < 33) || b.route === 'launch')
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
      if (b.waiting || b.inScoop >= 0) continue
      b.vx += dir * 315
      b.vy -= dir ? 90 : 360
    }
    for (const c of this.captiveBalls) {
      c.vx += dir * 150
      c.vy -= dir ? 45 : 170
    }
  }

  resetDrops(bank: 0 | 1 | 2) {
    this.pendingReset[bank] = true
    this.tryResetDrops()
  }

  private tryResetDrops() {
    // Bank 0: Snowdrift Multiplier Drops (0..2) across lockBay mouth
    if (this.pendingReset[0]) {
      const blocked =
        this.lockGateOpen ||
        this.balls.some(
          (b) =>
            (b.lockedSlot < 0 && inLockExitZone(b)) ||
            (b.x > lockLeftX - 18 &&
              b.x < lockRightX + 18 &&
              Math.abs(b.y - lockBayPart.mouthY) < 22 &&
              b.z < 33),
        )
      if (!blocked) {
        this.drops[0] = this.drops[1] = this.drops[2] = false
        this.pendingReset[0] = false
      }
    }
    // Bank 1: Obelisk Retractable Shield Drops (3..5) across x = 256..308, y = 468
    if (this.pendingReset[1]) {
      const blocked = this.balls.some(
        (b) => b.x > 238 && b.x < 326 && b.y > 426 && b.y < 488 && b.z < 33,
      )
      if (!blocked) {
        this.drops[3] = this.drops[4] = this.drops[5] = false
        this.pendingReset[1] = false
      }
    }
    // Bank 2: Forge Booster Drops (6..8) across (491, 696)..(531, 744)
    if (this.pendingReset[2]) {
      const blocked = this.balls.some(
        (b) => b.x > 472 && b.x < 550 && b.y > 678 && b.y < 762 && b.z < 33,
      )
      if (!blocked) {
        this.drops[6] = this.drops[7] = this.drops[8] = false
        this.pendingReset[2] = false
      }
    }
  }

  // Open dual mechanical gravity pawls (zero magnets) so locked balls roll out under gravity.
  releaseLock() {
    this.lockGateOpen = true
    this.lockCooldown = 0.55
    let releasedAny = false
    for (const b of this.balls) {
      if (b.lockedSlot < 0) continue
      const slot = b.lockedSlot
      b.lockedSlot = -1
      if (b.vy < 360) b.vy = 360
      this.hit('release', slot, 1, pan(b.x), b.id)
      releasedAny = true
    }
    if (releasedAny) this.hit('gate', 0, 0.85, pan(lockBayPart.centerX), -1)
  }

  private ejectScoop(b: Ball, idx: 0 | 1) {
    const scoop = scoops[idx]
    this.scoopTimers[idx] = 0
    b.inScoop = -1
    b.scoopCooldown = 0.45
    b.x = scoop.x + scoop.nx * 3
    b.y = scoop.y + scoop.ny * 3
    b.z = R
    b.vx = scoop.ejectVx
    b.vy = scoop.ejectVy
    b.vz = 0
    this.hit('gate', 3 + idx, 0.8, pan(b.x), b.id)
  }

  private checkScoopCapture(b: Ball) {
    if (this.disabled || b.z >= 28 || b.inScoop >= 0 || b.scoopCooldown > 0) return
    const speed = Math.hypot(b.vx, b.vy)
    if (speed >= 2100) return
    for (const idx of [0, 1] as const) {
      if (this.balls.some((o) => o.inScoop === idx)) continue
      const scoop = scoops[idx]
      if (Math.hypot(b.x - scoop.x, b.y - scoop.y) < 11.5) {
        b.inScoop = idx
        this.scoopTimers[idx] = 0.22
        b.x = scoop.x
        b.y = scoop.y
        b.z = R
        b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0
        this.hit('scoop', idx, 1, pan(b.x), b.id)
        return
      }
    }
  }

  step(dt: number, left: boolean, right: boolean) {
    if (this.pending && !this.shooterBusy()) {
      this.balls.push(makeBall(this.nextId++, this.queued.shift()!))
    }
    this.stepping = true

    if (this.lockCooldown > 0) this.lockCooldown = Math.max(0, this.lockCooldown - dt)
    if (this.anvilRecoil > 0) this.anvilRecoil = Math.max(0, this.anvilRecoil - dt / 0.18)

    for (const bumper of this.bumpers) bumper.step(dt)
    this.resonatorBumper.step(dt)
    this.post.step(dt, this.balls)

    for (let i = 0; i < this.spinners.length; i++) {
      const turn = this.spinners[i].step(dt)
      if (turn && !this.disabled) {
        this.hit('spinner', i, turn, pan(spinnerSpecs[i].x), this.spinnerBall[i])
      }
    }

    if (this.lockGateOpen && this.lockCooldown <= 0 && !this.balls.some(inLockExitZone)) {
      this.lockGateOpen = false
    }

    if (this.pendingReset[0] || this.pendingReset[1] || this.pendingReset[2]) {
      this.tryResetDrops()
    }

    updateDiverters(this)
    this.driveBats(dt, left, right)
    this.plunger.step(dt)

    // Step solenoid scoop timers and fire crisp mechanical kickouts at 0.22 s.
    for (const idx of [0, 1] as const) {
      if (this.scoopTimers[idx] > 0) {
        this.scoopTimers[idx] = Math.max(0, this.scoopTimers[idx] - dt)
        if (this.scoopTimers[idx] === 0) {
          const held = this.balls.find((b) => b.inScoop === idx)
          if (held) this.ejectScoop(held, idx)
        }
      }
    }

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

      if (b.inScoop === 0 || b.inScoop === 1) {
        const sc = scoops[b.inScoop]
        b.x = sc.x
        b.y = sc.y
        b.z = R
        b.vx = b.vy = b.vz = 0
      } else {
        this.move(b, dt)
        spinBall(b, dt)
      }

      if (b.y > 1175) {
        this.balls.splice(i, 1)
        this.hit('drain', 0, 1, pan(b.x), b.id)
        continue
      }

      // Live steel vs. 2-ball Newton's-cradle captive steel forge!
      if (b.z < 32.5 && b.inScoop < 0) {
        collide(b, this.captiveBalls[0], false, false)
        collide(b, this.captiveBalls[1], false, false)
      }

      // Live steel vs. live steel.
      for (let j = i + 1; j < this.balls.length; j++) {
        const o = this.balls[j]
        if (!o.waiting) collide(b, o, inScoopCup(b), inScoopCup(o))
      }
    }

    // Step the 2 captive steel balls AFTER live-ball impacts so outer ball c0
    // transfers momentum through inner ball c1 into the Forge Anvil on the spot!
    this.stepCaptiveForge(dt)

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

  private stepCaptiveForge(dt: number) {
    const [c0, c1] = this.captiveBalls

    // First transfer Newton's-cradle impulse from outer c0 into inner c1.
    collide(c0, c1, false, false)

    for (let idx = 0; idx < 2; idx++) {
      const c = this.captiveBalls[idx]
      if (c.targetCooldown > 0) c.targetCooldown = Math.max(0, c.targetCooldown - dt)
      deck.advance(c, dt)

      edge(
        c,
        captiveChannel.leftWall.x,
        captiveChannel.leftWall.y,
        captiveChannel.leftWall.x2,
        captiveChannel.leftWall.y2,
        3,
        0.42,
        0.1,
      )
      edge(
        c,
        captiveChannel.rightWall.x,
        captiveChannel.rightWall.y,
        captiveChannel.rightWall.x2,
        captiveChannel.rightWall.y2,
        3,
        0.42,
        0.1,
      )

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

      const distToTarget = Math.hypot(
        c.x - captiveChannel.target.x,
        c.y - captiveChannel.target.y,
      )
      if (
        !this.disabled &&
        c.targetCooldown <= 0 &&
        distToTarget < 19 &&
        (stopHit > 110 || uphillSpeed > 165)
      ) {
        c.targetCooldown = 0.16
        this.anvilRecoil = 1
        const rebound = Math.max(360, stopHit * 0.36)
        c.vx -= captiveChannel.tx * rebound
        c.vy -= captiveChannel.ty * rebound
        this.hit('captive', 0, clamp(Math.max(stopHit, uphillSpeed) / 1400), pan(c.x), -1)
      }

      for (const post of captiveChannel.posts) {
        const dx = c.x - post.x
        const dy = c.y - post.y
        const d = Math.hypot(dx, dy)
        if (d > 0 && d < R + post.r) {
          contact(c, dx / d, dy / d, 0, R + post.r - d, 0.45, 0.12)
        }
      }
    }

    // Resolve post-advance cradle collision and keep both captive balls strictly ordered inside channel.
    collide(c0, c1, false, false)

    const maxAlong = captiveChannel.length
    for (let idx = 0; idx < 2; idx++) {
      const c = this.captiveBalls[idx]
      const relX = c.x - captiveChannel.start.x
      const relY = c.y - captiveChannel.start.y
      const along = relX * captiveChannel.tx + relY * captiveChannel.ty
      const across = relX * captiveChannel.nx + relY * captiveChannel.ny
      const minS = idx === 0 ? 0 : 27
      const maxS = idx === 0 ? maxAlong - 27 : maxAlong
      if (along < minS - 1.5 || along > maxS + 1.5 || Math.abs(across) > 4.5) {
        const clampedAlong = clamp(along, minS, maxS)
        const clampedAcross = clamp(across, -2, 2)
        c.x =
          captiveChannel.start.x +
          clampedAlong * captiveChannel.tx +
          clampedAcross * captiveChannel.nx
        c.y =
          captiveChannel.start.y +
          clampedAlong * captiveChannel.ty +
          clampedAcross * captiveChannel.ny
        c.vx *= 0.35
        c.vy *= 0.35
      }
      spinBall(c, dt)
    }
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
    if (b.scoopCooldown > 0) b.scoopCooldown = Math.max(0, b.scoopCooldown - dt)

    this.checkScoopCapture(b)
    if (b.inScoop >= 0) return

    deck.advance(b, dt)
    rampContact(b, x, y, z, dt, this)
    this.playfieldContacts(b)
    this.checkScoopCapture(b)
    if (b.inScoop >= 0) return

    // Dual Inlanes & Dual Outlanes (y = 922) also detect balls landing off overhead wireforms (z < 56).
    if (b.z >= 32.5) {
      if (b.z < 56 && y < 922 && b.y >= 922 && !this.disabled) {
        const p = pan(b.x)
        for (const i of [0, 1] as const) {
          if (Math.abs(b.x - inlanes[i].x) < 22) this.hit('inlane', i, 0.65, p, b.id)
          if (Math.abs(b.x - outlanes[i].x) < 22) this.hit('outlane', i, 0.7, p, b.id)
        }
      }
      return
    }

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

    // Shooter exit gate cleared (Gate 0 runs from (600, 188) to (603, 70.8)).
    if (b.route === 'launch' && b.x <= 586) {
      b.route = 'plunge'
      this.hit('entry', 0, 1, p, b.id)
    }

    // Soft plunge deflected through Gate 3/4 into Terrace Feed Pocket onto pivots[2].
    if (b.route === 'plunge' && b.x <= 544 && b.x >= 475 && b.y >= 365 && b.y <= 485) {
      b.route = null
      this.hit('upper', 0, 1, p, b.id)
    }

    // Top I-C-E rollover lanes (y = 98).
    const laneY = lanes[0].y
    if (prevY < laneY && b.y >= laneY) {
      const i = lanes.findIndex((l) => Math.abs(l.x - b.x) < 23)
      if (i >= 0) {
        b.route = null
        this.hit('lane', i, 0.7, p, b.id)
      }
    }

    if (prevY < 470 && b.y >= 470 && b.x < 598) {
      b.route = null
    }

    // 2-Ball Lens-Cathedral Mechanical Gravity Lock Bay sensors (behind Snowdrift Drops).
    // Slot 0 sits above lockUpperBar; Slot 1 sits between lockUpperBar and lockBar.
    if (this.canEnterLock(b) && inLockAlley(b)) {
      const slot0Taken = this.balls.some((o) => o.lockedSlot === 0)
      const slot1Taken = this.balls.some((o) => o.lockedSlot === 1)
      if (!slot0Taken && b.y < lockUpperBar.y1 - 3) {
        b.lockedSlot = 0
        this.hit('lock', 0, 1, p, b.id)
      } else if (
        !slot1Taken &&
        b.y < lockBar.y1 - 3 &&
        b.y > lockUpperBar.y1 &&
        (slot0Taken || b.vy > 0)
      ) {
        b.lockedSlot = 1
        this.hit('lock', 1, 1, p, b.id)
      }
    }

    // 5-Step Outer-Left Abyssal Pressure Orbit (fast 1-way pass-through lane, zero hold).
    if (b.x < 68) {
      if (prevY >= 460 && b.y < 460 && b.vy < -120) {
        b.abyssEntered = true
      }
      if (b.abyssEntered && prevY >= 120 && b.y < 120 && !this.disabled) {
        b.abyssEntered = false
        this.hit('abyssChute', 0, 1, p, b.id)
      }
      if (b.y > 515) b.abyssEntered = false
    } else if (b.x > 110) {
      b.abyssEntered = false
    }

    // 6-Gate Right Heat-Vein Chute sequential rollovers (x = 550..600, uphill crossings).
    if (b.x > 548 && b.x < 600 && !this.disabled && b.chuteCooldown <= 0 && b.route !== 'plunge') {
      for (let i = 0; i < chuteRollovers.length; i++) {
        const cy = chuteRollovers[i].y
        if (prevY >= cy && b.y < cy) {
          b.chuteCooldown = 0.012
          this.hit('chute', i, 0.85, p, b.id)
          break
        }
      }
    }

    // 3 3D Rotating Spinners: 0 West Orbit, 1 East Chute, 2 Center Fissure.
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

    // Dual Inlanes & Dual Outlanes (y = 922).
    if (prevY < 922 && b.y >= 922 && !this.disabled) {
      for (const i of [0, 1] as const) {
        if (Math.abs(b.x - inlanes[i].x) < 22) this.hit('inlane', i, 0.65, p, b.id)
        if (Math.abs(b.x - outlanes[i].x) < 22) this.hit('outlane', i, 0.7, p, b.id)
      }
    }

    // Dual Copper-Coil Outlane Kickbacks (0: Left Spire Ward, 1: Right Shelf Bypass).
    if (!this.disabled && prevY < 960 && b.y >= 960) {
      if (this.kickbacks[0] && b.x < 88) {
        this.kickbacks[0] = false
        b.vx = 45
        b.vy = -2450
        this.hit('kickback', 0, 1, p, b.id)
      } else if (this.kickbacks[1] && b.x > 520 && b.x < 596) {
        this.kickbacks[1] = false
        b.vx = -45
        b.vy = -2450
        this.hit('kickback', 1, 1, p, b.id)
      }
    }
  }

  private canClimbRampMouth(
    b: Ball,
    mouth: { left: number; right: number; y: number },
  ): boolean {
    return (
      b.vy < -520 &&
      b.x >= mouth.left + 13 &&
      b.x <= mouth.right - 13 &&
      b.y >= mouth.y - 6 &&
      b.y <= mouth.y + 22
    )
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

      // Gate 1: sloped one-way Abyssal Pressure Orbit gate (allows uphill pass, deflects raceway right).
      if (kind === 'gate' && index === 1 && b.vy < 0 && b.x < 68) {
        const gateY =
          abyssGate.y1 +
          ((abyssGate.y2 - abyssGate.y1) *
            clamp((b.x - abyssGate.x1) / (abyssGate.x2 - abyssGate.x1)))
        if (b.y >= gateY - 6) continue
      }

      // Gate 2: plunge-only stop gate at left edge of I-C-E lanes (open during normal play).
      if (kind === 'gate' && index === 2 && b.route !== 'plunge') continue

      // Gate 3: sloped 1-way soft-plunge deflector across Heat-Vein Chute (active only during soft plunge).
      if (kind === 'gate' && index === 3) {
        if (b.route !== 'plunge') continue
        if (b.vy < -50) {
          const gateY =
            plungeDeflectorGate.y1 +
            ((plungeDeflectorGate.y2 - plungeDeflectorGate.y1) *
              clamp(
                (b.x - plungeDeflectorGate.x1) /
                  (plungeDeflectorGate.x2 - plungeDeflectorGate.x1),
              ))
          if (b.y >= gateY - 6) continue
        }
      }

      // Gate 4: x = 550 chute window flap (open only while deflecting a soft plunge into Terrace).
      if (kind === 'gate' && index === 4 && b.route === 'plunge') continue

      // Dual physical mechanical gravity lock pawls (zero magnets):
      if (kind === 'lockGate') {
        if (this.lockGateOpen) continue
        if (b.lockedSlot < 0 && !this.canEnterLock(b)) continue
        if (index === 0) {
          const slot0Taken = this.balls.some((o) => o.lockedSlot === 0)
          if (!slot0Taken && this.canEnterLock(b) && b.vy < 0 && b.y >= lockUpperBar.y1 - 4) {
            continue
          }
        } else {
          if (this.canEnterLock(b) && b.vy < 0 && b.y >= lockBar.y1 - 4) continue
        }
      }

      // Low-elevation ramp entrance shrouds seal all 3 ramp bays against perpendicular/downhill deck balls,
      // opening strictly for uphill shots entering the mouth, balls already on that ramp, or rollbacks exiting outward!
      if (kind === 'rampShroud') {
        if (b.z > 24) continue
        if (index === 0) {
          if (b.prismStage >= 0) continue
          if (
            b.y < prismRamp.mouth.y &&
            b.vy > 0 &&
            b.x >= prismRamp.mouth.left - 8 &&
            b.x <= prismRamp.mouth.right + 8
          ) {
            continue
          }
          if (this.canClimbRampMouth(b, prismRamp.mouth)) {
            b.prismStage = 0
            continue
          }
        } else if (index === 1) {
          if (b.bridgeStage >= 0) continue
          if (
            b.y < bridgeRamp.mouth.y &&
            b.vy > 0 &&
            b.x >= bridgeRamp.mouth.left - 8 &&
            b.x <= bridgeRamp.mouth.right + 8
          ) {
            continue
          }
          if (this.canClimbRampMouth(b, bridgeRamp.mouth)) {
            b.bridgeStage = 0
            continue
          }
        } else if (index === 2) {
          if (b.veinStage >= 0) continue
          if (
            b.y < veinRamp.mouth.y &&
            b.vy > 0 &&
            b.x >= veinRamp.mouth.left - 8 &&
            b.x <= veinRamp.mouth.right + 8
          ) {
            continue
          }
          if (this.canClimbRampMouth(b, veinRamp.mouth)) {
            b.veinStage = 0
            continue
          }
        }
      }

      // Elevated balls on any of the 3 ramps/wireforms fly cleanly above lowered guards.
      if (b.z >= 32.5) {
        if (kind !== 'gate' && kind !== 'lockGate' && kind !== 'rampShroud') {
          edge(b, w.x, w.y, w.x2, w.y2, w.r, 0.45, 0.12, undefined, w.heightAt(b))
        }
        continue
      }

      const partId = (w as { partId?: string }).partId
      const isObelisk = kind === 'obelisk'
      const isScoop = kind === 'scoopWall'
      const isLaneGuide =
        b.route === 'plunge' &&
        ((kind === 'gate' && index === 2) || partId?.startsWith('iceDivider') === true)
      const soft = kind === 'rubber' || kind === 'sling'
      const bounce = isObelisk ? 0.92 : soft ? 0.9 : isLaneGuide ? 0.04 : isScoop ? 0.22 : 0.36
      const grip = isObelisk ? 0.14 : soft ? 0.42 : isLaneGuide ? 0.04 : 0.12
      const speed = edge(b, w.x, w.y, w.x2, w.y2, w.r, bounce, grip)
      // Conical post-cap crown prevents any sphere from balancing dead-vertical on an open upward post tip.
      const isOpenPostCrown =
        partId?.startsWith('iceDivider') === true ||
        partId === 'leftInlanePost' ||
        partId === 'rightInlanePost'
      if (isOpenPostCrown) {
        const topX = w.y <= w.y2 ? w.x : w.x2
        const topY = Math.min(w.y, w.y2)
        if (
          Math.abs(w.y2 - w.y) > 12 &&
          b.y < topY - R + 1 &&
          Math.abs(b.x - topX) < 1.8 &&
          Math.hypot(b.vx, b.vy) < 28
        ) {
          b.vx += (b.x >= topX ? 1 : -1) * 95
        }
      }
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

    // Live balls bounce cleanly off the Captive Forge's two pinched retainer posts.
    for (const post of captiveChannel.posts) {
      const dx = b.x - post.x
      const dy = b.y - post.y
      const d = Math.hypot(dx, dy)
      if (d > 0 && d < R + post.r) {
        contact(b, dx / d, dy / d, 0, R + post.r - d, 0.55, 0.14)
      }
    }

    // 6 Pop Bumpers (0..3 Aurora Crystal Attack Bumpers, 4..5 Volcanic Veil-Vent Bumpers).
    for (let i = 0; i < this.bumpers.length; i++) {
      const fired = this.bumpers[i].contact(b, !this.disabled)
      if (fired) {
        b.popStreak++
        const dx = b.x - pops[i].x
        const dy = b.y - pops[i].y
        const d = Math.hypot(dx, dy) || 1
        // After 4+ consecutive bumper hits, a subtle ring-skirt swirl breaks closed 2-point bounce loops.
        if (b.popStreak >= 4) {
          const tang = (b.popStreak % 2 === 0 ? 1 : -1) * 115
          b.vx += (-dy / d) * tang
          b.vy += (dx / d) * tang
        }
        if (this.pressureTurbulence) {
          b.vx += (dx / d) * 320
          b.vy += (dy / d) * 320
        }
        this.hit('pop', i, 1, p, b.id)
      } else if (
        b.y < pops[i].y &&
        Math.hypot(b.x - pops[i].x, b.y - pops[i].y) < pops[i].r + R + 3 &&
        Math.abs(b.x - pops[i].x) < 2.5 &&
        Math.abs(b.vx) < 22
      ) {
        // Prevent a tilted/recovering ball from vertical-hopping at the 12-o'clock saddle point.
        b.vx += (b.x >= pops[i].x ? 1 : -1) * 120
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
    } else if (
      b.y < resonator.y &&
      Math.hypot(b.x - resonator.x, b.y - resonator.y) < resonator.r + R + 3 &&
      Math.abs(b.x - resonator.x) < 2.5 &&
      Math.abs(b.vx) < 22
    ) {
      b.vx += (b.x >= resonator.x ? 1 : -1) * 120
    }

    // Deployable Hearth-Seal Center Post physical rebound.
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
        b.popStreak = 0
        b.batTime = 0.03
        this.hit('bat', i, clamp(speed / 2800), p, b.id)
      }
    }
  }
}

import { clamp, collide, edge, R, type Sphere } from '../../engine/contact'
import { railIndex } from '../../engine/rails'
import { Bumper, kickSling, seat, Spinner, type Socket } from '../../engine/mechanisms'
import { makeBat, driveBat, batContact } from '../../engine/flipper'
import type { Hit } from './events'
import { spinBall, type Orientation } from '../../engine/orientation'
import { Plunger } from '../../engine/plunger'
import { inDiverter, rampContact, rampField, ramps, updateDiverter, type RampState } from './ramps'
import {
  deck,
  length,
  core,
  dispatch,
  glass,
  inlanes,
  lanes,
  outlanes,
  pivots,
  pops,
  rack,
  shooter,
  spinner,
  walls,
} from './table'

type Route = 'launch' | 'plunge' | 'west' | 'east' | 'westLap' | 'eastLap' | 'spill'
export interface Ball extends Sphere, RampState {
  id: number
  orientation?: Orientation
  waiting: boolean
  auto: boolean
  held: 'rack' | 'core' | 'dispatch' | 'hold' | null
  slot: number
  release: number
  route: Route | null
  kick: number
  noise: number
  switchTime: number
  batTime: number
}
const rad = Math.PI / 180
const pan = (x: number) => clamp((x - 288) / 288, -1, 1)
const coreLeft = -49 * rad
const coreRight = 41 * rad
const coreSpeed = 60 * rad
const overhead = ramps.flatMap((r) => [
  ...r.lift.filter((s) => s.nx < 1),
  ...r.fork,
  ...r.upper,
  ...r.return,
])
const railsAt = railIndex(walls, length, glass, overhead)

function makeBall(id: number, auto: boolean): Ball {
  return {
    id,
    ...shooter,
    z: R,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    waiting: true,
    auto,
    held: null,
    slot: -1,
    release: 0,
    route: null,
    kick: 0,
    noise: 0,
    switchTime: 0,
    batTime: 0,
  }
}

// A ramp magnet applies force. Only closed mechanical sockets pin the ball.
function fixed(b: Ball) {
  return b.held !== null && b.held !== 'hold'
}

export class Physics {
  balls: Ball[] = []
  readonly plunger = new Plunger(shooter.y)
  flippers = pivots.map(makeBat)
  drops = [false, false, false]
  rackOpen = false
  captureRamp = false
  divertEast = false
  spillEast = false
  kickback = false
  upperRoute = false
  topSpill = false
  topStop = false
  coreAngle = coreLeft
  private coreStop = coreRight
  private stopsLeft = 0

  get coreTime() {
    if (!this.stopsLeft) return 0
    const travel =
      Math.abs(this.coreStop - this.coreAngle) + (this.stopsLeft - 1) * (coreRight - coreLeft)
    return travel / coreSpeed
  }
  readonly spinner = new Spinner()
  private spinnerBall = -1
  private readonly bumpers = pops.map((ring) => new Bumper(ring))
  private coreReset = 0
  private scoopReset = 0
  private rackReset = 0
  private shutterOccupied = false
  private dark = false
  private queued: boolean[] = []
  private nextId = 1
  private stepping = false
  private raise = false
  constructor(public readonly hit: Hit) {}

  get disabled() {
    return this.dark
  }
  set disabled(value: boolean) {
    this.dark = value
    if (!value) return
    this.cancelServes()
    this.releaseHolds()
    this.stopsLeft = 0
    for (const b of this.balls) {
      if (b.held === 'core') b.held = null
      if (b.held === 'dispatch') this.ejectDispatch(b)
    }
  }
  get ready() {
    return !this.plunger.travel && this.balls.some((b) => b.waiting && !b.auto)
  }
  get magnet() {
    return this.balls.some((b) => b.held === 'core')
  }
  get locked() {
    return this.balls.reduce((n, b) => n + Number(b.held === 'rack'), 0)
  }
  get pending() {
    return this.queued.length
  }
  get live() {
    return this.pending + this.balls.length - this.locked
  }
  get holdSide() {
    return this.balls.find((b) => b.held === 'hold')?.slot ?? -1
  }
  get shutterOpen() {
    return (
      (this.rackOpen && !this.disabled && this.drops.every(Boolean) && this.locked < 2) ||
      this.shutterOccupied ||
      this.balls.some((b) => (b.held === 'rack' && b.release > 0) || this.exitingRack(b))
    )
  }
  private exitingRack(b: Ball) {
    return !b.held && b.x > 187 && b.x < 246 && b.y < 435 && b.y > 320
  }
  private shooterBusy() {
    return this.balls.some((b) => (b.x > 564 && b.y > 205 && b.z < 33) || b.route === 'launch')
  }
  get gateBusy() {
    return this.balls.some(inDiverter)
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
  nudge(direction: number) {
    if (this.disabled) return
    for (const b of this.balls)
      if (!b.waiting && !fixed(b)) {
        b.vx += direction * 315
        b.vy -= direction ? 90 : 360
      }
  }
  resetDrops() {
    this.raise = true
    this.checkDrops()
  }
  private checkDrops() {
    if (
      this.balls.some(
        (b) =>
          (b.held === 'rack' && b.release > 0) ||
          this.exitingRack(b) ||
          (b.x > 168 && b.x < 265 && Math.abs(b.y - 455) < 22),
      )
    )
      return
    this.drops.fill(false)
    this.raise = false
  }
  releaseRack() {
    let delay = 0.02
    for (let n = rack.length - 1; n >= 0; n--) {
      const b = this.balls.find((b) => b.held === 'rack' && b.slot === n)
      if (!b) continue
      if (!b.release) b.release = delay
      delay += 0.47
    }
  }
  releaseHolds() {
    for (const b of this.balls)
      if (b.held === 'hold') {
        const side = b.slot
        b.held = null
        b.slot = -1
        this.hit('unhold', side, 1, pan(b.x), b.id)
      }
  }
  fire() {
    const b = this.balls.find((b) => b.held === 'core')
    if (b && !this.disabled) this.fireCore(b, true)
  }
  private fireCore(b: Ball, manual: boolean) {
    this.stopsLeft = 0
    b.held = null
    this.coreReset = 0.4
    b.vx = 2150 * Math.sin(this.coreAngle)
    b.vy = 2150 * Math.cos(this.coreAngle)
    this.hit('fire', Number(manual), 1, 0, b.id)
  }
  private ejectDispatch(b: Ball) {
    b.held = null
    this.scoopReset = 0.42
    b.vx = 680
    b.vy = 600
  }
  private heldBall(b: Ball, dt: number) {
    if (b.held === 'core') {
      // Reverse at each limit switch. Firing parks the barrel in place,
      // so both the angle and direction carry into the next capture.
      const remaining = this.coreStop - this.coreAngle
      if (Math.abs(remaining) <= coreSpeed * dt + 1e-12) {
        this.coreAngle = this.coreStop
        this.coreStop = this.coreStop === coreRight ? coreLeft : coreRight
        if (--this.stopsLeft === 0) this.fireCore(b, false)
      } else this.coreAngle += Math.sign(remaining) * coreSpeed * dt
    } else if (b.release > 0 && (b.release = Math.max(0, b.release - dt)) === 0) {
      if (b.held === 'dispatch') this.ejectDispatch(b)
      else if (b.held === 'rack') {
        const slot = b.slot
        b.held = null
        b.slot = -1
        this.rackReset = 0.35
        b.vx = 42
        b.vy = 900
        this.hit('release', slot, 1, pan(b.x), b.id)
      }
    }
  }

  step(dt: number, left: boolean, right: boolean) {
    if (this.pending && !this.shooterBusy())
      this.balls.push(makeBall(this.nextId++, this.queued.shift()!))
    this.stepping = true
    this.shutterOccupied =
      this.shutterOpen &&
      this.balls.some((b) => !b.held && b.x > 187 && b.x < 246 && b.y > 320 && b.y < 453)
    for (const bumper of this.bumpers) bumper.step(dt)
    // A just-fired socket must demagnetize even if the ejected ball
    // rebounds immediately into a new arrival.
    this.coreReset -= dt
    this.scoopReset -= dt
    this.rackReset -= dt
    if (this.raise) this.checkDrops()
    this.bridge()
    updateDiverter(this)
    const turn = this.spinner.step(dt)
    if (turn && !this.disabled) this.hit('spinner', 0, turn, pan(spinner.x), this.spinnerBall)
    this.driveBats(dt, left, right)
    this.plunger.step(dt)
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
          !this.balls.some((o) => o !== b && o.z < 33 && (o.x > 564 || o.y < 160))
        )
          this.plunger.release(1)
        continue
      }
      if (fixed(b)) this.heldBall(b, dt)
      else this.move(b, dt)
      spinBall(b, dt)
      if (b.y > 1116) {
        this.balls.splice(i, 1)
        this.hit('drain', 0, 1, pan(b.x), b.id)
        continue
      }
      for (let j = i + 1; j < this.balls.length; j++)
        if (!this.balls[j].waiting) collide(b, this.balls[j], fixed(b), fixed(this.balls[j]))
    }
    this.stepping = false
  }

  private bridge() {
    const requested = this.balls.some(
      (b) => b.route === 'plunge' || b.route === 'spill' || (b.route === 'launch' && b.y < 310),
    )
    const occupied = this.balls.some((b) => b.z < 33 && b.x > 162 && b.x < 389 && b.y < 88)
    // The long bridge withdraws under a ball that loses its momentum in
    // traffic. Never raise the stop through a ball already on the bridge.
    if (occupied) {
      if (
        this.topSpill ||
        !this.balls.some(
          (b) => b.z < 33 && b.x > 184 && b.x < 392 && b.y > 48 && b.y < 62 && Math.abs(b.vx) < 160,
        )
      )
        return
      this.topSpill = true
      this.topStop = false
    } else {
      if (this.topSpill === requested && this.topStop === requested) return
      this.topSpill = this.topStop = requested
    }
    this.hit('gate', 0, 0.85, 0, -1)
  }
  private driveBats(dt: number, left: boolean, right: boolean) {
    for (let i = 0; i < this.flippers.length; i++) {
      const f = this.flippers[i],
        p = pivots[i]
      const on = !this.disabled && (p.button === 'left' ? left : right)
      if (on && !f.energized) this.hit('flip', i, 0.75, pan(f.x), -1)
      driveBat(f, p, on, dt)
    }
  }

  // Assign each physical coil to its nearest free ball. Pulling a second
  // one behind it would pin both outside the switch.
  private capture(b: Ball, socket: Socket, dt: number) {
    const distance = (o: Ball) => Math.hypot(o.x - socket.x, o.y - socket.y)
    const d = distance(b)
    if (
      d >= socket.range ||
      this.balls.some(
        (o) => o !== b && !o.held && o.z < 28 && (distance(o) < d || (distance(o) === d && o.id < b.id)),
      )
    )
      return false
    return seat(b, socket, dt)
  }
  private devices(b: Ball, dt: number) {
    if (this.disabled || b.z > 28) return
    if (this.rackReset <= 0 && this.rackOpen && this.drops.every(Boolean) && this.exitingRack(b)) {
      const slot = rack.findIndex((_, i) => !this.balls.some((o) => o.held === 'rack' && o.slot === i))
      if (slot >= 0 && this.capture(b, rack[slot], dt)) {
        b.held = 'rack'
        b.slot = slot
        this.hit('rack', slot, 1, pan(b.x), b.id)
      }
    } else if (
      this.scoopReset <= 0 &&
      b.x < dispatch.x + dispatch.width &&
      !this.balls.some((o) => o.held === 'dispatch')
    ) {
      if (this.capture(b, dispatch, dt)) {
        b.held = 'dispatch'
        b.release = 0.45
        this.hit('dispatch', 0, 1, pan(b.x), b.id)
      }
    } else if (this.coreReset <= 0 && Math.hypot(b.x - core.x, b.y - core.y) < core.r && !this.magnet) {
      if (this.capture(b, core, dt)) {
        b.held = 'core'
        // Finish the current pass, then allow a full round trip to aim.
        this.stopsLeft = 3
        this.hit('core', 0, 1, 0, b.id)
      }
    }
  }

  private move(b: Ball, dt: number) {
    const x = b.x,
      y = b.y,
      z = b.z
    b.kick -= dt
    b.noise -= dt
    b.switchTime -= dt
    b.batTime -= dt
    this.devices(b, dt)
    if (fixed(b)) return
    if (b.pole) rampField(b, dt, this)
    deck.advance(b, dt)
    rampContact(b, x, y, z, dt, this)
    if (b.held) return
    this.playfieldContacts(b)
    if (b.z >= 32.5) return
    if (b.x > 564 && b.y >= shooter.y) {
      // A rollback compresses the shaft again. Close the trough switch
      // only after the spring, rolling ball and spin have settled.
      this.plunger.strike(b)
      if (
        !this.plunger.travel &&
        Math.abs(this.plunger.velocity) < 8 &&
        Math.hypot(b.vx, b.vy, b.vz) < 8 &&
        Math.hypot(b.wx, b.wy) < 20
      ) {
        // A crooked return can leave the next plunge off-center.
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

  private switches(b: Ball, x: number, y: number) {
    const p = pan(b.x)
    // The gate stays open until the ball clears it laterally. A marginal
    // plunge can cross this line just below the gate's lower end.
    if (b.route === 'launch' && b.x <= 546) {
      b.route = 'plunge'
      this.hit('entry', 0, 1, p, b.id)
    }
    // Two ordered crossings certify a lap. A shooter or a weak entrance
    // cannot steal an orbit from another ball traversing the same bridge.
    if (y >= 385 && b.y < 385) {
      if (b.x < 105) b.route = 'west'
      else if (b.x > 471 && b.x < 560) b.route = this.spillEast && !this.disabled ? 'spill' : 'east'
    }
    if (b.y < 70) {
      if (x < 288 && b.x >= 288 && b.route === 'west') b.route = 'westLap'
      else if (x > 288 && b.x <= 288 && b.route === 'east') b.route = 'eastLap'
    }
    if (y < 340 && b.y >= 340 && (b.x < 99 || (b.x > 477 && b.x < 560))) {
      const side = b.x > 288 ? 0 : 1
      if (side === 0 && b.route === 'plunge') this.hit('upper', 0, 1, p, b.id)
      if (b.route === (side === 0 ? 'westLap' : 'eastLap')) this.hit('orbit', side, 1, p, b.id)
      b.route = null
    }
    if (y < 110 && b.y >= 110) {
      const i = lanes.findIndex((l) => Math.abs(l.x - b.x) < 26)
      if (i >= 0) {
        if (b.route === 'spill') this.hit('spill', 1, 1, p, b.id)
        b.route = null
        this.hit('lane', i, 0.6, p, b.id)
      }
    }
    if (y < 460 && b.y >= 460 && b.x < 564) b.route = null
    if (y >= 350 && b.y < 350 && b.x > 302 && b.x < 387) this.hit('passage', 0, 1, p, b.id)
    if (b.x < 102) {
      const before = y - spinner.y + (x - spinner.x) * 0.25
      const after = b.y - spinner.y + (b.x - spinner.x) * 0.25
      if (before < 0 !== after < 0) {
        this.spinner.strike(b, 0.25)
        this.spinnerBall = b.id
      }
    }
    if (y < 876 && b.y >= 876) {
      for (const i of [0, 1]) {
        if (Math.abs(b.x - inlanes[i].x) < 22) this.hit('inlane', i, 0.6, p, b.id)
        if (Math.abs(b.x - outlanes[i].x) < 22) this.hit('outlane', i, 0.6, p, b.id)
      }
    }
    if (this.kickback && !this.disabled && b.x < 85 && y < 909 && b.y >= 909) {
      this.kickback = false
      b.vx = 38
      b.vy = -2450
      this.hit('kickback', 0, 1, p, b.id)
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
      )
        continue
      const { kind, index } = w
      if (kind === 'drop' && this.drops[index]) continue
      if (kind === 'shutter' && this.shutterOpen) continue
      if (
        kind === 'gate' &&
        (index === 0 ? b.route === 'launch' : index === 1 ? this.topSpill : !this.topStop)
      )
        continue
      const soft = kind === 'rubber' || kind === 'sling' || kind === 'zinger'
      if (b.z >= 32.5) {
        if (kind !== 'gate') edge(b, w.x, w.y, w.x2, w.y2, w.r, 0.45, 0.12, undefined, w.heightAt(b))
        continue
      }
      const speed = edge(b, w.x, w.y, w.x2, w.y2, w.r, soft ? 0.9 : 0.36, soft ? 0.42 : 0.12)
      if (speed < 60) continue
      if (kind === 'drop' && !this.disabled) {
        this.drops[index] = true
        this.hit('drop', index, clamp(speed / 1250), p, b.id)
      } else if (kind === 'bank' && !this.disabled && b.switchTime <= 0) {
        b.switchTime = 0.04
        this.hit('bank', index, clamp(speed / 1250), p, b.id)
      } else if ((kind === 'sling' || kind === 'zinger') && !this.disabled && b.kick <= 0) {
        if (kind === 'sling') {
          if (!kickSling(b, w, index ? -1 : 1)) continue
        } else {
          b.vx -= 1680
          b.vy -= 400
        }
        b.kick = 0.065
        this.hit(kind, index, 1, p, b.id)
      } else if (b.noise <= 0 && speed > 320) {
        b.noise = 0.034
        this.hit('wall', 0, clamp(speed / 2200), p, b.id)
      }
    }
    if (b.z >= 32.5) return
    for (let i = 0; i < this.bumpers.length; i++) {
      if (this.bumpers[i].contact(b, !this.disabled)) this.hit('pop', i, 1, p, b.id)
    }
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

import type { Cue, Play, Switch } from './events'
import { nextSeal, repairs } from './objective'
import { Physics } from './physics'

type Mode = 'single' | 'phase' | 'surge' | 'black' | 'victory'
type Shot = 'orbit' | 'ramp' | 'dispatch'
type Attempt = 'upper' | 'cross' | 'fire' | 'opening' | 'super' | 'strike'
const leftRight = ['LEFT', 'RIGHT']

// A lane change moves earned lights within one bank, never between banks.
function cycle(lights: boolean[], side: 'left' | 'right', start = 0, count = lights.length) {
  const end = start + count - 1
  const from = side === 'left' ? start : end
  const to = side === 'left' ? end : start
  const [light] = lights.splice(from, 1)
  lights.splice(to, 0, light)
}

const points: Partial<Record<Switch, number>> = {
  sling: 250,
  spinner: 2500,
  pop: 1500,
  zinger: 5000,
  inlane: 1000,
  outlane: 5000,
  drop: 10000,
  bank: 10000,
  lane: 5000,
  passage: 5000,
  core: 15000,
  dispatch: 15000,
  rack: 50000,
  orbit: 25000,
  spill: 25000,
  ramp: 30000,
}

export class Game {
  physics!: Physics
  left = false
  right = false
  score = 0
  ball = 1
  gameOver = false
  mode: Mode = 'single'
  lanes = [false, false, false]
  skill = 0
  bonusX = 1
  save = 0
  tilted = false
  extra = false
  message = ''

  seals = [false, false, false, false]
  hydro = 0
  hydroNext = -1
  comboTime = 0
  peakTime = 0
  peakValue = 0
  relay = 0
  targets: boolean[] = Array(8).fill(false)
  transformers = [false, false]
  charge = 0
  dispatchReady = false
  pairTime = 0
  pairs = 0
  pot = 0
  jackpots = [false, false]
  superSide = -1
  lastChance = 0
  ground = [false, false]
  spinSide = -1
  strikeSide = -1

  private messageTime = 0
  private priority = 0
  private bonus = 0
  private shake = 0
  private reserveUsed = false
  private upper = false
  private selectedRoute: boolean | null = null
  private switchTime = 0
  private chain = 0
  private heldId = -1
  private cooldown = 0
  private collected = false
  private wildcard = false
  private multiSave = false
  private attempts = new Map<number, { kind: Attempt; time: number }>()
  private drains = 0
  private serves = 0
  private launching = 0
  private initialFeeds = 0
  private opening = false
  private releasing = false

  constructor(private play: Play) {
    this.start()
  }

  start() {
    this.physics = new Physics((...args) => this.hit(...args))
    this.left = this.right = this.extra = this.gameOver = this.reserveUsed = false
    this.ball = 1
    this.score = this.charge = this.messageTime = this.pot = this.pairs = 0
    this.message = ''
    this.lanes.fill(false)
    this.dispatchReady = this.opening = this.releasing = false
    this.drains = this.serves = this.launching = this.initialFeeds = 0
    this.resetStation()
    this.newBall()
  }

  private resetStation() {
    this.mode = 'single'
    this.seals.fill(false)
    this.targets.fill(false)
    this.transformers.fill(false)
    this.jackpots.fill(false)
    this.ground.fill(false)
    this.hydro = this.relay = 0
    this.hydroNext = this.spinSide = this.strikeSide = this.superSide = -1
  }

  private newBall() {
    this.tilted = this.physics.disabled = false
    this.shake = this.bonus = this.save = this.comboTime = this.lastChance = 0
    this.chain = this.cooldown = this.peakTime = this.peakValue = this.pairTime = 0
    this.upper = this.multiSave = false
    this.selectedRoute = null
    this.switchTime = 0
    this.heldId = -1
    this.attempts.clear()
    this.bonusX = 1
    this.skill = this.ball - 1
    this.physics.serve()
    this.equipment()
  }

  get relayTime() {
    let time = 0
    for (const a of this.attempts.values())
      if (a.kind === 'upper' || a.kind === 'cross') time = Math.max(time, a.time)
    return time
  }

  get blackReady() {
    return (
      this.mode === 'single' &&
      !this.lastChance &&
      this.seals.every(Boolean) &&
      !this.tilted &&
      !this.gameOver
    )
  }

  private get freePlay() {
    return (
      this.mode === 'single' && !this.lastChance && !this.blackReady && !this.tilted && !this.gameOver
    )
  }

  get phaseReady() {
    return this.freePlay && this.dispatchReady && this.physics.locked < 2
  }

  private get gateEnabled() {
    return this.mode !== 'phase' && !this.cooldown && !this.tilted && !this.gameOver
  }

  get canSelectRoute() {
    const p = this.physics
    return this.gateEnabled && !p.ready && !p.magnet && !p.gateBusy && p.live > 0
  }

  get switchingRoute() {
    return this.switchTime > 0
  }

  private equipment() {
    const p = this.physics
    const spare = this.freePlay && p.locked < 2
    p.rackOpen = spare && p.drops.every(Boolean)
    p.spillEast = spare && this.charge === 8 && !this.dispatchReady
    p.divertEast = this.gateEnabled && (this.selectedRoute ?? this.upper)
    p.captureRamp =
      this.mode === 'phase' &&
      !this.cooldown &&
      !this.initialFeeds &&
      !this.launching &&
      !this.drains &&
      !this.tilted
  }

  // The sights and display must agree even if a different ball changes the
  // objective while the Core is holding a shot. Either bank is useful at -1.
  get calledBank() {
    if (this.superSide >= 0) return this.superSide
    if (this.strikeSide >= 0) return this.strikeSide
    if (this.mode === 'black') return this.ground.includes(true) ? this.ground.indexOf(false) : -1
    if (this.mode === 'single' && this.transformers.includes(true))
      return this.transformers.indexOf(false)
    return -1
  }

  get goal(): string {
    const p = this.physics
    if (this.gameOver) return 'GAME OVER'
    if (this.tilted) return 'TILT'
    if (p.ready) return 'PLUNGE · HOLD BOTH'
    if (p.magnet) {
      const aim = this.calledBank
      return aim >= 0 ? 'FIRE AT ' + leftRight[aim] + ' GRID' : 'BOTH FLIPS TO FIRE'
    }
    if (this.pairTime) return leftRight[1 - p.holdSide] + ' RAMP TO PAIR'
    if (this.blackReady) return 'CORE FOR BLACK START'
    if (this.mode === 'black') {
      if (this.strikeSide >= 0) return 'SHOOT CORE TO FINISH'
      if (this.spinSide >= 0) return leftRight[this.spinSide] + ' RAMP / UPPER PASS'
      if (this.ground[0] || this.ground[1])
        return 'HIT ' + leftRight[this.ground.indexOf(false)] + ' GRID'
      return 'HIT BOTH GRID BANKS'
    }
    if (this.lastChance) return 'TAKE LAST GOLD SHOT'
    if (this.superSide >= 0) return 'CORE FOR SUPER'
    if (this.mode === 'surge') {
      if (this.jackpots[0] || this.jackpots[1])
        return leftRight[this.jackpots.indexOf(false)] + ' GOLD SHOT'
      return 'SHOOT GOLD JACKPOTS'
    }
    if (this.relayTime) return 'RIGHT FLIP > DISPATCH'
    if (this.mode === 'phase') return 'SHOOT EITHER RAMP'
    if (this.mode === 'victory') return 'CITY RESTORED'
    switch (nextSeal(this)) {
      case 'HYDRO':
        return this.hydro ? leftRight[this.hydroNext] + ' RAMP FOR HYDRO' : 'ALTERNATE RAMPS'
      case 'RELAY':
        return p.divertEast ? 'RIGHT RAMP TO UPPER' : 'LEFT ORBIT TO UPPER'
      case 'GRID':
        return this.transformers.includes(true)
          ? 'CORE > ' + leftRight[this.transformers.indexOf(false)] + ' GRID'
          : 'CORE > EITHER GRID'
      case 'SURGE':
        if (p.locked === 2) return 'CORE FOR SURGE'
        if (p.rackOpen) return 'SHOOT LOCK ' + (p.locked + 1) + '/2'
        return 'DROP FUSES  ' + p.drops.filter(Boolean).length + '/3'
      default:
        return 'ALL SEALS LIT'
    }
  }

  flip(side: 'left' | 'right', down: boolean) {
    if (down && !this[side] && !this.gameOver && !this.tilted) {
      // Arm on a fresh chord only. A plunger pull or Core fire must never
      // become a route change while the player keeps holding both buttons.
      if (this[side === 'left' ? 'right' : 'left'] && this.canSelectRoute) this.switchTime = 0.5
      if (this.physics.ready && this.skill >= 0)
        this.skill = (this.skill + (side === 'left' ? 2 : 1)) % 3
      else if (this.physics.magnet && this[side === 'left' ? 'right' : 'left']) this.physics.fire()
      else {
        cycle(this.lanes, side)
        // Keep the firing chord and Black Start's ground indicators separate.
        if (!this.physics.magnet && !this.physics.ready && this.mode !== 'black') {
          cycle(this.targets, side, 0, 4)
          cycle(this.targets, side, 4, 4)
        }
      }
    }
    this[side] = down
    if (!down) this.switchTime = 0
  }

  launch(power: number) {
    if (this.physics.ready && !this.gameOver && !this.tilted) this.physics.plunge(power)
  }

  nudge(dir: number) {
    if (!this.physics.live || this.physics.ready || this.gameOver || this.tilted) return
    this.physics.nudge(dir)
    this.shake++
    if (this.shake > 2.4) {
      this.tilted = this.physics.disabled = true
      this.save = this.serves = this.launching = this.initialFeeds = this.lastChance = 0
      // Before the first fire, no lock has left its pocket. Let the next
      // turn start the qualified event with its original inventory intact.
      if (this.opening) this.mode = 'single'
      this.opening = false
      this.announce('TILT', 'tilt')
      this.equipment()
    } else if (this.shake > 1.4) this.announce('TILT WARNING')
  }

  step(dt: number) {
    if (this.message && (this.messageTime -= dt) <= 0) this.message = ''
    if (this.gameOver) return
    this.shake = Math.max(0, this.shake - dt * 0.4)
    this.comboTime = Math.max(0, this.comboTime - dt)
    this.lastChance = Math.max(0, this.lastChance - dt)
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.peakTime) {
      this.peakTime = Math.max(0, this.peakTime - dt)
      this.peakValue = this.peakTime ? Math.max(100000, this.peakValue - 20000 * dt) : 0
    }
    if (this.pairTime && (this.pairTime -= dt) <= 0) this.physics.releaseHolds()
    for (const [id, attempt] of this.attempts) if ((attempt.time -= dt) <= 0) this.attempts.delete(id)

    // Start protection at capture, run its clock only once all initial feeds have arrived.
    if (!this.opening && !this.releasing && !this.initialFeeds) this.save = Math.max(0, this.save - dt)
    this.equipment()
    if (this.switchTime) {
      if (!this.canSelectRoute) this.switchTime = 0
      else if ((this.switchTime -= dt) <= 0) {
        this.switchTime = 0
        this.selectedRoute = !this.physics.divertEast
        this.equipment()
      }
    }
    this.physics.step(dt, this.left, this.right)
    // Reconcile serves only after all contacts and simultaneous drains finish.
    if (this.drains || (this.tilted && !this.physics.live)) this.resolveDrains()
    while (this.serves > 0) {
      this.serves--
      if (this.physics.serve(true)) this.launching++
    }
    this.equipment()
  }

  private resolveDrains() {
    const lost = this.drains
    this.drains = 0
    if (this.save > 0) {
      if (!this.multiSave) this.save = 0
      this.serves += lost
      this.announce('BALL SAVED', 'save')
      return
    }
    const live = this.physics.live + this.serves
    if (live > 1 || this.releasing) return
    if (this.mode === 'surge') {
      this.superSide = -1
      if (live && !this.tilted && !this.collected) {
        this.lastChance = 10
        this.announce('LAST CHANCE')
      } else if (!this.tilted) this.announce('SURGE OVER')
    }
    if (this.mode !== 'black') this.mode = 'single'
    if (live) return
    if (!this.tilted) {
      const award = this.bonus * this.bonusX
      this.score += award
      this.announce('BONUS ' + award.toLocaleString('en-US'), 'bonus')
    }
    if (this.extra) {
      this.extra = false
      this.announce('EXTRA BALL')
    } else if (this.ball < 3) this.ball++
    else {
      this.gameOver = true
      this.play('gameover')
      return
    }
    this.newBall()
  }

  private announce(message: string, cue?: Cue) {
    if (cue) this.play(cue)
    // Multi-ball switches can arrive on the same tick. Keep the big win
    // visible even if an incidental switch follows it immediately.
    const rank =
      cue === 'victory'
        ? 2
        : cue &&
            ['super', 'jackpot', 'pair', 'extra', 'lock', 'phase', 'black', 'surge', 'skill'].includes(
              cue,
            )
          ? 1
          : 0
    if (this.message && rank < this.priority && !this.tilted) return
    this.priority = rank
    this.message = message
    this.messageTime = rank === 2 ? 3 : 1.6
  }

  private seal(index: number) {
    if (this.seals[index]) return
    this.seals[index] = true
    if (index < 3) {
      this.score += 200000
      this.raisePot(50000)
    }
    this.announce(repairs[index] + ' ONLINE')
    this.play('seal', 1, 0, index)
  }

  private lane(index: number) {
    if (this.skill >= 0) {
      if (index === 0) this.addCharge(4)
      if (index === 1) {
        if (this.physics.kickback) this.bonusX = Math.min(5, this.bonusX + 1)
        this.physics.kickback = true
      }
      if (index === 2) this.upper = true
      if (index === this.skill) {
        this.score += 75000
        this.announce('SKILL SHOT 75K', 'skill')
      }
    }
    this.lanes[index] = true
    if (this.lanes.every(Boolean)) {
      this.lanes.fill(false)
      if (this.bonusX < 5) {
        this.bonusX++
        this.announce('BONUS ' + this.bonusX + 'X', 'bonus')
      } else {
        this.score += 50000
        this.announce('AMP 50K', 'bonus')
      }
    }
  }

  private addCharge(n: number) {
    if (this.charge < 8) {
      this.charge = Math.min(8, this.charge + n)
      // The current route supplies the display call. It can change on
      // the very next switch, or stay banked while both spares are locked.
      if (this.charge === 8) this.play('power')
    }
  }

  private transfer(side: number) {
    if (this.hydroNext >= 0 && this.hydroNext !== side) return
    if (this.comboTime) {
      this.chain = Math.min(this.chain + 1, 3)
      this.score += this.chain * 50000
      this.announce('TRANSFER ' + this.chain * 50 + 'K', 'combo')
    } else this.chain = 0
    this.hydroNext = 1 - side
    this.comboTime = 6
    if (this.peakTime) {
      this.peakTime = Math.min(15, this.peakTime + 3)
      this.peakValue = Math.min(700000, this.peakValue + 100000)
      return
    }
    this.hydro = (this.hydro % 4) + 1
    if (this.hydro === 4) {
      if (this.seals[0]) this.score += 200000
      this.seal(0)
      this.peakTime = 15
      this.peakValue = 400000
      this.announce('PEAK LOAD 400K', 'peak')
    }
  }

  private eastOrbit(spill: boolean) {
    if (spill) this.dispatchReady = this.charge === 8
    else this.upper = true
    if (this.peakTime) {
      this.score += Math.round(this.peakValue)
      this.announce('PEAK ' + Math.round(this.peakValue / 1000) + 'K', 'peak')
      this.peakTime = this.peakValue = 0
    }
  }

  private deliver(clean: boolean) {
    if (this.relay === 4) this.relay = 0
    this.relay = Math.min(4, this.relay + (clean ? 2 : 1))
    if (clean) this.score += 125000
    this.announce('RELAY ' + this.relay + '/4', 'combo')
    if (this.relay < 4) return
    if (!this.seals[1]) this.seal(1)
    else if (!this.physics.kickback) this.physics.kickback = true
    else this.score += 150000
  }

  private bank(index: number, attempt?: Attempt) {
    const side = index >> 2
    if (attempt === 'cross' && !side) this.deliver(false)
    this.targets[index] = true
    const aimed = attempt === 'fire' || attempt === 'opening' || attempt === 'super'
    if (!aimed && !this.targets.slice(side * 4, side * 4 + 4).every(Boolean)) return
    this.score += 100000
    this.targets.fill(false, side * 4, side * 4 + 4)
    this.transformers[side] = true
    if (side || this.physics.kickback) this.addCharge(2)
    if (side) this.upper = true
    else this.physics.kickback = true
    this.announce(leftRight[side] + ' GRID 100K', 'power')
    if (this.transformers.every(Boolean)) this.seal(2)
    if (attempt === 'opening') this.raisePot(100000)
    if (attempt === 'super' && this.superSide === side) {
      this.score += 3 * this.pot
      this.announce('SUPER ' + (3 * this.pot) / 1000 + 'K', 'super')
      this.superSide = -1
      this.jackpots.fill(false)
      this.wildcard = false
    }
  }

  private startPhase() {
    this.mode = 'phase'
    this.pairs = this.charge = 0
    this.dispatchReady = false
    this.serves++
    this.initialFeeds = 1
    this.multiSave = true
    this.save = 6
    this.announce('IN PHASE', 'phase')
  }

  private pair(id: number, side: number) {
    if (!this.pairTime || this.heldId === id) return
    const matched = this.physics.holdSide === 1 - side
    this.physics.releaseHolds()
    if (!matched) return
    this.pairs++
    const value = this.pairs === 1 ? 300000 : this.pairs === 2 ? 500000 : 400000
    this.score += value
    this.announce('PAIR ' + this.pairs + '  ' + value / 1000 + 'K', 'pair')
    if (this.pairs === 2 && !this.reserveUsed) {
      this.reserveUsed = this.extra = true
      this.announce('RESERVE BALL', 'extra')
    }
  }

  private startCoreMode() {
    if (this.blackReady) {
      this.mode = 'black'
      this.comboTime = this.peakTime = this.peakValue = 0
      this.attempts.clear()
      this.announce('BLACK START', 'black')
    } else if (this.freePlay && this.physics.locked === 2) {
      this.mode = 'surge'
      this.jackpots.fill(false)
      this.collected = this.wildcard = false
      this.pot = 300000 + 50000 * this.seals.slice(0, 3).filter(Boolean).length
      this.announce('SURGE MULTIBALL', 'surge')
    } else return
    this.opening = true
    this.multiSave = true
    this.save = 8
  }

  private fired(id: number, manual: boolean) {
    if (manual) {
      const kind =
        this.strikeSide >= 0
          ? 'strike'
          : this.superSide >= 0
            ? 'super'
            : this.opening
              ? 'opening'
              : 'fire'
      this.attempts.set(id, { kind, time: 1 })
    }
    if (!this.opening) return
    this.opening = false
    this.initialFeeds = 2 - this.physics.locked
    this.serves += this.initialFeeds
    this.releasing = this.physics.locked > 0
    if (this.releasing) this.physics.releaseRack()
    else this.physics.resetDrops()
  }

  private raisePot(amount: number) {
    if (this.mode === 'surge') this.pot = Math.min(900000, this.pot + amount)
  }

  jackpotLit(shot: Shot, side = 0) {
    if (
      this.tilted ||
      this.gameOver ||
      (this.mode !== 'surge' && !this.lastChance) ||
      this.superSide >= 0
    )
      return false
    if (shot === 'dispatch') return this.seals[2] && !this.wildcard && !this.jackpots.every(Boolean)
    if (this.jackpots[side]) return false
    return shot === 'ramp' ? side === 0 || this.seals[0] : side === 1 || this.seals[1]
  }

  private jackpot(shot: Shot, side: number) {
    if (!this.jackpotLit(shot, side)) return
    if (shot === 'dispatch') {
      side = this.jackpots.indexOf(false)
      this.wildcard = true
    }
    this.collected = this.jackpots[side] = true
    this.seal(3)
    this.score += this.pot
    this.announce('JACKPOT ' + this.pot / 1000 + 'K', 'jackpot')
    this.raisePot(50000)
    if (!this.lastChance && this.jackpots.every(Boolean)) this.superSide = side
    this.lastChance = 0
  }

  private restore(type: Switch, index: number, attempt?: Attempt) {
    if (this.spinSide < 0) {
      if (type !== 'bank' || this.ground[index >> 2]) return
      this.ground[index >> 2] = true
      this.score += 200000
      this.announce(leftRight[index >> 2] + ' GROUNDED', 'power')
      if (this.ground.every(Boolean)) this.spinSide = index >> 2
    } else if (this.strikeSide < 0) {
      if ((type === 'ramp' && index === this.spinSide) || (type === 'dispatch' && attempt === 'cross')) {
        this.strikeSide = 1 - this.spinSide
        this.score += 500000
        this.announce('TURBINES ONLINE', 'power')
      }
    } else if (type === 'bank' && attempt === 'strike' && index >> 2 === this.strikeSide) {
      const award = 1500000 + 250000 * (this.physics.live - 1)
      this.score += award
      this.resetStation()
      if (this.physics.live > 1) this.mode = 'victory'
      this.announce('CITY RESTORED ' + award / 1000 + 'K', 'victory')
    }
  }

  private hit(type: Switch, index: number, strength: number, pan: number, id: number) {
    this.play(type, strength, pan, index)
    if (type === 'release') {
      this.releasing = this.physics.locked > 0
      if (!this.releasing) this.physics.resetDrops()
    }
    if (type === 'unhold') {
      this.pairTime = 0
      this.heldId = -1
      this.cooldown = 0.3
    }
    if (type === 'drain') {
      this.drains++
      this.attempts.delete(id)
      this.physics.releaseHolds()
      this.skill = -1
    }
    if (this.tilted || this.gameOver) return
    const value = points[type]
    if (value) {
      this.bonus += 500
      this.score += value
    }

    // A pass or fired shot belongs to the ball that made it. A guide-wall
    // rebound can still reach its destination. An unrelated scoring shot ends it.
    const attempt = this.attempts.get(id)
    if (type === 'bat' && index === 2 && (attempt?.kind === 'upper' || attempt?.kind === 'cross'))
      attempt.kind = 'cross'
    else if (type === 'bat' || (value && type !== 'spinner')) this.attempts.delete(id)
    if (type === 'entry') {
      if (this.skill >= 0) this.save = 10
      if (this.launching) this.launching--
      if (this.initialFeeds) this.initialFeeds--
    }
    if (type === 'lane') this.lane(index)
    if ((value && type !== 'spinner') || type === 'bat') this.skill = -1
    if (type === 'kickback') this.physics.kickback = false
    if (type === 'core') this.startCoreMode()
    if (type === 'fire') this.fired(id, index === 1)
    // The crest switch sits inside the blade interlock. A rollback before
    // the switch preserves the choice, and the motor waits for clearance.
    if (type === 'ramp' && index === 1 && this.gateEnabled) this.selectedRoute = null
    if (type === 'upper' || type === 'divert' || (type === 'orbit' && index === 0)) {
      if (type === 'upper') this.skill = -1
      if (type === 'divert') this.upper = false
      this.attempts.set(id, { kind: 'upper', time: 4 })
    }

    if (this.mode === 'black') this.restore(type, index, attempt?.kind)
    else {
      switch (type) {
        case 'pop':
          this.addCharge(1)
          break
        case 'bank':
          this.bank(index, attempt?.kind)
          break
        case 'drop':
          this.raisePot(25000)
          if (this.physics.drops.every(Boolean) && this.mode !== 'single') this.physics.resetDrops()
          break
        case 'rack':
          this.serves++
          this.announce('BALL ' + this.physics.locked + ' LOCKED', 'lock')
          break
        case 'orbit':
        case 'spill':
          if (index === 1) this.eastOrbit(type === 'spill')
          this.jackpot('orbit', index)
          break
        case 'ramp':
          this.transfer(index)
          this.jackpot('ramp', index)
          if (this.mode === 'phase') this.pair(id, index)
          break
        case 'hold':
          this.pairTime = 6
          this.heldId = id
          break
        case 'dispatch':
          if (attempt?.kind === 'cross') this.deliver(true)
          if (this.phaseReady) this.startPhase()
          else this.jackpot('dispatch', 0)
          break
      }
    }
    this.equipment()
  }
}

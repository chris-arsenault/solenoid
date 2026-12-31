import type { Cue, Play, Switch } from './events'
import { Physics } from './physics'

type Shot = 'orbit' | 'ramp'
type Stage = 'fuses' | 'lock' | 'ramp' | 'core' | 'surge'

const points: Partial<Record<Switch, number>> = {
  sling: 250,
  spinner: 2500,
  pop: 1500,
  zinger: 5000,
  inlane: 1000,
  outlane: 5000,
  fuse: 10000,
  lane: 5000,
  core: 15000,
  orbit: 25000,
  ramp: 30000,
}

export class Game {
  physics!: Physics
  left = false
  right = false
  score = 0
  ball = 1
  gameOver = false
  stage: Stage = 'fuses'
  jackpot: Shot | 'core' = 'orbit'
  pot = 250000
  lanes = [false, false, false]
  skill = 0
  bonusX = 1
  charge = 0
  power = 0
  save = 0
  tilted = false
  extra = false
  comboShot: Shot | null = null
  comboTime = 0
  message = ''

  private messageTime = 0
  private bonus = 0
  private shake = 0
  private combos = 0
  private chain = 0
  private drains = 0
  private launches: number[] = []

  constructor(private play: Play) {
    this.start()
  }

  start() {
    this.physics = new Physics((...args) => this.hit(...args))
    this.stage = 'fuses'
    this.left = this.right = this.extra = this.gameOver = false
    this.ball = 1
    this.combos = this.score = this.charge = this.drains = this.messageTime = 0
    this.message = ''
    this.lanes.fill(false)
    this.pot = 250000
    this.jackpot = 'orbit'
    this.newBall()
  }

  private newBall() {
    this.tilted = this.physics.disabled = false
    this.shake = this.bonus = this.power = this.save = this.comboTime = this.chain = 0
    this.comboShot = null
    this.bonusX = 1
    this.skill = this.ball - 1
    this.launches = []
    this.physics.serve()
  }

  get goal(): string {
    if (this.gameOver) return 'GAME OVER'
    if (this.tilted) return 'TILT'
    switch (this.stage) {
      case 'fuses':
        return 'DROP FUSES ' + this.physics.fuses.filter(Boolean).length + '/4'
      case 'lock':
        return 'LOCK AT CORE'
      case 'ramp':
        return 'SHOOT RAMP'
      case 'core':
        return 'CORE FOR SURGE'
      case 'surge':
        return this.jackpot === 'core' ? 'CORE SUPER' : this.jackpot.toUpperCase() + ' JACKPOT'
    }
  }

  flip(side: 'left' | 'right', down: boolean) {
    if (down && !this[side] && !this.gameOver && !this.tilted) {
      if (side === 'left') this.lanes.push(this.lanes.shift()!)
      else this.lanes.unshift(this.lanes.pop()!)
    }
    this[side] = down
  }

  launch(power: number) {
    if (!this.physics.ready || this.gameOver || this.tilted) return
    this.physics.plunge(power)
    this.save = 10
  }

  nudge(dir: number) {
    if (!this.physics.balls.length || this.physics.ready || this.tilted) return
    this.physics.nudge(dir)
    this.shake++
    if (this.shake > 2.4) {
      this.tilted = this.physics.disabled = true
      this.save = this.power = 0
      this.launches = []
      this.announce('TILT', 'tilt')
    } else if (this.shake > 1.4) this.announce('TILT WARNING')
  }

  step(dt: number) {
    if (this.message && (this.messageTime -= dt) <= 0) this.message = ''
    if (this.gameOver) return
    this.shake = Math.max(0, this.shake - dt * 0.4)
    this.save = Math.max(0, this.save - dt)
    this.power = Math.max(0, this.power - dt)
    this.comboTime = Math.max(0, this.comboTime - dt)
    if (!this.comboTime) this.comboShot = null

    this.physics.step(dt, this.left, this.right)
    // Let physics finish removing all simultaneous drains before changing the ball list.
    if (this.drains) this.resolveDrains()
    if (this.launches.length && (this.launches[0] -= dt) <= 0) {
      this.launches.shift()
      this.physics.serve(true)
    }
  }

  private resolveDrains() {
    const lost = this.drains
    this.drains = 0
    if (this.save > 0) {
      if (this.stage !== 'surge') this.save = 0
      for (let i = 0; i < lost; i++) this.launches.push(i === 0 ? 0 : 1)
      this.announce('BALL SAVED', 'save')
      return
    }
    const live = this.physics.balls.length + this.launches.length
    if (this.stage === 'surge' && live <= 1) {
      this.stage = 'fuses'
      if (!this.tilted) this.announce('SURGE OVER')
    }
    if (live) return
    if (!this.tilted) {
      const award = this.bonus * this.bonusX
      this.score += award
      this.announce('BONUS ' + award.toLocaleString('en-US'), 'bonus')
    }
    if (this.extra) {
      this.extra = false
      this.announce('EXTRA BALL')
    } else if (this.ball < 3) {
      this.ball++
    } else {
      this.gameOver = true
      this.play('gameover')
      return
    }
    this.newBall()
  }

  private announce(message: string, cue?: Cue) {
    this.message = message
    this.messageTime = 1.6
    if (cue) this.play(cue)
  }

  private award(points: number) {
    const earned = points * (this.power > 0 ? 2 : 1)
    this.score += earned
    return earned
  }

  private hit(type: Switch, index: number, strength: number, pan: number) {
    this.play(type, strength, pan, index)
    if (type === 'drain') this.drains++
    const value = points[type]
    if (this.tilted || !value) return
    this.bonus += 500
    this.award(value)
    if (type === 'lane') {
      this.lanes[index] = true
      if (this.lanes.every(Boolean)) {
        this.lanes.fill(false)
        this.bonusX = Math.min(5, this.bonusX + 1)
        this.announce('BONUS ' + this.bonusX + 'X', 'bonus')
      }
      if (index === this.skill) {
        this.award(75000)
        this.announce('SKILL SHOT 75K', 'skill')
      }
    }
    this.skill = -1
    if (type === 'pop' && this.charge < 10 && ++this.charge === 10) this.announce('CORE LIT FOR 2X')
    if (type === 'fuse') {
      if (this.stage === 'surge') this.pot += 25000
      if (this.physics.fuses.every(Boolean)) {
        if (this.stage === 'surge') this.physics.fuses.fill(false)
        else {
          this.stage = 'lock'
          this.announce('CORE LIT', 'bonus')
        }
      }
    }
    if (type === 'ramp' || type === 'orbit') this.combo(type)
    if (this.stage === 'surge' && type === this.jackpot) {
      const superHit = type === 'core'
      const win = this.award(this.pot * (superHit ? 3 : 1))
      this.announce((superHit ? 'SUPER ' : 'JACKPOT ') + win / 1000 + 'K', 'jackpot')
      this.jackpot = type === 'orbit' ? 'ramp' : type === 'ramp' ? 'core' : 'orbit'
      this.pot += 50000
    } else if (type === 'ramp' && this.stage === 'ramp') {
      this.stage = 'core'
      this.announce('LOCK 2 LIT', 'bonus')
    } else if (type === 'core') {
      if (this.stage === 'lock') {
        this.stage = 'ramp'
        this.award(50000)
        this.announce('BALL 1 LOCKED', 'lock')
      } else if (this.stage === 'core') {
        this.stage = 'surge'
        this.jackpot = 'orbit'
        this.pot = 250000
        this.physics.fuses.fill(false)
        this.save = 10
        this.launches = [1, 1.5]
        this.announce('SURGE MULTIBALL', 'surge')
      } else if (this.charge === 10) {
        this.charge = 0
        this.power = 20
        this.announce('POWER PLAY 2X', 'power')
      }
    }
  }

  private combo(shot: Shot) {
    if (this.comboShot === shot) {
      this.award(50000 * ++this.chain)
      this.announce('COMBO ' + this.chain, 'combo')
      if (++this.combos === 3) {
        this.extra = true
        this.announce('EXTRA BALL', 'extra')
      }
    } else this.chain = 0
    this.comboTime = 6
    this.comboShot = shot === 'orbit' ? 'ramp' : 'orbit'
  }
}

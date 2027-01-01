import type { Play, Switch } from './events'
import {
  centerTriad,
  inTightCenter,
  inZone,
  missionFor,
  pullTriad,
  RANKS,
  TRANSITION_STEPS,
  triadExcess,
  type MissionDef,
  type Power,
  type Triad,
} from './missions'
import { Physics } from './physics'

export type Mode = 'single' | 'accord' | 'abyss' | 'transition' | 'victory'

const fieldMultipliers = [1, 2, 3, 5, 10] as const
const bumperScores = [1500, 3000, 5000, 8000] as const
const spinnerScores = [1000, 2500, 5000] as const
const abyssLadder = [15000, 30000, 60000, 100000, 150000] as const

function cycle(lights: boolean[], side: 'left' | 'right') {
  const from = side === 'left' ? 0 : lights.length - 1
  const to = side === 'left' ? lights.length - 1 : 0
  const [light] = lights.splice(from, 1)
  lights.splice(to, 0, light)
}

const basePoints: Partial<Record<Switch, number>> = {
  sling: 500,
  post: 1000,
  rebound: 300,
  spinner: 1000,
  pop: 1500,
  resonator: 12000,
  obelisk: 20000,
  captive: 25000,
  bridge: 10000,
  chute: 6000,
  abyssChute: 15000,
  drop: 12000,
  bank: 8000,
  lane: 6000,
  lock: 30000,
  inlane: 1500,
  outlane: 6000,
  kickback: 5000,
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

  // Triad Alignment Gauge (Aurora · Fire · Pressure)
  triad: Triad = centerTriad()
  convergences = 0
  private convergenceCooldown = 0
  private touchedPowers = new Set<Power>()

  // 9 Ranks & 17 Selectable Missions (with 2-phase support)
  rank = 0 // 0..8 index into RANKS
  rankPips = 0 // 0..2 toward next rank (3 promotes)
  completedMissions = 0
  selectedSlot: 0 | 1 | 2 | 3 = 0
  activeMission: MissionDef | null = null
  missionPhase: 1 | 2 = 1
  missionProgress = 0
  stability = 100
  obeliskFaces: [boolean, boolean, boolean] = [false, false, false]

  // All 6 Target Banks (18 targets) + Heat-Vein Chute + Outlane Extra Ball
  leftHazardTargets: [boolean, boolean, boolean] = [false, false, false] // bank 0..2 (Spire Ward)
  accordTargets: [boolean, boolean, boolean] = [false, false, false] // bank 3..5 (Mission Select)
  chronicleTargets: [boolean, boolean, boolean] = [false, false, false] // bank 6..8 (Commendations)
  rightHazardTargets: [boolean, boolean, boolean] = [false, false, false] // bank 9..11 (Shelf Collapse)
  chuteLights = [false, false, false, false, false, false] // chute 0..5 (6-light Heat-Vein Chute)
  outlaneExtraLit = false

  // Escalating Table Upgrades & Ladders
  fieldMultIndex = 0 // 0..4 => 1x, 2x, 3x, 5x, 10x
  bumperTier = 0 // 0..3 => 1.5k, 3k, 5k, 8k
  spinnerTier = 0 // 0..2 => 1k, 2.5k, 5k
  commendationLevel = 0 // 0..3 => 100k, Center Post, Extra Ball
  abyssStep = 0 // 0..5 => 15k, 30k, 60k, 100k, 150k BREACH + Abyss Collapse 3-Ball!

  // 3 Multiballs & 8-Step Maelstrom Wizard (THE TRANSITION)
  accordPlayed = false
  abyssPlayed = false
  transitionReady = false
  transitionSteps = [false, false, false, false, false, false, false, false]
  transitionProgress = [0, 0, 0, 0, 0, 0, 0, 0]
  private transitionStep6Flags: [boolean, boolean] = [false, false] // [captive, obelisk]
  pot = 0
  jackpots: [boolean, boolean] = [false, false]
  superLit = false
  combo = 0
  comboTime = 0

  private messageTime = 0
  private priority = 0
  private bonus = 0
  private shake = 0
  private commendationExtraAwarded = false
  private outlaneExtraAwarded = false
  private snowdriftCleared = false
  private opening = false
  private multiSave = false

  constructor(private play: Play) {
    this.start()
  }

  get rankName() {
    return RANKS[Math.min(this.rank, RANKS.length - 1)]
  }
  get fieldMult() {
    return fieldMultipliers[this.fieldMultIndex]
  }
  get totalMult() {
    return this.fieldMult + (inZone(this.triad, 'center') ? 1 : 0)
  }
  get queuedMission() {
    return missionFor(this.rank, this.selectedSlot)
  }
  get excess() {
    return triadExcess(this.triad)
  }
  get aligned() {
    return this.activeMission
      ? inZone(this.triad, this.activeMission.zone)
      : inZone(this.triad, 'center')
  }
  get missionGoal() {
    if (!this.activeMission) return 0
    return this.missionPhase === 2 && this.activeMission.phase2Goal
      ? this.activeMission.phase2Goal
      : this.activeMission.goal
  }
  get missionHint() {
    if (!this.activeMission) return ''
    return this.missionPhase === 2 && this.activeMission.phase2Hint
      ? this.activeMission.phase2Hint
      : this.activeMission.hint
  }
  get transitionStage() {
    let done = 0
    for (const s of this.transitionSteps) if (s) done++
    return done
  }
  get transitionNextStep() {
    const idx = this.transitionSteps.findIndex((s) => !s)
    return idx === -1 ? 7 : idx
  }

  start() {
    this.physics = new Physics((...args) => this.hit(...args))
    this.left = this.right = this.extra = this.gameOver = false
    this.commendationExtraAwarded = false
    this.outlaneExtraAwarded = false
    this.snowdriftCleared = false
    this.ball = 1
    this.score = this.messageTime = this.pot = this.convergences = 0
    this.message = ''
    this.lanes.fill(false)
    this.leftHazardTargets.fill(false)
    this.accordTargets.fill(false)
    this.chronicleTargets.fill(false)
    this.rightHazardTargets.fill(false)
    this.chuteLights.fill(false)
    this.outlaneExtraLit = false
    this.rank = 0
    this.rankPips = 0
    this.completedMissions = 0
    this.selectedSlot = 0
    this.activeMission = null
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.obeliskFaces = [false, false, false]
    this.fieldMultIndex = 0
    this.bumperTier = 0
    this.spinnerTier = 0
    this.commendationLevel = 0
    this.abyssStep = 0
    this.accordPlayed = false
    this.abyssPlayed = false
    this.transitionReady = false
    this.transitionSteps.fill(false)
    this.transitionProgress.fill(0)
    this.transitionStep6Flags = [false, false]
    this.jackpots = [false, false]
    this.superLit = false
    this.mode = 'single'
    this.triad = centerTriad()
    this.touchedPowers.clear()
    this.convergenceCooldown = 0
    this.opening = this.multiSave = false
    this.newBall()
  }

  private newBall() {
    this.tilted = false
    this.bonus = 0
    this.bonusX = 1
    this.shake = 0
    this.save = 0
    this.combo = 0
    this.comboTime = 0
    this.opening = true
    this.multiSave = false
    this.physics.disabled = false
    this.physics.post.reset()
    if (this.physics.locked === 0) {
      this.physics.resetDrops(0)
      this.snowdriftCleared = false
    }
    this.physics.serve(false)
    this.syncHardware()
  }

  private syncHardware() {
    const p = this.physics
    p.acceptLock = this.mode === 'single' && !this.transitionReady && p.locked < 2
    p.pressureTurbulence = !this.tilted && (this.mode === 'abyss' || this.excess === 'pressure')
  }

  private say(text: string, seconds = 2.1, priority = 1) {
    if (this.messageTime > 0 && priority < this.priority) return
    this.message = text
    this.messageTime = seconds
    this.priority = priority
  }

  private award(amount: number, multiply = true) {
    if (this.tilted) return 0
    const total = Math.round(amount * (multiply ? this.totalMult : 1))
    this.score += total
    return total
  }

  private shiftTriad(power: Power, amount: number) {
    if (this.tilted) return
    const wasCenter = inTightCenter(this.triad)
    pullTriad(this.triad, power, amount)
    this.touchedPowers.add(power)
    if (
      !wasCenter &&
      inTightCenter(this.triad) &&
      this.touchedPowers.size >= 2 &&
      this.convergenceCooldown <= 0
    ) {
      this.convergenceCooldown = 6
      this.touchedPowers.clear()
      this.convergences++
      this.award(100000, true)
      this.physics.post.raise(18)
      this.play('converge', 1, 0)
      this.play('postUp', 1, 0)
      this.say('TRIAD CONVERGENCE · POST UP', 2.4, 3)
    }
    this.syncHardware()
  }

  flip(side: 'left' | 'right', down: boolean) {
    if (this.gameOver || this.tilted) return
    const prev = this[side]
    this[side] = down
    if (!down || prev) return

    if (this.physics.ready) {
      this.skill = (this.skill + (side === 'right' ? 1 : 2)) % 3
      return
    }
    cycle(this.lanes, side)
  }

  launch(power: number) {
    if (!this.gameOver && !this.tilted && this.physics.ready) {
      this.physics.plunge(power)
    }
  }

  nudge(direction: number) {
    if (this.gameOver || this.tilted || this.physics.ready) return
    this.physics.nudge(direction)
    this.shake += 1
    if (this.shake >= 3) {
      this.tilted = true
      this.physics.disabled = true
      this.activeMission = null
      this.missionPhase = 1
      this.missionProgress = 0
      this.syncHardware()
      this.play('tilt', 1, 0)
      this.say('TILT', 3, 5)
    } else {
      this.say(this.shake >= 2 ? 'DANGER · LAST WARNING' : 'WARNING', 1.2, 4)
    }
  }

  step(dt: number) {
    if (this.gameOver) return
    if (this.messageTime > 0) {
      this.messageTime = Math.max(0, this.messageTime - dt)
      if (!this.messageTime) {
        this.message = ''
        this.priority = 0
      }
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 0.42)
    if (this.save > 0) this.save = Math.max(0, this.save - dt)
    if (this.comboTime > 0) {
      this.comboTime = Math.max(0, this.comboTime - dt)
      if (!this.comboTime) this.combo = 0
    }
    if (this.convergenceCooldown > 0) {
      this.convergenceCooldown = Math.max(0, this.convergenceCooldown - dt)
    }

    // Active Mission Stability & Triad Drift (replaces Space Cadet's 1D fuel gauge).
    if (this.activeMission && !this.tilted && !this.physics.ready && this.mode === 'single') {
      const zone = this.activeMission.zone
      if (zone === 'center') {
        const leader: Power =
          this.triad.aurora >= this.triad.fire && this.triad.aurora >= this.triad.pressure
            ? 'aurora'
            : this.triad.fire >= this.triad.pressure
              ? 'fire'
              : 'pressure'
        pullTriad(this.triad, leader, 0.02 * dt)
      } else {
        for (const p of ['aurora', 'fire', 'pressure'] as const) {
          if (p !== zone) pullTriad(this.triad, p, 0.015 * dt)
        }
      }
      if (inZone(this.triad, zone)) {
        this.stability = Math.min(100, this.stability + 6 * dt)
      } else {
        const drainRate = this.excess === 'fire' ? 11 : 7.5
        this.stability = Math.max(0, this.stability - drainRate * dt)
        if (this.stability <= 0) {
          this.abortMission()
        }
      }
      this.syncHardware()
    }

    this.physics.step(dt, this.left, this.right)
    this.reconcile()
  }

  private startMission(mission: MissionDef) {
    if (this.mode !== 'single' || this.activeMission) return
    if (mission.id === 16) {
      this.startTransition()
      return
    }
    this.activeMission = mission
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.obeliskFaces = [false, false, false]
    this.accordTargets.fill(false)

    // Pre-sync progress for target-bank Phase 1 missions that start partially lit.
    if (mission.id === 5) {
      this.missionProgress = [3, 4, 5].filter((i) => this.physics.drops[i]).length
    } else if (mission.id === 8) {
      this.missionProgress = this.rightHazardTargets.filter(Boolean).length
    } else if (mission.id === 9) {
      this.missionProgress = this.leftHazardTargets.filter(Boolean).length
    }

    this.play('missionStart', 1, 0)
    this.say(mission.name + ' · HOLD ' + mission.zone.toUpperCase(), 2.8, 3)
  }

  private enterMissionPhase2() {
    const m = this.activeMission
    if (!m || m.phases !== 2 || this.missionPhase === 2) return
    const aligned = inZone(this.triad, m.zone)
    const stageBonus = Math.round(m.reward * 0.25 * (aligned ? 1.5 : 1))
    this.award(stageBonus, false)
    this.missionPhase = 2
    this.missionProgress = m.id === 11 ? this.chuteLights.filter(Boolean).length : 0
    this.stability = Math.min(100, this.stability + 25)
    this.play('missionStage', 1, 0)
    this.say(m.short + ' PHASE 2 · ' + (m.phase2Hint ?? ''), 2.8, 4)
  }

  private advanceMission(delta: number) {
    const m = this.activeMission
    if (!m || this.tilted) return
    const goal = this.missionGoal
    const aligned = inZone(this.triad, m.zone)
    const stepAward = Math.round((m.reward / (Math.max(1, goal) * 4)) * delta * (aligned ? 1.5 : 1))
    if (stepAward > 0) this.award(stepAward, false)

    this.missionProgress = Math.min(goal, this.missionProgress + delta)
    if (aligned) {
      this.stability = Math.min(100, this.stability + 10)
    }

    if (this.missionProgress >= goal) {
      if (m.phases === 2 && this.missionPhase === 1) {
        this.enterMissionPhase2()
        return
      }
      this.completeMission()
    }
  }

  private completeMission() {
    const m = this.activeMission
    if (!m) return
    const aligned = inZone(this.triad, m.zone)
    const bonus = Math.round(m.reward * (aligned ? 1.5 : 1))
    this.award(bonus, false)
    this.completedMissions++
    const earnedPips = m.pips + (aligned ? 1 : 0)
    this.activeMission = null
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.play('missionDone', 1, 0)
    this.say(m.short + ' COMPLETE ' + Math.round(bonus / 1000) + 'K', 2.6, 4)
    this.addRankPips(earnedPips)
    this.checkTransitionReady()
  }

  private abortMission() {
    if (!this.activeMission) return
    const name = this.activeMission.short
    this.activeMission = null
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.play('missionAbort', 1, 0)
    this.say(name + ' LOST ALIGNMENT', 2.2, 3)
  }

  private addRankPips(pips: number) {
    this.rankPips += pips
    while (this.rankPips >= 3 && this.rank < RANKS.length - 1) {
      this.rankPips -= 3
      this.rank++
      const promo = 250000 * this.rank
      this.award(promo, false)
      this.physics.post.raise(20)
      this.play('rankUp', 1, 0)
      this.play('postUp', 1, 0)
      this.say('RANK UP · ' + this.rankName, 3.2, 5)
    }
    if (this.rank >= RANKS.length - 1) this.rankPips = 3
  }

  private checkTransitionReady() {
    if (
      this.rank >= 7 ||
      (this.accordPlayed && this.abyssPlayed && this.completedMissions >= 6)
    ) {
      if (!this.transitionReady) {
        this.transitionReady = true
        this.say('BRIDGE OR ABYSS LIT · THE TRANSITION!', 3.2, 4)
      }
    }
  }

  private releaseGravityLock() {
    this.physics.releaseLock()
    this.physics.resetDrops(0)
    this.snowdriftCleared = false
  }

  private startAccordMultiball() {
    this.mode = 'accord'
    this.accordPlayed = true
    this.pot = 300000 + this.rank * 40000
    this.jackpots = [false, false]
    this.superLit = false
    this.multiSave = true
    this.save = 9
    this.releaseGravityLock()
    const needed = Math.max(0, 2 - this.physics.live)
    for (let i = 0; i < needed; i++) this.physics.serve(true)
    this.play('accord', 1, 0)
    this.say('FLIPPER ACCORD · 2-BALL MULTIBALL!', 3, 5)
    this.syncHardware()
  }

  private startAbyssMultiball() {
    this.mode = 'abyss'
    this.abyssPlayed = true
    this.pot = 400000 + this.rank * 50000
    this.jackpots = [false, false]
    this.superLit = false
    this.multiSave = true
    this.save = 10
    this.releaseGravityLock()
    const needed = Math.max(0, 3 - this.physics.live)
    for (let i = 0; i < needed; i++) this.physics.serve(true)
    this.play('abyss', 1, 0)
    this.say('150K BREACH · ABYSS COLLAPSE 3-BALL!', 3.2, 5)
    this.syncHardware()
  }

  private startTransition() {
    this.mode = 'transition'
    this.transitionReady = false
    this.activeMission = null
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.transitionSteps.fill(false)
    this.transitionProgress.fill(0)
    this.transitionStep6Flags = [false, false]
    this.pot = 500000
    this.jackpots = [false, false]
    this.superLit = false
    this.multiSave = true
    this.save = 12
    this.releaseGravityLock()
    const needed = Math.max(0, 3 - this.physics.live)
    for (let i = 0; i < needed; i++) this.physics.serve(true)
    this.physics.post.raise(22)
    this.play('transition', 1, 0)
    this.play('postUp', 1, 0)
    this.say('THE TRANSITION · 8-STEP MAELSTROM!', 3.4, 5)
    this.syncHardware()
  }

  private completeTransitionStep(index: number) {
    if (this.mode !== 'transition' || this.transitionSteps[index]) return
    this.transitionSteps[index] = true
    this.transitionProgress[index] = TRANSITION_STEPS[index].goal
    if (index === 7) {
      this.award(2500000, false)
      this.mode = 'victory'
      this.multiSave = true
      this.save = Math.max(this.save, 10)
      const needed = Math.max(0, 3 - this.physics.live)
      for (let i = 0; i < needed; i++) this.physics.serve(true)
      this.physics.post.raise(20)
      this.addRankPips(3)
      this.play('victory', 1, 0)
      this.say('THE BERG ENDURES! +2.5M VICTORY!', 4.2, 5)
      this.syncHardware()
      return
    }
    this.award(150000, false)
    const done = this.transitionStage
    if (this.transitionSteps.slice(0, 7).every(Boolean)) {
      this.play('super', 1, 0)
      this.say('7/8 SEALS · SHOOT ABYSSAL CHUTE!', 3.2, 5)
    } else {
      this.play('missionStage', 1, 0)
      this.say('SEAL ' + done + '/8 · ' + TRANSITION_STEPS[index].short, 2.2, 4)
    }
  }

  private progressTransitionStep(index: number, delta = 1) {
    if (this.mode !== 'transition' || this.transitionSteps[index]) return
    const goal = TRANSITION_STEPS[index].goal
    this.transitionProgress[index] = Math.min(goal, this.transitionProgress[index] + delta)
    if (this.transitionProgress[index] >= goal) {
      this.completeTransitionStep(index)
    }
  }

  private collectJackpot(side: 0 | 1, labelText: string) {
    if (this.jackpots[side]) return false
    this.jackpots[side] = true
    const paid = this.award(this.pot, false)
    this.pot = Math.min(1500000, this.pot + 75000)
    this.play('jackpot', 1, side ? 0.8 : -0.8)
    if (this.jackpots[0] && this.jackpots[1]) {
      this.superLit = true
      const target = this.mode === 'accord' ? 'ABYSSAL CHUTE' : 'AURORA BRIDGE'
      this.say(
        'TRIPLE SUPER AT ' + target + ' ' + Math.round((this.pot * 3) / 1000) + 'K!',
        2.8,
        4,
      )
    } else {
      this.say(labelText + ' JACKPOT ' + Math.round(paid / 1000) + 'K', 2.2, 4)
    }
    return true
  }

  private collectSuper() {
    if (!this.superLit) return false
    this.superLit = false
    this.jackpots = [false, false]
    const paid = this.award(this.pot * 3, false)
    this.play('super', 1, 0)
    this.say('TRIPLE SUPER JACKPOT ' + Math.round(paid / 1000) + 'K!', 2.8, 5)
    return true
  }

  private hit(type: Switch, index: number, strength: number, pan: number, _ballId: number) {
    if (type === 'drain') {
      this.onDrain()
      return
    }
    this.play(type, strength, pan, index)
    if (this.tilted) return

    if (type === 'launch') return
    if (type === 'entry') {
      if (this.opening) {
        this.save = Math.max(this.save, 10)
      }
      return
    }

    // Score base switch award (with Aurora Excess self-blur glare halving Aurora switches).
    let base = basePoints[type] ?? 0
    if (type === 'pop') base = bumperScores[this.bumperTier]
    if (type === 'spinner') base = spinnerScores[this.spinnerTier]
    if (type === 'bridge') base = index === 2 ? 30000 : index === 1 ? 10000 : 5000
    if (type === 'abyssChute') base = 0 // Scored via 5-step escalating Abyssal ladder below

    const isAuroraSwitch =
      type === 'lane' ||
      type === 'resonator' ||
      type === 'bridge' ||
      (type === 'spinner' && index === 0) ||
      (type === 'bank' && index < 6) ||
      (type === 'obelisk' && index === 0)

    if (isAuroraSwitch && this.excess === 'aurora') base = Math.round(base * 0.5)
    if (base > 0) {
      this.award(base, true)
      this.bonus += 500
    }

    switch (type) {
      case 'upper': {
        if (this.opening) {
          this.opening = false
          this.award(25000, false)
          this.play('skill', 1, pan)
          this.say('SOFT PLUNGE · UPPER TERRACE SHOT!', 2.2, 3)
        }
        break
      }

      case 'lane': {
        this.shiftTriad('aurora', 0.08)
        if (this.opening) {
          this.opening = false
          const matched = index === this.skill
          if (matched) {
            this.award(75000, false)
            this.play('skill', 1, pan)
          }
          if (index === 0) {
            this.physics.kickbacks[0] = true
            this.say(matched ? 'SKILL 75K · LEFT KICKBACK!' : 'SPIRE WARD ARMED', 2.2, 3)
          } else if (index === 1) {
            this.physics.post.raise(18)
            this.play('postUp', 1, 0)
            this.say(matched ? 'SKILL 75K · CENTER POST UP!' : 'CENTER POST UP 18S', 2.2, 3)
          } else {
            this.physics.kickbacks[1] = true
            this.say(matched ? 'SKILL 75K · RIGHT KICKBACK!' : 'SHELF BYPASS ARMED', 2.2, 3)
          }
        }
        this.lanes[index] = true
        const completed = this.lanes.every(Boolean)
        if (completed) {
          this.lanes.fill(false)
          if (this.bonusX < 5) this.bonusX++
          if (this.bumperTier < 3) {
            this.bumperTier++
            this.play('upgrade', 1, 0)
          }
          this.award(50000, true)
          this.say(
            'VENTS TIER ' + (this.bumperTier + 1) + ' · BONUS ' + this.bonusX + 'X',
            2.2,
            3,
          )
        }

        // Mission & Transition progress
        if (this.mode === 'transition') {
          this.progressTransitionStep(2, 1)
        } else if (this.activeMission) {
          if (this.activeMission.id === 1 || this.activeMission.id === 13) {
            this.advanceMission(1)
          } else if (this.activeMission.id === 6 && this.missionPhase === 1) {
            if (completed) this.enterMissionPhase2()
            else this.advanceMission(1)
          }
        }
        this.syncHardware()
        break
      }

      case 'pop': {
        this.shiftTriad('fire', 0.035)
        if (this.activeMission) {
          if (
            this.activeMission.id === 2 ||
            (this.activeMission.id === 6 && this.missionPhase === 2)
          ) {
            this.advanceMission(1)
          }
        }
        break
      }

      case 'resonator': {
        this.shiftTriad('aurora', 0.15)
        if (this.mode === 'victory') {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY RESONATOR 250K!', 1.8, 3)
        } else {
          this.say('HARP RESONATOR', 1.4, 2)
        }
        if (this.activeMission?.id === 12) this.advanceMission(1)
        break
      }

      case 'spinner': {
        this.shiftTriad(index === 0 ? 'aurora' : 'fire', 0.015)
        if (this.mode === 'transition') {
          this.progressTransitionStep(5, 1)
        } else if (this.activeMission?.id === 11 && this.missionPhase === 1) {
          this.advanceMission(1)
        }
        break
      }

      case 'chute': {
        this.opening = false
        this.shiftTriad('fire', 0.045)
        if (index >= 0 && index < 6) {
          this.chuteLights[index] = true
        }
        // 6-Light Heat-Vein Chute ALWAYS pumps +12 stability per lit light!
        this.stability = Math.min(100, this.stability + 12)

        const allSix = this.chuteLights.every(Boolean)
        if (allSix) {
          this.stability = 100
          this.outlaneExtraLit = true
          this.chuteLights.fill(false)
          this.award(75000, true)
          this.play('upgrade', 1, pan)
          this.say('HEAT-VEIN FULL · OUTLANE EXTRA LIT!', 2.6, 4)
        }

        if (this.mode === 'accord' && index === 5) {
          this.collectJackpot(1, 'HEAT-VEIN')
        } else if (this.mode === 'victory' && index === 5) {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY HEAT-VEIN 250K!', 1.8, 3)
        } else if (this.mode === 'transition') {
          this.progressTransitionStep(2, 1)
          if (index === 5) this.completeTransitionStep(3)
        } else if (this.activeMission) {
          if (this.activeMission.id === 13) {
            this.advanceMission(1)
          } else if (this.activeMission.id === 11 && this.missionPhase === 2) {
            if (allSix) {
              this.completeMission()
            } else {
              this.missionProgress = this.chuteLights.filter(Boolean).length
            }
          }
        }
        break
      }

      case 'bridge': {
        this.opening = false
        this.shiftTriad('aurora', index === 2 ? 0.14 : index === 1 ? 0.05 : 0.04)
        if (index !== 2) break

        this.combo = this.comboTime > 0 ? this.combo + 1 : 1
        this.comboTime = 6.5
        if (this.combo >= 2) {
          const cb = 35000 * this.combo
          this.award(cb, true)
          this.play('combo', 1, pan)
          this.say(this.combo + 'X BRIDGE COMBO', 1.6, 2)
        }

        if (this.mode === 'accord') {
          this.collectJackpot(0, 'AURORA BRIDGE')
        } else if (this.mode === 'abyss') {
          if (this.superLit) this.collectSuper()
          else this.say('AURORA BRIDGE · LIGHT BOTH JACKPOTS!', 1.8, 2)
        } else if (this.mode === 'transition') {
          this.completeTransitionStep(4)
        } else if (this.mode === 'victory') {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY BRIDGE 250K!', 1.8, 3)
        } else if (this.mode === 'single') {
          if (this.transitionReady) {
            this.startTransition()
          } else if (this.physics.locked >= 2) {
            this.startAccordMultiball()
          } else if (!this.activeMission) {
            this.startMission(this.queuedMission)
          } else if (this.activeMission) {
            if (this.activeMission.id === 0) {
              this.advanceMission(1)
            } else if (
              (this.activeMission.id === 9 || this.activeMission.id === 15) &&
              this.missionPhase === 2
            ) {
              this.advanceMission(1)
            }
          }
        }
        this.syncHardware()
        break
      }

      case 'abyssChute': {
        this.opening = false
        this.shiftTriad('pressure', 0.2)

        if (this.mode === 'accord') {
          if (this.superLit) {
            this.collectSuper()
          } else {
            this.award(30000, true)
            this.say('ABYSS CHUTE · COLLECT BOTH JACKPOTS!', 1.8, 2)
          }
          break
        }

        if (this.mode === 'transition') {
          if (this.transitionSteps.slice(0, 7).every(Boolean)) {
            this.completeTransitionStep(7)
          } else {
            this.award(40000, true)
            this.say('COMPLETE ALL 7 SEALS FIRST!', 1.8, 3)
          }
          break
        }

        if (this.mode === 'victory') {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY ABYSSAL 250K!', 1.8, 3)
          break
        }

        if (this.mode === 'abyss') {
          this.award(50000, true)
          this.say('ABYSS SURGE 50K', 1.6, 2)
          break
        }

        // Single-ball play: check Transition first, then resolve active mission, then 5-step ladder.
        if (this.transitionReady) {
          this.startTransition()
          break
        }

        if (this.activeMission) {
          const id = this.activeMission.id
          if (
            ((id === 5 || id === 7 || id === 8) && this.missionPhase === 2) ||
            id === 13 ||
            id === 14
          ) {
            this.advanceMission(1)
          }
        }

        // 5-Step Escalating Abyssal Pressure Chute
        if (this.abyssStep < 5) {
          this.abyssStep++
          const reward = abyssLadder[this.abyssStep - 1]
          if (this.abyssStep === 5) {
            this.award(reward, false)
            this.play('breach', 1, pan)
            this.startAbyssMultiball()
          } else {
            this.award(reward, true)
            this.say(
              'ABYSS STEP ' + this.abyssStep + '/5 · ' + Math.round(reward / 1000) + 'K',
              2.0,
              3,
            )
          }
        }
        this.syncHardware()
        break
      }

      case 'obelisk': {
        this.opening = false
        const facePower: Power = index === 0 ? 'aurora' : index === 1 ? 'fire' : 'pressure'
        this.shiftTriad(facePower, index === 2 ? 0.18 : 0.16)

        if (this.mode === 'abyss') {
          this.collectJackpot(0, 'OBELISK')
        } else if (this.mode === 'transition') {
          if (!this.transitionStep6Flags[1]) {
            this.transitionStep6Flags[1] = true
            this.progressTransitionStep(6, 1)
          }
        } else if (this.mode === 'victory') {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY OBELISK 250K!', 1.8, 3)
        } else if (this.mode === 'single') {
          if (this.physics.locked >= 2) {
            this.startAccordMultiball()
            break
          }
          if (this.activeMission) {
            if (this.activeMission.id === 7 && this.missionPhase === 1) {
              if (index >= 0 && index < 3 && !this.obeliskFaces[index]) {
                this.obeliskFaces[index] = true
                this.advanceMission(1)
              }
            } else if (this.activeMission.id === 10 && this.missionPhase === 2) {
              this.advanceMission(1)
            }
          }
        }
        break
      }

      case 'captive': {
        this.opening = false
        this.shiftTriad('fire', 0.16)

        if (this.mode === 'abyss') {
          this.collectJackpot(1, 'FIRE-CORE')
        } else if (this.mode === 'transition') {
          if (!this.transitionStep6Flags[0]) {
            this.transitionStep6Flags[0] = true
            this.progressTransitionStep(6, 1)
          }
        } else if (this.mode === 'victory') {
          this.award(250000, false)
          this.play('jackpot', 1, pan)
          this.say('VICTORY FIRE-CORE 250K!', 1.8, 3)
        } else if (this.activeMission) {
          if (this.activeMission.id === 4) {
            this.advanceMission(3)
          } else if (this.activeMission.id === 10 && this.missionPhase === 1) {
            this.advanceMission(1)
          }
        }
        break
      }

      case 'drop': {
        const isSnowdrift = index < 3
        this.shiftTriad(isSnowdrift ? 'pressure' : 'fire', 0.09)

        if (this.mode === 'transition') {
          this.progressTransitionStep(0, 1)
        } else if (this.activeMission) {
          if (this.activeMission.id === 3 || this.activeMission.id === 4) {
            this.advanceMission(1)
          } else if (!isSnowdrift && this.activeMission.id === 5 && this.missionPhase === 1) {
            const downed = [3, 4, 5].filter((i) => this.physics.drops[i]).length
            this.missionProgress = downed
            if (inZone(this.triad, this.activeMission.zone)) {
              this.stability = Math.min(100, this.stability + 8)
            }
          }
        }

        if (isSnowdrift) {
          // Snowdrift Multiplier Drops (0..2)
          if (
            !this.snowdriftCleared &&
            this.physics.drops[0] &&
            this.physics.drops[1] &&
            this.physics.drops[2]
          ) {
            this.snowdriftCleared = true
            if (this.fieldMultIndex < fieldMultipliers.length - 1) {
              this.fieldMultIndex++
              this.play('multiplier', 1, 0)
              this.say('FIELD ' + this.fieldMult + 'X · GRAVITY LOCK OPEN!', 2.6, 3)
            } else {
              this.award(100000, false)
              this.play('multiplier', 1, 0)
              this.say('MAX 10X · GRAVITY LOCK OPEN!', 2.4, 3)
            }
            if (this.mode !== 'single') {
              this.physics.resetDrops(0)
              this.snowdriftCleared = false
            }
          }
        } else {
          // Forge Booster Drops (3..5)
          if (this.physics.drops[3] && this.physics.drops[4] && this.physics.drops[5]) {
            if (this.spinnerTier < 2) this.spinnerTier++
            this.award(75000, true)
            this.physics.resetDrops(1)
            this.play('booster', 1, pan)
            this.say(
              'FORGE BOOST · SPINNERS ' +
                (spinnerScores[this.spinnerTier] / 1000).toFixed(
                  spinnerScores[this.spinnerTier] % 1000 ? 1 : 0,
                ) +
                'K!',
              2.4,
              3,
            )
            if (this.activeMission?.id === 5 && this.missionPhase === 1) {
              this.enterMissionPhase2()
            }
          }
        }
        this.syncHardware()
        break
      }

      case 'bank': {
        if (this.mode === 'transition') {
          this.progressTransitionStep(1, 1)
        } else if (this.activeMission && (this.activeMission.id === 3 || this.activeMission.id === 4)) {
          this.advanceMission(1)
        }

        if (index < 3) {
          // Bank 0..2: Spire Ward Hazards -> Left Outlane Kickback
          this.shiftTriad('aurora', 0.06)
          this.leftHazardTargets[index] = true
          if (this.leftHazardTargets.every(Boolean)) {
            this.leftHazardTargets.fill(false)
            this.physics.kickbacks[0] = true
            this.award(60000, true)
            this.say('SPIRE WARD · LEFT KICKBACK ARMED!', 2.4, 3)
            if (this.activeMission?.id === 9 && this.missionPhase === 1) {
              this.enterMissionPhase2()
            }
          } else if (this.activeMission?.id === 9 && this.missionPhase === 1) {
            this.missionProgress = this.leftHazardTargets.filter(Boolean).length
            if (inZone(this.triad, this.activeMission.zone)) {
              this.stability = Math.min(100, this.stability + 8)
            }
          }
        } else if (index < 6) {
          // Bank 3..5: Accord Mission Select
          const slotIdx = (index - 3) as 0 | 1 | 2
          this.shiftTriad('aurora', 0.06)
          this.accordTargets[slotIdx] = true
          if (this.accordTargets.every(Boolean)) {
            this.selectedSlot = 3
            this.say('★ SPECIAL · ' + this.queuedMission.short, 2.2, 2)
          } else {
            this.selectedSlot = slotIdx
            this.say('SELECT · ' + this.queuedMission.short, 1.8, 2)
          }
        } else if (index < 9) {
          // Bank 6..8: Chronicle Commendations
          const ci = index - 6
          this.shiftTriad('pressure', 0.07)
          this.chronicleTargets[ci] = true
          if (this.chronicleTargets.every(Boolean)) {
            this.chronicleTargets.fill(false)
            this.commendationLevel = Math.min(3, this.commendationLevel + 1)
            if (this.commendationLevel === 1) {
              this.award(100000, false)
              this.play('commendation', 1, pan)
              this.say('COMMENDATION I · +100K!', 2.6, 4)
            } else if (this.commendationLevel === 2) {
              this.award(150000, false)
              this.physics.post.raise(20)
              this.play('commendation', 1, pan)
              this.play('postUp', 1, 0)
              this.say('COMMENDATION II · 150K + POST UP!', 2.8, 4)
            } else {
              if (!this.commendationExtraAwarded) {
                this.commendationExtraAwarded = true
                this.extra = true
                this.play('extra', 1, 0)
                this.say('COMMENDATION III · EXTRA BALL!', 3.2, 5)
              } else {
                this.award(250000, false)
                this.play('extra', 1, 0)
                this.say('COMMENDATION III · +250K!', 2.8, 4)
              }
            }
          }
        } else {
          // Bank 9..11: Shelf Collapse Hazards -> Right Outlane Kickback
          const ri = index - 9
          this.shiftTriad('fire', 0.06)
          this.rightHazardTargets[ri] = true
          if (this.rightHazardTargets.every(Boolean)) {
            this.rightHazardTargets.fill(false)
            this.physics.kickbacks[1] = true
            this.award(60000, true)
            this.say('SHELF BYPASS · RIGHT KICKBACK ARMED!', 2.4, 3)
            if (this.activeMission?.id === 8 && this.missionPhase === 1) {
              this.enterMissionPhase2()
            }
          } else if (this.activeMission?.id === 8 && this.missionPhase === 1) {
            this.missionProgress = this.rightHazardTargets.filter(Boolean).length
            if (inZone(this.triad, this.activeMission.zone)) {
              this.stability = Math.min(100, this.stability + 8)
            }
          }
        }
        this.syncHardware()
        break
      }

      case 'lock': {
        this.opening = false
        this.shiftTriad('pressure', 0.14)
        this.play('lockBall', 1, pan)
        const count = this.physics.locked
        if (count >= 2) {
          this.say('2 LOCKED · BRIDGE OR OBELISK!', 2.8, 4)
        } else {
          this.say('BALL 1 LOCKED IN GRAVITY ALLEY', 2.4, 3)
        }
        this.physics.resetDrops(0)
        this.snowdriftCleared = false
        this.physics.serve(true)
        this.syncHardware()
        break
      }

      case 'inlane': {
        if (this.mode === 'transition') {
          this.progressTransitionStep(2, 1)
        } else if (this.activeMission?.id === 13) {
          this.advanceMission(1)
        }
        break
      }

      case 'outlane': {
        if (this.outlaneExtraLit) {
          this.outlaneExtraLit = false
          if (!this.outlaneExtraAwarded) {
            this.outlaneExtraAwarded = true
            this.extra = true
            this.play('extra', 1, pan)
            this.say('LIT OUTLANE · EXTRA BALL!', 3.2, 5)
          } else {
            this.award(150000, false)
            this.play('extra', 1, pan)
            this.say('LIT OUTLANE · +150K!', 2.4, 4)
          }
        }
        if (this.mode === 'transition') {
          this.progressTransitionStep(2, 1)
        } else if (this.activeMission?.id === 13) {
          this.advanceMission(1)
        }
        break
      }

      case 'kickback': {
        this.say(index === 0 ? 'SPIRE WARD SAVE!' : 'SHELF BYPASS SAVE!', 1.8, 3)
        if (this.activeMission?.id === 14) {
          this.advanceMission(1)
        }
        break
      }

      case 'post': {
        this.say('HEARTH SEAL SAVE!', 1.2, 2)
        if (this.activeMission?.id === 15 && this.missionPhase === 1) {
          this.advanceMission(1)
        }
        break
      }

      case 'sling':
      case 'rebound': {
        if (this.activeMission?.id === 15 && this.missionPhase === 1) {
          this.advanceMission(1)
        }
        break
      }

      default:
        break
    }
  }

  private onDrain() {
    this.play('drain', 1, 0)
    if (!this.tilted && this.save > 0) {
      if (!this.multiSave) this.save = 0
      this.physics.serve(true)
      this.play('save', 1, 0)
      this.say('BALL SAVED', 1.8, 3)
      return
    }
    if (this.mode !== 'single' && this.physics.live <= 1) {
      if (this.mode === 'abyss') this.abyssStep = 0
      this.mode = 'single'
      this.multiSave = false
      this.superLit = false
      this.jackpots = [false, false]
      this.checkTransitionReady()
      this.syncHardware()
    }
    if (this.physics.live > 0 || this.physics.pending > 0) return

    // End of ball
    const turnBonus = this.tilted ? 0 : this.bonus * this.bonusX
    if (turnBonus > 0) {
      this.score += turnBonus
      this.play('bonus', 1, 0)
    }

    // Per-ball resets; ranks, missions, upgrades, locks & chute/bank state persist!
    this.fieldMultIndex = 0
    this.activeMission = null
    this.missionPhase = 1
    this.missionProgress = 0
    this.stability = 100
    this.outlaneExtraLit = false

    if (this.extra) {
      this.extra = false
      this.say('SHOOT AGAIN · EXTRA BALL', 2.6, 4)
      this.newBall()
      return
    }
    if (this.ball >= 3) {
      this.gameOver = true
      this.physics.cancelServes()
      this.play('gameover', 1, 0)
      this.say('GAME OVER', 4, 5)
      return
    }
    this.ball++
    this.newBall()
  }

  private reconcile() {
    if (
      this.physics.live === 0 &&
      !this.gameOver &&
      !this.physics.ready &&
      this.physics.pending === 0
    ) {
      this.onDrain()
    }
  }

  get goal() {
    if (this.gameOver) return 'GAME OVER'
    if (this.tilted) return 'TILT'
    if (this.physics.ready) return 'PLUNGE TO LAUNCH'
    if (this.mode === 'transition') {
      const done = this.transitionStage
      if (this.transitionSteps.slice(0, 7).every(Boolean)) {
        return 'TRANSITION 7/8 · SHOOT ABYSSAL CHUTE!'
      }
      return 'TRANSITION ' + done + '/8 · ' + TRANSITION_STEPS[this.transitionNextStep].label
    }
    if (this.mode === 'accord') {
      return this.superLit ? 'TRIPLE SUPER · ABYSSAL CHUTE' : 'ACCORD · BRIDGE & HEAT CHUTE'
    }
    if (this.mode === 'abyss') {
      return this.superLit ? 'TRIPLE SUPER · AURORA BRIDGE' : 'ABYSS · OBELISK & FIRE-CORE'
    }
    if (this.mode === 'victory') return 'VICTORY · THE BERG ENDURES'
    if (this.transitionReady) return 'BRIDGE OR ABYSS · THE TRANSITION'
    if (this.physics.locked >= 2) return '2 LOCKED · BRIDGE OR OBELISK'
    if (this.activeMission) {
      const phaseTag = this.activeMission.phases === 2 ? ' P' + this.missionPhase : ''
      return (
        this.activeMission.short +
        phaseTag +
        ' ' +
        this.missionProgress +
        '/' +
        this.missionGoal +
        ' · ' +
        this.activeMission.zone.toUpperCase()
      )
    }
    return 'AURORA BRIDGE · ' + this.queuedMission.short
  }
}

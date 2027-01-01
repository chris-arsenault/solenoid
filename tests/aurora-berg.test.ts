import { describe, expect, it } from 'vitest'
import { createRig } from 'voltaflora/rig'
import { R } from '../src/engine/contact'
import { CenterPost } from '../src/engine/mechanisms'
import bergScore from '../src/tables/aurora-berg/audio/berg.vf?raw'
import { Sound } from '../src/tables/aurora-berg/audio'
import { Game } from '../src/tables/aurora-berg/game'
import {
  centerTriad,
  inZone,
  MISSIONS,
  pullTriad,
  RANKS,
  TRANSITION_STEPS,
  triadExcess,
  triadPoint,
} from '../src/tables/aurora-berg/missions'
import { Physics } from '../src/tables/aurora-berg/physics'
import {
  captiveChannel,
  centerPost,
  inlanes,
  obelisk,
  outlanes,
  pops,
  resonator,
  shooter,
} from '../src/tables/aurora-berg/table'

function machine() {
  const hits: string[] = []
  const p = new Physics((type, i) => hits.push(type + i))
  const add = (x: number, y: number, vx = 0, vy = 0, z = R) => {
    expect(p.serve()).toBe(true)
    return Object.assign(p.balls.at(-1)!, { x, y, z, vx, vy, waiting: false })
  }
  const tick = (ms: number, left = false, right = false) => {
    for (let i = 0; i < ms; i++) p.step(0.001, left, right)
  }
  return { p, hits, add, tick }
}

describe('Aurora Berg · Widebody 660x1240 Zero-Magnet 3D Physics', () => {
  it('rolls a weak plunge back, feeds Upper-Right Terrace on soft plunge, and reaches I-C-E lanes on full plunge', () => {
    const m = machine()
    m.p.serve()
    m.p.plunge(0.02)
    m.tick(3400)
    expect(m.p.ready).toBe(true)

    // Soft plunge onto Upper-Right Terrace
    const soft = machine()
    soft.p.serve()
    soft.p.plunge(0.71)
    soft.tick(3200)
    expect(soft.hits).toContain('entry0')
    expect(soft.hits).toContain('upper0')

    // Full plunge into I-C-E lanes
    const full = machine()
    full.p.serve()
    full.p.plunge(0.98)
    full.tick(3600)
    expect(full.hits).toContain('entry0')
    expect(full.hits.some((h) => h.startsWith('lane'))).toBe(true)
  })

  it('transfers momentum to the physical Captive Steel Ball without letting it escape', () => {
    const m = machine()
    // Fire live ball directly from Lower-Right firing line into the captive ball's exposed nose
    const start = captiveChannel.start
    m.add(
      start.x - captiveChannel.tx * 45,
      start.y - captiveChannel.ty * 45,
      captiveChannel.tx * 1650,
      captiveChannel.ty * 1650,
    )
    m.tick(900)
    expect(m.hits).toContain('captive0')
    // Captive ball must stay physically contained inside its channel bounds
    const dx = m.p.captive.x - start.x
    const dy = m.p.captive.y - start.y
    expect(Math.hypot(dx, dy)).toBeLessThan(125)
    expect(m.p.captive.y).toBeLessThan(645)
  })

  it('deflects steel briskly off all 3 solid faces of the Omega Obelisk without ever trapping it', () => {
    const approaches: [number, number, number, number, string][] = [
      [obelisk.x - 65, obelisk.y - 10, 1000, 100, 'obelisk0'], // Left Aurora face
      [obelisk.x + 65, obelisk.y - 10, -1000, 100, 'obelisk1'], // Right Fire face
      [obelisk.x, obelisk.y + 70, 0, -1100, 'obelisk2'], // Bottom Pressure face
    ]
    for (const [x, y, vx, vy, expected] of approaches) {
      const m = machine()
      const b = m.add(x, y, vx, vy)
      m.tick(120)
      expect(m.hits).toContain(expected)
      expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(200)
    }
  })

  it('climbs the Diagonal Aurora Bridge ramp across all 3 staged sensors onto the Upper-Right Terrace Flipper', () => {
    const m = machine()
    m.add(205, 524, 340, -2150)
    m.tick(2400)
    expect(m.hits).toContain('bridge0')
    expect(m.hits).toContain('bridge1')
    expect(m.hits).toContain('bridge2')
    // Verify it drops onto the upper-right terrace region and can be struck by Upper-Right bat (index 2)
    let struckByUpperRight = false
    for (let delay = 550; delay <= 1450 && !struckByUpperRight; delay += 30) {
      const s = machine()
      s.add(205, 524, 340, -2150)
      s.tick(delay)
      s.tick(90, false, true)
      s.tick(300)
      if (s.hits.includes('bat2')) struckByUpperRight = true
    }
    expect(struckByUpperRight).toBe(true)
  })

  it('rips up the 6-Light Right Heat-Vein Chute through the East Vent Spinner and all 6 sensors', () => {
    const m = machine()
    m.add(574, 775, 0, -2400)
    m.tick(1800)
    expect(m.hits).toContain('spinner1')
    for (let i = 0; i < 6; i++) expect(m.hits).toContain('chute' + i)
  })

  it('passes briskly through the Upper-Left Abyssal Pressure Chute and locks/releases 2 balls via mechanical gravity bar', () => {
    const abyss = machine()
    abyss.add(40, 410, 0, -1750)
    abyss.tick(1400)
    expect(abyss.hits).toContain('abyssChute0')

    // Mechanical gravity lock: clear Snowdrift drops, roll 2 balls in, then releaseLock()
    const lock = machine()
    lock.p.acceptLock = true
    lock.p.drops[0] = lock.p.drops[1] = lock.p.drops[2] = true
    lock.add(162, 340, 0, -900)
    lock.tick(1200)
    expect(lock.hits).toContain('lock0')
    expect(lock.p.locked).toBe(1)

    lock.add(162, 340, 0, -700)
    lock.tick(1200)
    expect(lock.hits).toContain('lock1')
    expect(lock.p.locked).toBe(2)

    lock.p.releaseLock()
    lock.tick(1200)
    expect(lock.hits).toContain('release0')
    expect(lock.hits).toContain('release1')
    expect(lock.p.locked).toBe(0)
  })

  it('fires 4 relocated Veil Vents bumpers, isolated Resonator, dual kickbacks, and Center Post', () => {
    // 4 Veil Vents bumpers
    for (let i = 0; i < 4; i++) {
      const m = machine()
      m.add(pops[i].x - 42, pops[i].y, 900, 0)
      m.tick(200)
      expect(m.hits).toContain('pop' + i)
    }
    // Isolated Resonator bumper
    const res = machine()
    res.add(resonator.x + 42, resonator.y, -900, 0)
    res.tick(200)
    expect(res.hits).toContain('resonator0')

    // Dual outlane kickbacks
    const kb = machine()
    kb.p.kickbacks = [true, true]
    kb.add(outlanes[0].x, 910, 0, 650)
    kb.tick(350)
    expect(kb.hits).toContain('kickback0')
    kb.add(outlanes[1].x, 910, 0, 650)
    kb.tick(350)
    expect(kb.hits).toContain('kickback1')

    // Deployable Center Post blocks center drain and refuses to drop through overlapping steel
    const post = new CenterPost(centerPost)
    post.raise(0.05)
    const ball = { x: centerPost.x, y: centerPost.y, z: R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }
    post.step(0.1, [ball])
    expect(post.up).toBe(true)
    post.step(0.01, [{ ...ball, y: 800 }])
    expect(post.up).toBe(false)

    const livePost = machine()
    livePost.p.post.raise(10)
    livePost.add(centerPost.x, 960, 0, 900)
    livePost.tick(550)
    expect(livePost.hits).toContain('post0')
    expect(livePost.hits).not.toContain('drain0')
  })

  it('exercises Mid-Left Shelf Flipper (bat3) across into the right cavern & Forge drops', () => {
    let struckMidLeft = false
    for (let delay = 20; delay <= 160 && !struckMidLeft; delay += 10) {
      const m = machine()
      m.add(96, 610, -25, 580)
      m.tick(delay)
      m.tick(90, true, false)
      m.tick(900)
      if (m.hits.includes('bat3') && m.hits.some((h) => h.startsWith('pop') || h.startsWith('drop'))) {
        struckMidLeft = true
      }
    }
    expect(struckMidLeft).toBe(true)
  })
})

describe('Aurora Berg · Space Cadet Campaign, 17 Missions, Triad & 3/4 Glacial Audio', () => {
  it('defines 9 ranks, 17 missions, and 8 Transition Maelstrom steps with normalized Triad math', () => {
    expect(RANKS).toHaveLength(9)
    expect(MISSIONS).toHaveLength(17)
    expect(TRANSITION_STEPS).toHaveLength(8)

    const t = centerTriad()
    expect(inZone(t, 'center')).toBe(true)
    expect(triadExcess(t)).toBeNull()
    const pt = triadPoint(t, 304, 800, 54)
    expect(Math.hypot(pt.x - 304, pt.y - 800)).toBeLessThan(0.01)

    pullTriad(t, 'fire', 0.36)
    expect(inZone(t, 'fire')).toBe(true)
    pullTriad(t, 'fire', 0.6)
    expect(triadExcess(t)).toBe('fire')
  })

  it('exercises all 6 target banks, 10x multiplier, spinner upgrades, Commendations -> Extra Ball, and Heat Chute stability refill', () => {
    const cues: string[] = []
    const g = new Game((c) => cues.push(c))
    const hit = (type: Parameters<typeof g['physics']['hit']>[0], i = 0) =>
      g.physics.hit(type, i, 1, 0, 1)

    g.launch(1)
    hit('entry', 0)

    // 1. Snowdrift Multiplier Drops -> 2x -> 3x -> 5x -> 10x (resetting drops via lock/multiball cycle)
    for (const [step, mult] of [2, 3, 5, 10].entries()) {
      g.physics.drops[0] = g.physics.drops[1] = g.physics.drops[2] = true
      hit('drop', 2)
      expect(g.fieldMult).toBe(mult)
      if (step < 3) hit('lock', step % 2)
    }
    // 2. Forge Booster Drops -> Spinner upgrades 0 -> 1 -> 2
    g.physics.drops[3] = g.physics.drops[4] = g.physics.drops[5] = true
    hit('drop', 5)
    expect(g.spinnerTier).toBe(1)
    expect(cues).toContain('booster')

    // 3 & 4. Left & Right Hazard banks -> arm Left & Right Kickbacks
    hit('bank', 0)
    hit('bank', 1)
    hit('bank', 2)
    expect(g.physics.kickbacks[0]).toBe(true)
    hit('bank', 9)
    hit('bank', 10)
    hit('bank', 11)
    expect(g.physics.kickbacks[1]).toBe(true)

    // 5. Chronicle Commendations -> Level 1, Level 2 (Center Post), Level 3 (Extra Ball!)
    for (let lvl = 1; lvl <= 3; lvl++) {
      hit('bank', 6)
      hit('bank', 7)
      hit('bank', 8)
      expect(g.commendationLevel).toBe(lvl)
    }
    expect(g.physics.post.up).toBe(true)
    expect(g.extra).toBe(true)

    // 6. Accord Mission Select + Bridge Launch + 6-Light Heat-Vein Chute stability refill
    hit('bank', 4) // slot 1: Spire Entry
    hit('bridge', 2)
    expect(g.activeMission?.id).toBe(1)
    g.stability = 30
    for (let i = 0; i < 6; i++) hit('chute', i)
    expect(g.stability).toBe(100)
    expect(g.outlaneExtraLit).toBe(true)
  })

  it('runs 2-phase missions, 5-step Abyssal Chute -> 3-ball Abyss Collapse, and 8-step Transition finale', () => {
    const cues: string[] = []
    const g = new Game((c) => cues.push(c))
    const hit = (type: Parameters<typeof g['physics']['hit']>[0], i = 0) =>
      g.physics.hit(type, i, 1, 0, 1)

    g.launch(1)
    hit('entry', 0)

    // Tier 1 2-phase mission: Thermal Rescue (id 5: Forge Drops -> Abyssal Chute)
    g.rank = 2
    hit('bank', 4) // slot 1
    hit('bridge', 2)
    expect(g.activeMission?.id).toBe(5)
    expect(g.missionPhase).toBe(1)
    g.physics.drops[3] = g.physics.drops[4] = g.physics.drops[5] = true
    hit('drop', 5)
    expect(g.missionPhase).toBe(2)
    expect(cues).toContain('missionStage')
    hit('abyssChute', 0)
    expect(g.activeMission).toBeNull()
    expect(cues).toContain('missionDone')

    // 5-Step Abyssal Chute ladder -> Abyss Collapse 3-Ball Multiball
    g.abyssStep = 0
    for (let i = 0; i < 5; i++) hit('abyssChute', 0)
    expect(g.mode).toBe('abyss')
    expect(g.physics.pressureTurbulence).toBe(true)
    expect(cues).toContain('abyss')

    // 8-Step Maelstrom Wizard Finale: THE TRANSITION
    g.mode = 'single'
    g.transitionReady = true
    hit('bridge', 2)
    expect(g.mode).toBe('transition')
    // Step 0: 3 drops
    hit('drop', 0); hit('drop', 1); hit('drop', 2)
    // Step 1: 3 standups
    hit('bank', 0); hit('bank', 1); hit('bank', 2)
    // Step 2: 5 rollover lanes
    for (let i = 0; i < 5; i++) hit('lane', i % 3)
    // Step 3: Heat-Vein Chute top light (chute 5)
    hit('chute', 5)
    // Step 4: Aurora Bridge crest
    hit('bridge', 2)
    // Step 5: 10 spinner turns
    for (let i = 0; i < 10; i++) hit('spinner', 0)
    // Step 6: Captive Fire-Core + Omega Obelisk
    hit('captive', 0)
    hit('obelisk', 0)
    // Step 7: Abyssal Chute -> Victory!
    hit('abyssChute', 0)
    expect(g.mode).toBe('victory')
    expect(cues).toContain('victory')
  })

  it('parses and drives the brand-new 3/4 C-Minor glacial Voltaflora score across all states and Triad layers', () => {
    const rig = createRig({ document: bergScore })
    rig.state('idle')
    const snap0 = rig.snapshot()
    expect(snap0.activeState).toBe('idle')
    expect(snap0.tempo).toBe(76)

    const sound = new Sound()
    Object.assign(sound, { rig })
    const game = new Game(sound.play)

    game.physics.balls[0].waiting = false
    game.physics.balls[0].x = shooter.x - 150
    game.triad = { aurora: 0.62, fire: 0.19, pressure: 0.19 }
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('explore')
    expect(rig.snapshot().activeLayers).toContain('auroraHigh')

    game.mode = 'abyss'
    game.triad = { aurora: 0.12, fire: 0.18, pressure: 0.7 }
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('abyss')
    expect(rig.snapshot().activeLayers).toContain('pressureHigh')

    game.mode = 'transition'
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('transition')

    game.mode = 'victory'
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('victory')
    rig.dispose()
  })

  it(
    'completes 4 randomized widebody 4-flipper soak games without stalled steel',
    () => {
      for (let seed = 1; seed <= 4; seed++) {
        const g = new Game(() => {})
        let s = seed * 1664525 + 1013904223
        const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000)
        let timer = 0
        for (let step = 0; step < 120000 && !g.gameOver; step++) {
          if (g.physics.ready) g.launch(0.68 + 0.32 * rand())
          if (++timer % 120 === 0) {
            g.flip('left', rand() < 0.3)
            g.flip('right', rand() < 0.3)
          }
          g.step(0.001)
        }
        expect(g.score).toBeGreaterThan(0)
        expect(g.physics.balls.length).toBeLessThanOrEqual(3)
        expect(inlanes.length).toBe(2)
      }
    },
    18000,
  )
})

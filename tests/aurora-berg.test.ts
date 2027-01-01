import { describe, expect, it } from 'vitest'
import { createRig } from 'voltaflora/rig'
import { blankRack, prepare } from '../node_modules/voltaflora/src/documents/documents'
import { readDocument } from '../node_modules/voltaflora/src/documents/recipe'
import { compileSession } from '../node_modules/voltaflora/src/engine/programs'
import { pointInPolygon, ribbonPolygon } from '../src/engine/cad'
import { R } from '../src/engine/contact'
import { CenterPost } from '../src/engine/mechanisms'
import bergScore from '../src/tables/aurora-berg/audio/berg.vf?raw'
import gameSrc from '../src/tables/aurora-berg/game.ts?raw'
import physicsSrc from '../src/tables/aurora-berg/physics.ts?raw'
import rampsSrc from '../src/tables/aurora-berg/ramps.ts?raw'
import tableSrc from '../src/tables/aurora-berg/table.ts?raw'
import { Sound } from '../src/tables/aurora-berg/audio'
import type { Cue, Switch } from '../src/tables/aurora-berg/events'
import { Game } from '../src/tables/aurora-berg/game'
import {
  centerTriad,
  inTightCenter,
  inZone,
  missionFor,
  MISSIONS,
  RANKS,
  TRANSITION_STEPS,
  triadExcess,
  triadPoint,
} from '../src/tables/aurora-berg/missions'
import { Physics, type CaptiveBall } from '../src/tables/aurora-berg/physics'
import { bridgeRamp, prismRamp, veinRamp } from '../src/tables/aurora-berg/ramps'
import {
  auroraBergAssembly,
  captiveChannel,
  centerPost,
  inlanes,
  length,
  lockBayPart,
  obelisk,
  outlanes,
  pivots,
  pops,
  resonator,
  scoops,
  shooter,
  width,
} from '../src/tables/aurora-berg/table'

function prepareScore(doc: string) {
  return prepare(blankRack(), readDocument(doc)).g
}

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
  const until = (pred: () => boolean, maxMs = 4500) => {
    for (let i = 0; i < maxMs && !pred(); i++) tick(1)
    expect(pred()).toBe(true)
  }
  const feedLower = (side: 0 | 1, delayMs: number, holdMs = 85) => {
    const lane = inlanes[side]
    const b = add(lane.x, lane.y, 0, 550)
    tick(delayMs)
    tick(holdMs, side === 0, side === 1)
    return b
  }
  return { p, hits, add, tick, until, feedLower }
}

function assertCaptiveContained(c: CaptiveBall, index: 0 | 1) {
  const relX = c.x - captiveChannel.start.x
  const relY = c.y - captiveChannel.start.y
  const along = relX * captiveChannel.tx + relY * captiveChannel.ty
  const across = relX * captiveChannel.nx + relY * captiveChannel.ny
  const minS = index === 0 ? -1.5 : 25.5
  const maxS = index === 0 ? captiveChannel.length - 25.5 : captiveChannel.length + 1.5
  expect(along).toBeGreaterThanOrEqual(minS)
  expect(along).toBeLessThanOrEqual(maxS)
  expect(Math.abs(across)).toBeLessThanOrEqual(4.5)
}

describe('1. 3D Spatial CAD Assembly Validation & Zero Magnetic Traps Invariants', () => {
  it('passes 3D spatial CAD validation with 0 solid-clip, ball-pinch, blocked-approach, unmounted-part, unsealed-ramp, ramp-z-clash, or camera-occlusion violations', () => {
    const violations = auroraBergAssembly.validate()
    expect(violations).toEqual([])
    expect(() => auroraBergAssembly.assertValid()).not.toThrow()
    expect(pivots).toHaveLength(4)
  })

  it('never imports or invokes driveMagnet or seat() across table, ramps, physics, or game', () => {
    const sources: readonly [string, string][] = [
      ['table.ts', tableSrc],
      ['ramps.ts', rampsSrc],
      ['physics.ts', physicsSrc],
      ['game.ts', gameSrc],
    ]
    for (const [file, raw] of sources) {
      expect(raw.length).toBeGreaterThan(100)
      const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(code, `${file} must not reference driveMagnet`).not.toMatch(/\bdriveMagnet\b/)
      expect(code, `${file} must not invoke seat(`).not.toMatch(/\bseat\s*\(/)
    }
  })

  it('blocks perpendicular and downhill deck balls from crossing under any of the 3 sealed acrylic ramp climb polygons', () => {
    const prismClimbPoly = ribbonPolygon(prismRamp.lift)
    const bridgeClimbPoly = ribbonPolygon(bridgeRamp.rise)
    const veinClimbPoly = ribbonPolygon(veinRamp.lift)

    const m = machine()
    // Fire deck balls sideways & downhill directly against prismRamp & bridgeRamp mouths and bay walls
    m.add(168, 320, -1400, 120)
    m.add(114, 492, 950, -320) // shallow/perpendicular skim across prismRamp mouth (vy > -520)
    m.add(332, 300, 1350, 90)

    // Step across pairs so live<=3 constraint holds; test two batches
    let underCrossings = 0
    for (let t = 0; t < 1200; t++) {
      m.tick(1)
      for (const b of m.p.balls) {
        if (b.z < 25 && b.prismStage < 0 && b.bridgeStage < 0 && b.veinStage < 0) {
          if (
            pointInPolygon(b.x, b.y, prismClimbPoly) ||
            pointInPolygon(b.x, b.y, bridgeClimbPoly) ||
            pointInPolygon(b.x, b.y, veinClimbPoly)
          ) {
            underCrossings++
          }
        }
      }
    }
    expect(underCrossings).toBe(0)

    const m2 = machine()
    m2.add(332, 260, 1450, 140)
    m2.add(382, 478, -920, -290)
    m2.add(438, 478, 860, -280)
    for (let t = 0; t < 1200; t++) {
      m2.tick(1)
      for (const b of m2.p.balls) {
        if (b.z < 25 && b.prismStage < 0 && b.bridgeStage < 0 && b.veinStage < 0) {
          if (
            pointInPolygon(b.x, b.y, prismClimbPoly) ||
            pointInPolygon(b.x, b.y, bridgeClimbPoly) ||
            pointInPolygon(b.x, b.y, veinClimbPoly)
          ) {
            underCrossings++
          }
        }
      }
    }
    expect(underCrossings).toBe(0)
  })
})

describe('2. Plunge Skill-Shot & Zero-Wedge Sweep', () => {
  it('rolls a weak plunge (0.05) back, feeds Upper-Right Terrace on soft plunge (0.68), and hits E/C/I skill bands (0.76, 0.84, 0.93)', () => {
    // Weak plunge (0.05) settles back onto the shooter tip without entering playfield
    const weak = machine()
    weak.p.serve()
    weak.p.plunge(0.05)
    weak.tick(3400)
    expect(weak.p.ready).toBe(true)
    expect(weak.hits).not.toContain('entry0')

    // Soft plunge (0.68) clears entry 0, deflects via plungeDeflectorGate into Terrace Feed Pocket (upper 0)
    // onto upperRightFlipper (pivots[2] / bat 2), and awards +25K
    const softGame = new Game(() => {})
    softGame.launch(0.68)
    let sawUpper = false
    for (let t = 0; t < 4500; t++) {
      softGame.step(0.001)
      if (softGame.score >= 25000) sawUpper = true
    }
    expect(sawUpper).toBe(true)
    const softPhys = machine()
    softPhys.p.serve()
    softPhys.p.plunge(0.68)
    softPhys.until(() => softPhys.hits.includes('upper0'), 4200)
    expect(softPhys.hits).toContain('entry0')
    expect(softPhys.hits.some((h) => h.startsWith('lane'))).toBe(false)
    softPhys.until(() => softPhys.hits.includes('bat2'), 1500)
    softPhys.tick(800)
    const sb = softPhys.p.balls[0]
    expect(sb).toBeDefined()
    expect(sb.y).toBeGreaterThan(500)
    expect(Math.hypot(sb.vx, sb.vy)).toBeGreaterThan(40)

    // Verified contiguous skill-shot bands: E (0.76 -> lane 2), C (0.84 -> lane 1), and I (0.93 -> lane 0)
    const bands: readonly [power: number, lane: 0 | 1 | 2, guardCheck: (g: Game) => boolean][] = [
      [0.76, 2, (g) => g.physics.kickbacks[1]],
      [0.84, 1, (g) => g.physics.post.up],
      [0.93, 0, (g) => g.physics.kickbacks[0]],
    ]

    for (const [power, expectedLane, guardCheck] of bands) {
      const cues: Cue[] = []
      let firstLane = -1
      const g = new Game((cue, _s, _p, idx) => {
        cues.push(cue)
        if (cue === 'lane' && firstLane < 0) firstLane = idx ?? -1
      })
      // Cycle skill target via flipper input before launch until matching expectedLane
      while (g.skill !== expectedLane) {
        g.flip('right', true)
        g.flip('right', false)
      }
      g.launch(power)
      for (let t = 0; t < 4200 && firstLane < 0; t++) g.step(0.001)

      expect(firstLane).toBe(expectedLane)
      expect(cues).toContain('skill')
      // 75,000 skill shot + 6,000 lane rollover * 2x (centered Triad totalMult = 1 + 1 = 2) = 87,000+
      expect(g.score).toBeGreaterThanOrEqual(87000)
      expect(guardCheck(g)).toBe(true)
    }
  })

  it('sweeps plunge powers across 0.66..1.00 with 0 wedged or stalled balls', () => {
    for (const power of [0.66, 0.68, 0.72, 0.76, 0.80, 0.84, 0.88, 0.93, 0.97, 1.0]) {
      const m = machine()
      m.p.serve()
      m.p.plunge(power)
      let stalledFrames = 0
      for (let t = 0; t < 5000 && m.p.balls.length > 0; t++) {
        m.tick(1)
        const b = m.p.balls[0]
        if (b && !b.waiting && b.inScoop < 0 && Math.hypot(b.vx, b.vy, b.vz) < 8) {
          stalledFrames++
        } else {
          stalledFrames = 0
        }
        expect(stalledFrames, `plunge(${power}) stalled`).toBeLessThan(250)
      }
      expect(m.hits).toContain('entry0')
    }
  })
})

describe('3. 3-Ramp + 3-Tier Overpass + Dual Motorized Diverter Physics', () => {
  it('climbs West Aurora Prism Ramp (prism 0->1->2) and routes cleanly for both divertWest states', () => {
    // divertWest = false -> West Overhead Wireform return to Lower-Left Inlane (inlane 0)
    const wire = machine()
    wire.p.divertWest = false
    wire.feedLower(0, 378)
    wire.until(() => wire.hits.includes('inlane0'), 3500)
    expect(wire.p.westShelfRoute).toBe(false)
    expect(wire.hits).toEqual(expect.arrayContaining(['bat0', 'prism0', 'prism1', 'prism2', 'inlane0']))
    expect(wire.hits).not.toContain('divert0')
    expect(wire.hits.indexOf('prism0')).toBeLessThan(wire.hits.indexOf('prism1'))
    expect(wire.hits.indexOf('prism1')).toBeLessThan(wire.hits.indexOf('prism2'))
    expect(wire.hits.indexOf('prism2')).toBeLessThan(wire.hits.indexOf('inlane0'))

    // divertWest = true -> latches westShelfRoute = true, triggers divert 0, feeds Mid-Left Nightfall Shelf Flipper (bat 3)
    const shelf = machine()
    shelf.p.divertWest = true
    shelf.feedLower(0, 378)
    shelf.until(() => shelf.hits.includes('bat3'), 3400)
    expect(shelf.p.westShelfRoute).toBe(true)
    expect(shelf.hits).toEqual(
      expect.arrayContaining(['gate1', 'prism0', 'prism1', 'prism2', 'divert0', 'bat3']),
    )
    expect(shelf.hits.indexOf('prism2')).toBeLessThan(shelf.hits.indexOf('divert0'))
    expect(shelf.hits.indexOf('divert0')).toBeLessThan(shelf.hits.indexOf('bat3'))
  })

  it('climbs Aurora Sky-Bridge Overpass (bridge 0->1->2 at z >= 105 mm) onto Upper-Right Terrace Flipper (bat 2)', () => {
    const m = machine()
    const b = m.feedLower(0, 519)
    let peakZ = 0
    for (let t = 0; t < 1800 && !m.hits.includes('bridge2'); t++) {
      m.tick(1)
      if (b.z > peakZ) peakZ = b.z
    }
    expect(m.hits).toEqual(expect.arrayContaining(['bat0', 'bridge0', 'bridge1', 'bridge2']))
    expect(m.hits.indexOf('bridge0')).toBeLessThan(m.hits.indexOf('bridge1'))
    expect(m.hits.indexOf('bridge1')).toBeLessThan(m.hits.indexOf('bridge2'))
    expect(peakZ).toBeGreaterThanOrEqual(105)

    // Settles onto Upper-Right Stack Terrace Flipper (pivots[2]) and can be struck cleanly by bat 2
    m.hits.length = 0
    m.tick(450)
    m.tick(85, false, true)
    m.tick(250)
    expect(m.hits).toContain('bat2')
  })

  it('climbs East Volcanic Fire-Vein Ramp (vein 0->1->2 under bridgeRamp) and routes cleanly for both divertEast states', () => {
    // divertEast = false -> East Overhead Wireform return to Lower-Right Inlane (inlane 1)
    const wire = machine()
    wire.p.divertEast = false
    wire.feedLower(1, 390)
    wire.until(() => wire.hits.includes('inlane1'), 3500)
    expect(wire.p.eastTerraceRoute).toBe(false)
    expect(wire.hits).toEqual(expect.arrayContaining(['bat1', 'vein0', 'vein1', 'vein2', 'inlane1']))
    expect(wire.hits).not.toContain('divert1')
    expect(wire.hits.indexOf('vein0')).toBeLessThan(wire.hits.indexOf('vein1'))
    expect(wire.hits.indexOf('vein1')).toBeLessThan(wire.hits.indexOf('vein2'))
    expect(wire.hits.indexOf('vein2')).toBeLessThan(wire.hits.indexOf('inlane1'))

    // divertEast = true -> latches eastTerraceRoute = true, triggers divert 1, feeds Upper-Right Terrace Flipper (bat 2)
    const terrace = machine()
    terrace.p.divertEast = true
    terrace.feedLower(1, 390)
    terrace.until(() => terrace.hits.includes('divert1'), 2200)
    expect(terrace.p.eastTerraceRoute).toBe(true)
    terrace.hits.length = 0
    terrace.tick(395)
    terrace.tick(85, false, true)
    terrace.tick(200)
    expect(terrace.hits).toContain('bat2')
  })

  it('flies 2 balls simultaneously across bridgeRamp overpass (z ~ 123.3 mm) and veinRamp underpass (z ~ 48.8 mm) inside the sealed right bay with zero interference', () => {
    // Baseline solo trajectories + exact crossing timestamps at (x ~ 441, y ~ 214) inside sealed right bay
    const soloBridge = machine()
    const sb = soloBridge.add(378, 500, 18, -2450)
    let tBridgeCross = -1
    for (let t = 1; t <= 900; t++) {
      soloBridge.tick(1)
      if (tBridgeCross < 0 && sb.x >= 441) tBridgeCross = t
    }

    const soloVein = machine()
    const sv = soloVein.add(438, 500, 0, -2550)
    let tVeinCross = -1
    for (let t = 1; t <= 900; t++) {
      soloVein.tick(1)
      if (tVeinCross < 0 && sv.y <= 214) tVeinCross = t
    }
    expect(tBridgeCross).toBeGreaterThan(tVeinCross)
    const lead = tBridgeCross - tVeinCross
    // Advance soloBridgeEnd by the identical total elapsed window (lead + tail)
    const tail = 900
    const soloBridgeEnd = machine()
    const sbEnd = soloBridgeEnd.add(378, 500, 18, -2450)
    soloBridgeEnd.tick(lead + tail)

    // Simultaneous 2-ball crossing directly over/under (x ~ 441, y ~ 214)
    const dual = machine()
    const bBridge = dual.add(378, 500, 18, -2450)
    dual.tick(lead)
    const bVein = dual.add(438, 500, 0, -2550)

    let minPlanarDist = Infinity
    let bridgeZAtCross = 0
    let veinZAtCross = 0

    for (let t = 0; t < tail; t++) {
      dual.tick(1)
      const d2 = Math.hypot(bBridge.x - bVein.x, bBridge.y - bVein.y)
      if (d2 < minPlanarDist) {
        minPlanarDist = d2
        bridgeZAtCross = bBridge.z
        veinZAtCross = bVein.z
      }
    }

    // 2D centers overlap within < 5 mm (< 2 * R = 27 mm!) while separated vertically by > 65 mm!
    expect(minPlanarDist).toBeLessThan(5)
    expect(bridgeZAtCross).toBeGreaterThanOrEqual(110) // deck z ~ 109.8 + R = 123.3 mm
    expect(veinZAtCross).toBeGreaterThanOrEqual(45) // deck z ~ 35.3 + R = 48.8 mm
    expect(veinZAtCross).toBeLessThanOrEqual(60)
    expect(bridgeZAtCross - veinZAtCross).toBeGreaterThan(65)

    // Both balls complete all 3 ramp sensors AND match their solo trajectories bit-for-bit (0 collision!)
    expect(dual.hits).toEqual(
      expect.arrayContaining(['bridge0', 'bridge1', 'bridge2', 'vein0', 'vein1', 'vein2']),
    )
    expect(bBridge.x).toBeCloseTo(sbEnd.x, 6)
    expect(bBridge.y).toBeCloseTo(sbEnd.y, 6)
    expect(bVein.x).toBeCloseTo(sv.x, 6)
    expect(bVein.y).toBeCloseTo(sv.y, 6)
  })
})

describe('4. Real Flipper Shot-Fan Reachability & Physical Mechanisms', () => {
  it('hits Outer-Left 5-Step Abyssal Orbit (abyssChute 0 + spinner 0) and 6-Gate Right Heat-Vein Chute (chute 0..5 + spinner 1) from real flipper shots', () => {
    // Lower-Right Flipper cross-playfield shot into Outer-Left Abyssal Orbit (spinner 0 + abyssChute 0)
    let hitAbyss = false
    for (const delay of [531, 532, 533, 534]) {
      const m = machine()
      m.feedLower(1, delay)
      m.tick(1400)
      if (m.hits.includes('bat1') && m.hits.includes('spinner0') && m.hits.includes('abyssChute0')) {
        hitAbyss = true
        break
      }
    }
    expect(hitAbyss).toBe(true)

    // Lower-Left Flipper cross-playfield shot up the 6-Gate Right Heat-Vein Chute (spinner 1 + chute 0..5)
    let hitChute = false
    for (const delay of [369, 370, 371]) {
      const m = machine()
      m.feedLower(0, delay)
      m.tick(1400)
      if (
        m.hits.includes('bat0') &&
        m.hits.includes('spinner1') &&
        [0, 1, 2, 3, 4, 5].every((i) => m.hits.includes('chute' + i))
      ) {
        hitChute = true
        break
      }
    }
    expect(hitChute).toBe(true)
  })

  it('captures & crisply ejects Promenade Archive Scoop (scoop 0) and Drowned Ledge Scoop (scoop 1 from Mid-Left Shelf) after 0.22 s with 0 re-trap', () => {
    // 1. Real Lower-Right Flipper shot (bat 1) -> Promenade Archive Scoop (scoop 0)
    let archiveCaptured = false
    for (const delay of [518, 519, 520, 565, 566, 567]) {
      const m = machine()
      const b = m.feedLower(1, delay)
      for (let t = 0; t < 1350 && b.inScoop !== 0; t++) m.tick(1)
      if (!m.hits.includes('bat1') || b.inScoop !== 0) continue

      archiveCaptured = true
      expect(m.hits).toContain('scoop0')
      expect(m.p.scoopTimers[0]).toBeCloseTo(0.22, 2)

      // Remains physically seated in non-magnetic pocket during the 0.22 s mechanical hold
      m.tick(120)
      expect(b.inScoop).toBe(0)
      expect(b.x).toBe(scoops[0].x)
      expect(b.y).toBe(scoops[0].y)

      // Crisp solenoid kickout fires at 0.22 s with high speed and zero re-trap!
      m.tick(110)
      expect(b.inScoop).toBe(-1)
      expect(m.hits).toContain('gate3')
      expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(1200)

      m.tick(650)
      expect(b.inScoop).toBe(-1)
      expect(m.hits.filter((h) => h === 'scoop0')).toHaveLength(1)
      break
    }
    expect(archiveCaptured).toBe(true)

    // 2. Mid-Left Nightfall Shelf Flipper (bat 3, fed live via West Prism Ramp + divertWest!) -> Drowned Ledge Scoop (scoop 1)
    let ledgeCaptured = false
    for (let wait = 846; wait <= 850 && !ledgeCaptured; wait++) {
      const m = machine()
      m.p.divertWest = true
      const b = m.feedLower(0, 378)
      m.until(() => m.hits.includes('divert0'), 2400)
      m.hits.length = 0
      m.tick(wait)
      m.tick(85, true, false)
      for (let t = 0; t < 650 && b.inScoop !== 1; t++) m.tick(1)
      if (!m.hits.includes('bat3') || b.inScoop !== 1) continue

      ledgeCaptured = true
      expect(m.hits).toContain('scoop1')
      expect(m.p.scoopTimers[1]).toBeCloseTo(0.22, 2)

      m.tick(120)
      expect(b.inScoop).toBe(1)

      m.tick(110)
      expect(b.inScoop).toBe(-1)
      expect(m.hits).toContain('gate4')
      expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(1200)

      m.tick(650)
      expect(b.inScoop).toBe(-1)
      expect(m.hits.filter((h) => h === 'scoop1')).toHaveLength(1)
    }
    expect(ledgeCaptured).toBe(true)
  })

  it('strikes the 2-Ball Newton-Cradle Captive Steel Forge from Lower-Right Flipper with c0->c1 momentum transfer, anvilRecoil > 0, and strict channel containment', () => {
    const m = machine()
    const [c0, c1] = m.p.captiveBalls
    const c1Start = { x: c1.x, y: c1.y }

    m.feedLower(1, 539)
    let peakRecoil = 0
    let maxInnerShift = 0
    for (let t = 0; t < 900; t++) {
      m.tick(1)
      if (m.p.anvilRecoil > peakRecoil) peakRecoil = m.p.anvilRecoil
      const shift = Math.hypot(c1.x - c1Start.x, c1.y - c1Start.y)
      if (shift > maxInnerShift) maxInnerShift = shift
      assertCaptiveContained(c0, 0)
      assertCaptiveContained(c1, 1)
    }

    expect(m.hits).toContain('bat1')
    expect(m.hits).toContain('captive0')
    expect(peakRecoil).toBeGreaterThan(0)
    expect(maxInnerShift).toBeGreaterThan(8)
  })

  it('verifies 2-ball mechanical gravity lock, 3 solid Obelisk faces, all 7 bumpers, dual kickbacks, and Center Post guard', () => {
    // 2-Ball Lens-Cathedral Mechanical Gravity Lock behind Snowdrift Drops
    const lock = machine()
    lock.p.acceptLock = true
    lock.p.drops[0] = lock.p.drops[1] = lock.p.drops[2] = true
    lock.add(lockBayPart.centerX, lockBayPart.mouthY - 12, 0, -650)
    lock.until(() => lock.p.locked === 1, 1500)
    expect(lock.hits).toContain('lock0')

    lock.add(lockBayPart.centerX, lockBayPart.mouthY - 12, 0, -520)
    lock.until(() => lock.p.locked === 2, 1500)
    expect(lock.hits).toContain('lock1')

    lock.p.releaseLock()
    lock.tick(1000)
    expect(lock.hits).toEqual(expect.arrayContaining(['release0', 'release1', 'gate0']))
    expect(lock.p.locked).toBe(0)

    // 3 solid faces of Omega Obelisk deflect steel briskly with zero magnetic hold
    const faces: readonly [number, number, number, number, string][] = [
      [obelisk.x - 58, obelisk.y - 6, 1050, 80, 'obelisk0'],
      [obelisk.x + 58, obelisk.y - 6, -1050, 80, 'obelisk1'],
      [obelisk.x, obelisk.y + 44, 0, -1100, 'obelisk2'],
    ]
    for (const [x, y, vx, vy, expected] of faces) {
      const m = machine()
      m.p.drops[3] = m.p.drops[4] = m.p.drops[5] = true
      const b = m.add(x, y, vx, vy)
      m.tick(120)
      expect(m.hits).toContain(expected)
      expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(300)
    }

    // All 7 3D bumpers: 4 Crystal (pop 0..3), 2 Thermal (pop 4..5), and 1 isolated Harp Resonator (resonator 0)
    for (let i = 0; i < pops.length; i++) {
      const m = machine()
      m.add(pops[i].x - 36, pops[i].y, 950, 0)
      m.tick(140)
      expect(m.hits).toContain('pop' + i)
    }
    const res = machine()
    res.add(resonator.x + 38, resonator.y, -950, 0)
    res.tick(140)
    expect(res.hits).toContain('resonator0')

    // Dual Copper-Coil Outlane Kickbacks & Deployable Center Post
    const kb = machine()
    kb.p.kickbacks = [true, true]
    kb.add(outlanes[0].x, 910, 0, 650)
    kb.tick(250)
    expect(kb.hits).toContain('kickback0')
    expect(kb.p.kickbacks[0]).toBe(false)

    kb.add(outlanes[1].x, 910, 0, 650)
    kb.tick(250)
    expect(kb.hits).toContain('kickback1')
    expect(kb.p.kickbacks[1]).toBe(false)

    const post = new CenterPost(centerPost)
    post.raise(0.05)
    const overlap = { x: centerPost.x, y: centerPost.y, z: R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }
    post.step(0.1, [overlap])
    expect(post.up).toBe(true)
    post.step(0.01, [{ ...overlap, y: 800 }])
    expect(post.up).toBe(false)
  })
})

describe('5. ~54-Switch Campaign, 7 Target Banks, Obelisk Shield Breach, Dual Scoops & 3 Multiballs', () => {
  function rigGame() {
    const cues: Cue[] = []
    const g = new Game((c) => cues.push(c))
    const hit = (type: Switch, index = 0) => g.physics.hit(type, index, 1, 0, 1)
    g.launch(1)
    g.physics.balls[0].waiting = false
    g.physics.balls[0].x = 304
    g.physics.balls[0].y = 700
    hit('entry', 0)
    return { g, cues, hit }
  }

  it('runs Snowdrift Drops (1x->2x->3x->5x->10x), 2-ball Gravity Lock, Flipper Accord 2-Ball Multiball, and 3-way Jackpot -> Triple Super', () => {
    const { g, cues, hit } = rigGame()
    expect(g.fieldMult).toBe(1)

    // Escalate Field Multiplier 1x -> 2x -> 3x -> 5x -> 10x across Snowdrift drop clears
    for (const [step, expectedMult] of ([2, 3, 5, 10] as const).entries()) {
      g.physics.drops[0] = g.physics.drops[1] = g.physics.drops[2] = true
      hit('drop', 2)
      expect(g.fieldMult).toBe(expectedMult)
      if (step < 3) {
        // Simulate lock reset between clears before locking 2 real balls
        hit('lock', 0)
      }
    }
    expect(cues).toContain('multiplier')

    // Lock 2 physical balls in gravity lock pockets and trigger Flipper Accord 2-Ball Multiball at Sky-Bridge
    g.physics.cancelServes()
    g.physics.balls.length = 0
    g.physics.serve(false)
    g.physics.balls[0].waiting = false
    g.physics.balls[0].x = 185
    g.physics.balls[0].y = 372
    g.physics.balls[0].lockedSlot = 0
    g.physics.serve(false)
    g.physics.balls[1].waiting = false
    g.physics.balls[1].x = 185
    g.physics.balls[1].y = 416
    g.physics.balls[1].lockedSlot = 1
    g.physics.serve(false)
    g.physics.balls[2].waiting = false
    g.physics.balls[2].x = 304
    g.physics.balls[2].y = 700
    expect(g.physics.locked).toBe(2)

    hit('bridge', 2)
    expect(g.mode).toBe('accord')
    expect(g.accordPlayed).toBe(true)
    expect(g.physics.locked).toBe(0)
    expect(cues).toContain('accord')

    // 3-Way Accord Jackpot Sweep: slot 0 (Prism/Archive), slot 1 (Sky-Bridge), slot 2 (Fire-Vein/Ledge/Chute)
    expect(g.jackpotLit('prism')).toBe(true)
    expect(g.jackpotLit('bridge')).toBe(true)
    expect(g.jackpotLit('vein')).toBe(true)

    hit('prism', 2)
    expect(g.jackpots).toEqual([true, false, false])
    hit('bridge', 2)
    expect(g.jackpots).toEqual([true, true, false])
    hit('vein', 2)
    expect(g.jackpots).toEqual([true, true, true])
    expect(g.superLit).toBe(true)

    // Collect Triple Super Jackpot at Sky-Bridge -> awards 3x pot and relights 3-way sweep
    const beforeSuper = g.score
    const expectedSuper = g.pot * 3
    hit('bridge', 2)
    expect(g.superLit).toBe(false)
    expect(g.jackpots).toEqual([false, false, false])
    expect(g.score - beforeSuper).toBeGreaterThanOrEqual(expectedSuper)
    expect(cues).toContain('super')
  })

  it('breaches Obelisk Retractable Shield (drop 3..5), scores 2x Breach strikes, counts 12->7 Hz Foundation Pulse, and auto-resets shield', () => {
    const { g, cues, hit } = rigGame()
    expect(g.obeliskBreached).toBe(false)
    expect(g.obeliskPulse).toBe(12)

    // Unbreached Obelisk base score vs 2x Breached score (keep Triad neutral/fire-balanced)
    g.triad = { aurora: 0.33, fire: 0.34, pressure: 0.33 }
    const s0 = g.score
    hit('obelisk', 1)
    const unbreachedGain = g.score - s0

    // Drop all 3 Obelisk Retractable Shield targets (drop 3..5) -> obeliskBreached = true, pulse 12 -> 11
    g.physics.drops[3] = g.physics.drops[4] = g.physics.drops[5] = true
    hit('drop', 5)
    expect(g.obeliskBreached).toBe(true)
    expect(g.obeliskPulse).toBe(11)
    expect(cues).toContain('shieldOpen')

    // 1st Breach strike: 2x Obelisk base (60,000 * totalMult) + pulse 11 -> 10
    g.triad = { aurora: 0.33, fire: 0.34, pressure: 0.33 }
    const s1 = g.score
    hit('obelisk', 1)
    expect(g.score - s1).toBe(unbreachedGain * 3) // 60K vs 20K base (and 2x Breach message!)
    expect(g.obeliskBreachHits).toBe(1)
    expect(g.obeliskPulse).toBe(10)
    expect(g.obeliskBreached).toBe(true)

    // 2nd Breach strike: pulse 10 -> 9 and automatic shield reset!
    hit('obelisk', 2)
    expect(g.obeliskPulse).toBe(9)
    expect(g.obeliskBreached).toBe(false)
    expect(g.obeliskBreachHits).toBe(0)
    expect(g.physics.drops.slice(3, 6)).toEqual([false, false, false])

    // Step Foundation Pulse down to 7 Hz -> +200K & Center Post raised!
    g.physics.drops[3] = g.physics.drops[4] = g.physics.drops[5] = true
    hit('drop', 5) // pulse 9 -> 8
    expect(g.obeliskPulse).toBe(8)
    const before7Hz = g.score
    hit('obelisk', 0) // pulse 8 -> 7 (+200K & Center Post!)
    expect(g.obeliskPulse).toBe(7)
    expect(g.score - before7Hz).toBeGreaterThanOrEqual(260000)
    expect(g.physics.post.up).toBe(true)
  })

  it('upgrades all 3 Spinners via Forge Booster Drops (1K->2.5K->5K), cashes stoked ledgeStash at Drowned Ledge Scoop, and cycles all 5 Archive Relics', () => {
    const { g, cues, hit } = rigGame()

    // Spinner tier 0 (1K) -> tier 1 (2.5K) -> tier 2 (5K) across all 3 spinners, stoking ledgeStash
    expect(g.spinnerTier).toBe(0)
    expect(g.ledgeStash).toBe(50000)

    for (const expectedTier of [1, 2] as const) {
      g.physics.drops[6] = g.physics.drops[7] = true
      g.physics.drops[8] = true
      hit('drop', 6)
      hit('drop', 7)
      hit('drop', 8)
      expect(g.spinnerTier).toBe(expectedTier)
    }
    expect(cues).toContain('booster')
    // Verify 5K base per spin across spinner 0, 1, 2
    g.triad = { aurora: 0.45, fire: 0.35, pressure: 0.2 } // out of center -> totalMult = 1
    for (const sp of [0, 1, 2] as const) {
      const before = g.score
      hit('spinner', sp)
      expect(g.score - before).toBe(5000)
    }

    // Stoke further via Thermal Bumper (pop 4) & Captive Forge (captive 0), then cash at Drowned Ledge Scoop (scoop 1)
    hit('pop', 4)
    hit('captive', 0)
    const banked = g.ledgeStash
    expect(banked).toBeGreaterThan(150000)
    const beforeCash = g.score
    hit('scoop', 1)
    expect(g.score - beforeCash).toBeGreaterThanOrEqual(banked)
    expect(g.ledgeStash).toBe(50000)
    expect(g.ledgeStokes).toBe(0)

    // Promenade Archive Scoop (scoop 0) -> cycles all 5 Relic Mystery awards (0..4 -> 0), including holdBonusX
    expect(g.archiveLevel).toBe(0)
    hit('scoop', 0) // Level 0: Relic points
    expect(g.archiveLevel).toBe(1)

    hit('scoop', 0) // Level 1: +1 bonusX & holdBonusX = true
    expect(g.archiveLevel).toBe(2)
    expect(g.bonusX).toBe(2)
    expect(g.holdBonusX).toBe(true)

    hit('scoop', 0) // Level 2: +25% stability / scroll
    expect(g.archiveLevel).toBe(3)

    g.physics.post.reset()
    hit('scoop', 0) // Level 3: Center Post up 20s
    expect(g.archiveLevel).toBe(4)
    expect(g.physics.post.up).toBe(true)

    g.physics.kickbacks = [false, false]
    hit('scoop', 0) // Level 4: BOTH Kickbacks + 150K, wraps to 0
    expect(g.archiveLevel).toBe(0)
    expect(g.physics.kickbacks).toEqual([true, true])

    // Verify holdBonusX preserves bonusX across ball drain
    g.save = 0
    g.physics.balls.length = 0
    hit('drain', 0)
    expect(g.ball).toBe(2)
    expect(g.bonusX).toBe(2)
    expect(g.holdBonusX).toBe(false)
  })

  it('exercises all 4 Standup Banks, 4-tier Crystal & Thermal Bumper upgrades, 6-gate Heat Chute + Outlane Extra Ball, and 5-step Abyssal 3-Ball Multiball', () => {
    const { g, cues, hit } = rigGame()

    // Bank 0..2: Spire Ward -> Left Outlane Kickback
    g.physics.kickbacks = [false, false]
    hit('bank', 0)
    hit('bank', 1)
    hit('bank', 2)
    expect(g.physics.kickbacks[0]).toBe(true)

    // Bank 3..5: Accord Mission Select -> slot 0, slot 1, slot 2, and all 3 = slot 3 (★ Special)
    hit('bank', 3)
    expect(g.selectedSlot).toBe(0)
    hit('bank', 4)
    expect(g.selectedSlot).toBe(1)
    hit('bank', 5)
    expect(g.selectedSlot).toBe(3)
    expect(g.queuedMission.special).toBe(true)

    // Bank 9..11: Shelf Collapse -> Right Outlane Kickback
    hit('bank', 9)
    hit('bank', 10)
    hit('bank', 11)
    expect(g.physics.kickbacks[1]).toBe(true)

    // Bank 6..8: Chronicle Commendations -> Tier 1 (100K), Tier 2 (Center Post), Tier 3 (Extra Ball!)
    for (const tier of [1, 2, 3] as const) {
      hit('bank', 6)
      hit('bank', 7)
      hit('bank', 8)
      expect(g.commendationLevel).toBe(tier)
    }
    expect(g.physics.post.up).toBe(true)
    expect(g.extra).toBe(true)

    // Consume first extra ball on drain so we can independently prove Outlane Extra Ball too
    g.save = 0
    g.physics.balls.length = 0
    hit('drain', 0)
    expect(g.ball).toBe(1)
    expect(g.extra).toBe(false)
    g.launch(1)
    g.physics.balls[0].waiting = false
    hit('entry', 0)

    // 4-Tier Bumper Upgrades via I-C-E lanes (Crystal: 1.5K..8K, Thermal: 2K..10K)
    const crystalExpected = [1500, 3000, 5000, 8000]
    const thermalExpected = [2000, 4000, 6000, 10000]
    for (let tier = 0; tier < 4; tier++) {
      expect(g.bumperTier).toBe(tier)
      g.triad = { aurora: 0.45, fire: 0.35, pressure: 0.2 } // totalMult = 1, no excess
      const b0 = g.score
      hit('pop', 0)
      expect(g.score - b0).toBe(crystalExpected[tier])
      g.triad = { aurora: 0.45, fire: 0.35, pressure: 0.2 }
      const b4 = g.score
      hit('pop', 4)
      expect(g.score - b4).toBe(thermalExpected[tier])

      if (tier < 3) {
        hit('lane', 0)
        hit('lane', 1)
        hit('lane', 2)
      }
    }

    // 6-Gate Heat-Vein Chute refills stability (+12%/gate -> 100%) and lights Outlane Extra Ball
    g.stability = 28
    for (let i = 0; i < 6; i++) hit('chute', i)
    expect(g.stability).toBe(100)
    expect(g.outlaneExtraLit).toBe(true)
    hit('outlane', 1)
    expect(g.extra).toBe(true)
    expect(g.outlaneExtraLit).toBe(false)

    // 5-Step Abyssal Pressure Orbit Ladder -> Abyss Collapse 3-Ball Multiball + 3-way Jackpot -> Super!
    g.abyssStep = 0
    for (let step = 1; step <= 4; step++) {
      hit('abyssChute', 0)
      expect(g.abyssStep).toBe(step)
      expect(g.mode).toBe('single')
    }
    hit('abyssChute', 0)
    expect(g.abyssStep).toBe(5)
    expect(g.mode).toBe('abyss')
    expect(g.physics.pressureTurbulence).toBe(true)
    expect(g.physics.live).toBe(3)
    expect(cues).toContain('abyss')

    // Abyss 3-way Jackpots: obelisk (0), captive (1), scoop 0 (2) -> Sky-Bridge Triple Super!
    hit('obelisk', 0)
    hit('captive', 0)
    hit('scoop', 0)
    expect(g.superLit).toBe(true)
    hit('bridge', 2)
    expect(g.superLit).toBe(false)
  })

  it('enforces Triad Alignment Gauge math, Triad Convergence Center Post, all 3 excess states, and mission stability drift & abort', () => {
    const t = centerTriad()
    expect(inZone(t, 'center')).toBe(true)
    expect(inTightCenter(t)).toBe(true)
    expect(triadExcess(t)).toBeNull()
    const pt = triadPoint(t, 304, 800, 54)
    expect(Math.hypot(pt.x - 304, pt.y - 800)).toBeLessThan(0.01)

    // Triad Convergence: pull away across >= 2 powers, then converge back into tight center -> raises Center Post + 100K
    const { g, cues, hit } = rigGame()
    g.physics.post.reset()
    g.triad = { aurora: 0.52, fire: 0.24, pressure: 0.24 }
    hit('captive', 0) // touches 'fire'
    g.triad = { aurora: 0.35, fire: 0.38, pressure: 0.23 }
    hit('abyssChute', 0) // touches 'pressure' -> pulls into tight center (>= 0.27 all three)
    expect(inTightCenter(g.triad)).toBe(true)
    expect(g.convergences).toBe(1)
    expect(g.physics.post.up).toBe(true)
    expect(cues).toContain('converge')

    // Aurora Excess (> 0.72) halves Aurora switch base scores (e.g. Resonator 12,000 -> 6,000)
    g.triad = { aurora: 0.8, fire: 0.1, pressure: 0.1 }
    expect(g.excess).toBe('aurora')
    const sBefore = g.score
    hit('resonator', 0)
    expect(g.score - sBefore).toBe(6000)

    // Pressure Excess (> 0.72) activates physical pressureTurbulence
    g.triad = { aurora: 0.1, fire: 0.1, pressure: 0.8 }
    g.syncHardware()
    expect(g.excess).toBe('pressure')
    expect(g.physics.pressureTurbulence).toBe(true)

    // Fire Excess (> 0.72) accelerates mission stability drain and aborts misaligned mission
    hit('bridge', 2) // launches Rank 0 Slot 0 mission (PRISM & BRIDGE, zone: 'aurora')
    expect(g.activeMission?.id).toBe(0)
    g.triad = { aurora: 0.08, fire: 0.82, pressure: 0.1 }
    expect(g.excess).toBe('fire')
    for (let i = 0; i < 100; i++) g.step(0.1) // 10s at 11%/s -> drains 100 -> 0
    expect(g.activeMission).toBeNull()
    expect(cues).toContain('missionAbort')
  })

  it('completes 2-phase missions, climbs all 9 ranks (Quarry Hand -> Keeper of the Berg), and wins the 8-Step Transition Wizard Mode (+2.5M Victory Multiball)', () => {
    expect(RANKS).toHaveLength(9)
    expect(MISSIONS).toHaveLength(17)
    expect(TRANSITION_STEPS).toHaveLength(8)

    const { g, cues, hit } = rigGame()
    expect(g.rankName).toBe('QUARRY HAND')

    // Exercise 2-phase mission (Rank 2 / Tier 1 Slot 1: THERMAL RESCUE -> Forge Drops then Abyss/Ledge)
    g.rank = 2
    g.selectedSlot = 1
    g.triad = { aurora: 0.2, fire: 0.6, pressure: 0.2 }
    hit('bridge', 2)
    expect(g.activeMission?.id).toBe(5)
    expect(g.missionPhase).toBe(1)
    g.physics.drops[6] = g.physics.drops[7] = g.physics.drops[8] = true
    hit('drop', 8)
    expect(g.missionPhase).toBe(2)
    expect(cues).toContain('missionStage')
    hit('scoop', 1)
    expect(g.activeMission).toBeNull()
    expect(g.completedMissions).toBe(1)
    expect(cues).toContain('missionDone')

    // Climb full 9-rank promotion ladder cleanly from Rank 0 -> Rank 8 (KEEPER OF THE BERG)
    const ladder = rigGame()
    const seenRanks = new Set<string>([ladder.g.rankName])
    while (ladder.g.rank < 7) {
      // Select ★ Special slot (2 base pips + 1 aligned pip = 3 pips -> instant rank promotion!)
      ladder.hit('bank', 3)
      ladder.hit('bank', 4)
      ladder.hit('bank', 5)
      const m = missionFor(ladder.g.rank, 3)
      ladder.g.triad =
        m.zone === 'aurora'
          ? { aurora: 0.6, fire: 0.2, pressure: 0.2 }
          : m.zone === 'fire'
            ? { aurora: 0.2, fire: 0.6, pressure: 0.2 }
            : m.zone === 'pressure'
              ? { aurora: 0.2, fire: 0.2, pressure: 0.6 }
              : centerTriad()
      ladder.hit('bridge', 2)
      expect(ladder.g.activeMission?.id).toBe(m.id)

      if (m.id === 3) {
        // Tier 0 Special: Archival Survey (goal 9, scoops = +3)
        for (let i = 0; i < 3; i++) ladder.hit('scoop', 1)
      } else if (m.id === 7) {
        // Tier 1 Special: Obelisk Breach (P1: shield drops, P2: Archive scoop)
        ladder.g.physics.drops[3] = ladder.g.physics.drops[4] = ladder.g.physics.drops[5] = true
        ladder.hit('drop', 5)
        ladder.hit('scoop', 0)
      } else if (m.id === 11) {
        // Tier 2 Special: Harp Plague (P1: 35 spinner turns, P2: 6 Heat-Vein gates)
        for (let i = 0; i < 35; i++) ladder.hit('spinner', 0)
        for (let i = 0; i < 6; i++) ladder.hit('chute', i)
      } else if (m.id === 15) {
        // Tier 3 Special: Temporal Echo (P1: 20 bumpers, P2: 2 ramp summits/scoops)
        for (let i = 0; i < 20; i++) ladder.hit('pop', 0)
        ladder.hit('prism', 2)
        ladder.hit('vein', 2)
      }
      seenRanks.add(ladder.g.rankName)
    }

    expect(ladder.g.rank).toBe(7) // GRAND AUDITOR -> unlocks THE TRANSITION!
    expect(ladder.g.transitionReady).toBe(true)

    // Launch 8-Step Maelstrom Wizard Mode: THE TRANSITION
    ladder.hit('bridge', 2)
    expect(ladder.g.mode).toBe('transition')
    expect(ladder.g.physics.live).toBe(3)
    expect(ladder.cues).toContain('transition')
    expect(ladder.g.goal.length).toBeLessThanOrEqual(26)

    // Shooting Abyssal Orbit before completing Seals 1..7 must NOT trigger early victory
    ladder.hit('abyssChute', 0)
    expect(ladder.g.mode).toBe('transition')

    // Seal 0: 3 drops
    ladder.hit('drop', 0)
    ladder.hit('drop', 1)
    ladder.hit('drop', 2)
    // Seal 1: 3 standups
    ladder.hit('bank', 0)
    ladder.hit('bank', 1)
    ladder.hit('bank', 2)
    // Seal 2: 5 rollovers
    for (let i = 0; i < 5; i++) ladder.hit('lane', i % 3)
    // Seal 3: Heat-Vein / Fire-Vein / Drowned Ledge
    ladder.hit('vein', 2)
    // Seal 4: Prism / Sky-Bridge / Archive
    ladder.hit('prism', 2)
    // Seal 5: 10 spinner turns
    for (let i = 0; i < 10; i++) ladder.hit('spinner', i % 3)
    // Seal 6: Newton Captive Forge + Omega Obelisk
    ladder.hit('captive', 0)
    ladder.hit('obelisk', 2)
    expect(ladder.g.transitionStage).toBe(7)
    expect(ladder.g.jackpotLit('abyss')).toBe(true)

    // Seal 7: Shoot Abyssal Orbit -> +2.5M Victory Multiball & Rank 8 (KEEPER OF THE BERG)!
    const beforeVictory = ladder.g.score
    ladder.hit('abyssChute', 0)
    expect(ladder.g.mode).toBe('victory')
    expect(ladder.g.rank).toBe(8)
    expect(ladder.g.rankName).toBe('KEEPER OF THE BERG')
    seenRanks.add(ladder.g.rankName)
    expect(seenRanks.size).toBe(9)
    expect(ladder.g.score - beforeVictory).toBeGreaterThanOrEqual(2500000)
    expect(ladder.cues).toContain('victory')

    // Victory Multiball awards +250K across all major shots
    const beforeVictoryShot = ladder.g.score
    ladder.hit('bridge', 2)
    expect(ladder.g.score - beforeVictoryShot).toBeGreaterThanOrEqual(250000)
  })

  it('compiles Voltaflora 3/4 berg.vf via prepareScore + compileSession at 48000 Hz and drives all states & Triad layers', () => {
    const session = prepareScore(bergScore)
    expect(session.meter).toEqual([3, 4])
    expect(session.layers).toHaveLength(3) // WhaleSub + 3 extra instruments = 4 instruments

    const compiled = compileSession(session, 48000)
    expect(Object.keys(compiled)).toEqual(
      expect.arrayContaining(['inst0', 'console', 'inst1', 'inst2', 'inst3']),
    )
    for (const part of Object.values(compiled)) {
      expect(part.signature.length).toBeGreaterThan(0)
      expect(part.tape).toBeDefined()
    }

    const rig = createRig({ document: bergScore })
    rig.state('idle')
    expect(rig.snapshot().tempo).toBe(76)
    expect(rig.list().states).toEqual(
      expect.arrayContaining([
        'idle',
        'explore',
        'mission',
        'accord',
        'abyss',
        'transition',
        'victory',
        'over',
      ]),
    )

    const sound = new Sound()
    Object.assign(sound, { rig })
    const game = new Game(sound.play)

    game.physics.balls[0].waiting = false
    game.physics.balls[0].x = shooter.x - 160
    game.triad = { aurora: 0.6, fire: 0.2, pressure: 0.2 }
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('explore')
    expect(rig.snapshot().activeLayers).toContain('auroraHigh')

    game.activeMission = MISSIONS[2]
    game.stability = 20
    game.triad = { aurora: 0.15, fire: 0.65, pressure: 0.2 }
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('mission')
    expect(rig.snapshot().activeLayers).toEqual(expect.arrayContaining(['fireHigh', 'lowStability']))

    game.mode = 'accord'
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('accord')

    game.mode = 'abyss'
    game.triad = { aurora: 0.15, fire: 0.15, pressure: 0.7 }
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('abyss')
    expect(rig.snapshot().activeLayers).toContain('pressureHigh')

    game.mode = 'transition'
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('transition')

    game.mode = 'victory'
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('victory')

    game.gameOver = true
    sound.update(game)
    expect(rig.snapshot().activeState).toBe('over')
    rig.dispose()
  })
})

describe('6. Multi-Game Active, Multiball, Zero-Under-Ramp-Crossing & Tilt Soak Test', () => {
  it('completes full 3-ball games with active 4-flipper play, 3-ball multiball, nudging, and tilting with gameOver === true, 0 stalled balls, and 0 under-ramp deck crossings', () => {
    const prismClimbPoly = ribbonPolygon(prismRamp.lift)
    const bridgeClimbPoly = ribbonPolygon(bridgeRamp.rise)
    const veinClimbPoly = ribbonPolygon(veinRamp.lift)

    const polyBounds = (poly: readonly (readonly [number, number])[]) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const [x, y] of poly) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      return { minX, maxX, minY, maxY }
    }
    const prismBox = polyBounds(prismClimbPoly)
    const bridgeBox = polyBounds(bridgeClimbPoly)
    const veinBox = polyBounds(veinClimbPoly)

    const checkCaptiveFast = (c: CaptiveBall, idx: 0 | 1) => {
      const relX = c.x - captiveChannel.start.x
      const relY = c.y - captiveChannel.start.y
      const along = relX * captiveChannel.tx + relY * captiveChannel.ty
      const across = relX * captiveChannel.nx + relY * captiveChannel.ny
      const minS = idx === 0 ? -1.5 : 25.5
      const maxS = idx === 0 ? captiveChannel.length - 25.5 : captiveChannel.length + 1.5
      if (along < minS || along > maxS || Math.abs(across) > 4.5) {
        throw new Error(`Captive ball ${idx} escaped channel: along=${along}, across=${across}`)
      }
    }

    for (let seed = 1; seed <= 3; seed++) {
      const g = new Game(() => {})
      let s = (seed * 2654435761) >>> 0
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000)

      const stallTimers = new Map<number, number>()
      let multiballTriggered = false
      let tiltTriggered = false
      let maxStall = 0
      let underRampTicks = 0
      let activeBudget = 0
      let wasReady = true

      for (let steps = 0; steps < 180000 && !g.gameOver; steps++) {
        if (g.physics.ready) {
          if (!wasReady) activeBudget = 0
          wasReady = true
          g.flip('right', true)
          g.flip('right', false)
          g.launch(0.68 + 0.30 * rand())
        } else {
          wasReady = false
          activeBudget++
          if (activeBudget < 14000 && !g.tilted) {
            // Trigger real 3-ball Abyss Multiball during Games 1 & 2 to soak multi-ball + scoop + ramp traffic
            if (!multiballTriggered && seed <= 2 && activeBudget === 2000 && g.mode === 'single') {
              multiballTriggered = true
              g.abyssStep = 4
              g.physics.hit('abyssChute', 0, 1, -0.8, g.physics.balls[0]?.id ?? 1)
            }
            // Exercise nudging on Game 2, and full 3-nudge TILT passive drain recovery on Game 3 Ball 2
            if (seed === 2 && activeBudget === 3500) {
              g.nudge(1)
            } else if (seed === 3 && g.ball === 2 && !tiltTriggered && activeBudget === 1600) {
              tiltTriggered = true
              g.physics.post.reset()
              g.nudge(-1)
              g.nudge(1)
              g.nudge(0)
            }

            if (steps % 95 === 0) {
              const anyLeft = g.physics.balls.some(
                (b) =>
                  !b.waiting && ((b.x < 315 && b.y > 920) || (b.x < 145 && b.y > 600 && b.y < 760)),
              )
              const anyRight = g.physics.balls.some(
                (b) =>
                  !b.waiting && ((b.x > 290 && b.y > 920) || (b.x > 445 && b.y > 380 && b.y < 545)),
              )
              g.flip('left', anyLeft || rand() < 0.14)
              g.flip('right', anyRight || rand() < 0.14)
            }
            if (steps % 95 === 68) {
              g.flip('left', false)
              g.flip('right', false)
            }
          } else {
            g.flip('left', false)
            g.flip('right', false)
            g.save = 0
            g.physics.post.reset()
          }
        }

        g.step(0.001)

        // Fast zero-allocation per-step invariant guard (0 NaN, 0 out-of-bounds, 0 under-ramp crossings, 0 wedged balls)
        for (const b of g.physics.balls) {
          if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z)) {
            throw new Error(`Non-finite ball coordinates for ball ${b.id}`)
          }
          if (b.x <= 0 || b.x >= width || b.y <= 0 || b.y > length) {
            throw new Error(`Ball ${b.id} out of bounds at (${b.x}, ${b.y})`)
          }
          if (b.z < 25 && b.prismStage < 0 && b.bridgeStage < 0 && b.veinStage < 0) {
            const inPrism =
              b.x >= prismBox.minX &&
              b.x <= prismBox.maxX &&
              b.y >= prismBox.minY &&
              b.y <= prismBox.maxY &&
              pointInPolygon(b.x, b.y, prismClimbPoly)
            const inBridge =
              b.x >= bridgeBox.minX &&
              b.x <= bridgeBox.maxX &&
              b.y >= bridgeBox.minY &&
              b.y <= bridgeBox.maxY &&
              pointInPolygon(b.x, b.y, bridgeClimbPoly)
            const inVein =
              b.x >= veinBox.minX &&
              b.x <= veinBox.maxX &&
              b.y >= veinBox.minY &&
              b.y <= veinBox.maxY &&
              pointInPolygon(b.x, b.y, veinClimbPoly)
            if (inPrism || inBridge || inVein) {
              underRampTicks++
            }
          }
          if (b.waiting || b.lockedSlot >= 0 || b.inScoop >= 0) {
            stallTimers.set(b.id, 0)
            continue
          }
          const speed = Math.hypot(b.vx, b.vy, b.vz)
          const stalled = speed < 6 ? (stallTimers.get(b.id) ?? 0) + 1 : 0
          stallTimers.set(b.id, stalled)
          if (stalled > maxStall) maxStall = stalled
          if (stalled >= 400) {
            throw new Error(
              `seed=${seed} ball=${b.id} wedged at (${b.x.toFixed(1)}, ${b.y.toFixed(1)}, z=${b.z.toFixed(1)})`,
            )
          }
        }
        checkCaptiveFast(g.physics.captiveBalls[0], 0)
        checkCaptiveFast(g.physics.captiveBalls[1], 1)
      }

      expect(underRampTicks).toBe(0)
      expect(maxStall).toBeLessThan(400)
      expect(g.gameOver).toBe(true)
      expect(g.physics.live).toBe(0)
      expect(g.score).toBeGreaterThan(0)
      if (seed <= 2) expect(multiballTriggered).toBe(true)
      if (seed === 3) expect(tiltTriggered).toBe(true)
    }
  })
})

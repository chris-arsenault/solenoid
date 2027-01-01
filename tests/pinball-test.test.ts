import { describe, expect, it } from 'vitest'
import { PhysicsWorld3D } from '../src/engine/physics3d'
import {
  type PinballControlState,
  type PinballMachineAdapter,
  auditSpatial3D,
  profilePlungeExitDwell,
  profileShotWindows,
  runReactiveBotSession,
  verifyPassiveTiltDrain,
} from '../src/engine/pinball-test'
import {
  World3D,
  loftRibbonAlongPath3D,
  sampleCatmullRom3D,
  vec2,
  vec3,
} from '../src/engine/world3d'

/**
 * Builds a small, 100% programmatic 3D test machine using general World3D
 * primitives and PhysicsWorld3D joints (zero declarative builder/DSL).
 */
function createProgrammaticTestMachine(options: { crowdedUpperTrap?: boolean } = {}) {
  const W = 520
  const L = 960
  const world = new World3D({ width: W, length: L, height: 220 })
  const physics = new PhysicsWorld3D(world)

  // Continuous outer cabinet rail (left wall -> top arch -> right shooter wall)
  const archPts = Array.from({ length: 17 }, (_, i) => {
    const th = Math.PI + (Math.PI * i) / 16
    return vec3(260 + Math.cos(th) * 235, 255 + Math.sin(th) * 210, 16)
  })
  world.spawn({
    id: 'outer_cabinet_rail',
    geometry: {
      kind: 'tubePath',
      points: [vec3(25, 860, 16), ...archPts, vec3(495, 920, 16)],
      radius: 6,
    },
    material: { kind: 'metal', color: '#8ea4be' },
  })
  // Shooter inner divider wall
  world.spawn({
    id: 'shooter_divider',
    geometry: { kind: 'tubePath', points: [vec3(454, 290, 16), vec3(454, 920, 16)], radius: 5 },
  })

  // Lower apron funnels aligned tangentially so a R=13.5 ball rolling along the top
  // of the r=5 guide rail transitions seamlessly onto the r=9.5 bat heel without a step!
  world.spawn({
    id: 'left_inlane_funnel',
    geometry: { kind: 'tubePath', points: [vec3(37, 760, 15), vec3(130, 821, 15)], radius: 5 },
  })
  world.spawn({
    id: 'right_inlane_funnel',
    geometry: { kind: 'tubePath', points: [vec3(443, 760, 15), vec3(350, 821, 15)], radius: 5 },
  })

  // Left and right lower paddles (76mm tapered TubePath + HingeJoint3D with a realistic 44mm center drain gap)
  const leftBatObj = world.spawn({
    id: 'left_bat',
    position: vec3(144, 832, 0),
    geometry: {
      kind: 'tubePath',
      points: [vec3(0, 0, 14), vec3(76, 0, 14)],
      radii: [10.5, 6.5],
      radius: 8.5,
    },
    material: { kind: 'rubber', color: '#eef4fc' },
  })
  const leftBat = physics.addHingeJoint({
    object: leftBatObj,
    axis: vec3(0, 0, 1),
    minAngle: -0.6,
    maxAngle: 0.45,
    restAngle: 0.45,
    activeAngle: -0.6,
    inertiaKgM2: 0.00031,
    driveTorqueNm: 2.1,
    returnTorqueNm: 0.16,
  })

  const rightBatObj = world.spawn({
    id: 'right_bat',
    position: vec3(336, 832, 0),
    geometry: {
      kind: 'tubePath',
      points: [vec3(0, 0, 14), vec3(-76, 0, 14)],
      radii: [10.5, 6.5],
      radius: 8.5,
    },
    material: { kind: 'rubber', color: '#eef4fc' },
  })
  const rightBat = physics.addHingeJoint({
    object: rightBatObj,
    axis: vec3(0, 0, 1),
    minAngle: -0.45,
    maxAngle: 0.6,
    restAngle: -0.45,
    activeAngle: 0.6,
    inertiaKgM2: 0.00031,
    driveTorqueNm: 2.1,
    returnTorqueNm: 0.16,
  })

  // Elevated center-right 3D ribbon ramp (open underneath once z >= 36!)
  const rampPts = sampleCatmullRom3D([
    vec3(315, 520, 0),
    vec3(330, 410, 38),
    vec3(310, 290, 56),
    vec3(180, 320, 52),
    vec3(95, 540, 36),
  ])
  world.spawn({
    id: 'elevated_bridge',
    geometry: {
      kind: 'ribbonSurface',
      sections: loftRibbonAlongPath3D(rampPts, 48),
      thickness: 4,
      sideWallHeight: 12,
      sideWallRadius: 2,
    },
  })
  // Grounded angled wedge guards outside the low ramp entrance mouth (no flat horizontal shelves!)
  world.spawn({
    id: 'mouth_guard_left',
    geometry: {
      kind: 'extrudedPolygon',
      zMin: 0,
      zMax: 24,
      vertices: [vec2(284, 475), vec2(284, 522), vec2(274, 522)],
    },
  })
  world.spawn({
    id: 'mouth_guard_right',
    geometry: {
      kind: 'extrudedPolygon',
      zMin: 0,
      zMax: 24,
      vertices: [vec2(350, 475), vec2(360, 522), vec2(350, 522)],
    },
  })

  // Target sensor trigger at center-right ramp mouth & upper-left target zone
  let hitRightRamp = false
  let hitLeftTarget = false
  const rampSensor = world.spawn({
    id: 'right_ramp_sensor',
    position: vec3(322, 455, 22),
    isTrigger: true,
    geometry: { kind: 'box', halfExtents: vec3(24, 22, 24) },
  })
  physics.addTrigger(rampSensor, {
    onEnter: () => {
      hitRightRamp = true
    },
  })

  const leftSensor = world.spawn({
    id: 'left_target_sensor',
    position: vec3(135, 480, 16),
    isTrigger: true,
    geometry: { kind: 'box', halfExtents: vec3(42, 32, 20) },
  })
  physics.addTrigger(leftSensor, {
    onEnter: () => {
      hitLeftTarget = true
    },
  })

  if (options.crowdedUpperTrap) {
    // Deliberately bad upper shelf + dense active kickers trapping the ball above y = 380!
    const shelf = world.spawn({
      id: 'trap_shelf',
      geometry: {
        kind: 'tubePath',
        points: [vec3(32, 350, 15), vec3(415, 362, 15)],
        radius: 6,
      },
    })
    physics.setColliderBehavior(shelf, {
      activeImpulse: { mode: 'direction', direction: vec3(-0.15, -1, 0), speed: 650, minClosingSpeed: 5 },
    })
  } else {
    // Clean, breathable 3-bumper triangle with wide downhill exit throat
    for (const [idx, [bx, by]] of [
      [195, 225],
      [285, 225],
      [240, 295],
    ].entries()) {
      const bmp = world.spawn({
        id: `bumper_${idx}`,
        position: vec3(bx, by, 0),
        geometry: { kind: 'cylinder', radiusBottom: 21, zMin: 0, zMax: 30 },
      })
      physics.setColliderBehavior(bmp, {
        activeImpulse: { mode: 'radial-xy', speed: 520, minClosingSpeed: 22 },
      })
    }
  }

  let ballInShooter = true
  let activeBall = physics.addSphere({ position: vec3(474, 880, 13.5) })

  const adapter: PinballMachineAdapter & {
    didHitRightRamp: () => boolean
    didHitLeftTarget: () => boolean
    placeBall: (x: number, y: number, vx?: number, vy?: number) => void
    spawnExtraBall: (x: number, y: number) => void
  } = {
    world,
    physics,
    didHitRightRamp: () => hitRightRamp,
    didHitLeftTarget: () => hitLeftTarget,
    placeBall(x, y, vx = 0, vy = 0) {
      ballInShooter = false
      hitRightRamp = false
      hitLeftTarget = false
      if (!activeBall.active) {
        activeBall = physics.addSphere({ position: vec3(x, y, 13.5), velocity: vec3(vx, vy, 0) })
      } else {
        activeBall.setPosition(x, y, 13.5)
        activeBall.vel = vec3(vx, vy, 0)
        activeBall.angVel = vec3(0, 0, 0)
      }
    },
    spawnExtraBall(x, y) {
      ballInShooter = false
      physics.addSphere({ position: vec3(x, y, 13.5) })
    },
    readyToLaunch() {
      return ballInShooter && physics.spheres.length > 0
    },
    launch(power: number) {
      if (!activeBall.active) {
        activeBall = physics.addSphere({ position: vec3(474, 880, 13.5) })
      }
      ballInShooter = false
      const speed = 1350 + 1350 * Math.max(0.1, Math.min(1, power))
      activeBall.vel = vec3(0, -speed, 0)
    },
    nudge(dx, dy) {
      physics.applyGlobalImpulse(vec3(dx, dy, 0))
    },
    balls() {
      return physics.spheres
        .filter((s) => s.active)
        .map((s) => ({
          id: s.object.id,
          x: s.pos.x,
          y: s.pos.y,
          z: s.pos.z,
          vx: s.vel.x,
          vy: s.vel.y,
          vz: s.vel.z,
          captured: s.capture !== null,
        }))
    },
    step(dt: number, controls: PinballControlState = {}) {
      leftBat.energized = Boolean(controls.left)
      rightBat.energized = Boolean(controls.right)
      physics.step(dt)

      // Drain balls below y = 930 and re-serve when empty
      for (const s of [...physics.spheres]) {
        if (s.pos.y > 930) {
          physics.removeSphere(s)
        }
      }
      if (physics.spheres.length === 0) {
        activeBall = physics.addSphere({ position: vec3(474, 880, 13.5) })
        ballInShooter = true
      }
    },
  }

  return adapter
}

describe('pinball-test — decoupled spatial, plunge-dwell, shot-window & reactive bot harness', () => {
  it('verifies 3D spatial overlaps, under-bridge ball passages, fast plunge exit dwell, shot windows & reactive bot play', () => {
    const sampleMachine = createProgrammaticTestMachine()

    // 1. 3D spatial & passage clearance audit
    const spatial = auditSpatial3D(sampleMachine.world!, {
      physics: sampleMachine.physics,
      passages: [
        {
          name: 'under-elevated-bridge deck passage',
          waypoints: [vec3(90, 365, 13.5), vec3(240, 365, 13.5)],
        },
        {
          name: 'shooter lane clearance',
          waypoints: [vec3(474, 860, 13.5), vec3(474, 340, 13.5)],
        },
      ],
    })
    expect(spatial.staticOverlaps).toHaveLength(0)
    expect(spatial.sweptJointOverlaps).toHaveLength(0)
    expect(spatial.passageResults.every((p) => p.clear)).toBe(true)

    // 2. Plunge exit dwell profiler: breathable upper layout exits quickly (< 9s p99)
    const openDwell = profilePlungeExitDwell(() => createProgrammaticTestMachine(), {
      samples: 24,
      minPower: 0.45,
      maxPower: 1.0,
      shooterExitX: 445,
      exitY: 460,
      maxSeconds: 22,
    })
    expect(openDwell.escapedShooterCount).toBe(24)
    expect(openDwell.exitedUpperCount).toBe(24)
    expect(openDwell.stallCount).toBe(0)
    expect(openDwell.dwellQuantiles.p50).toBeLessThan(4.8)
    expect(openDwell.dwellQuantiles.p99).toBeLessThan(9.5)

    // Contrast: trapped upper layout fails dwell profiler immediately (p95 >= 15s)
    const trappedDwell = profilePlungeExitDwell(
      () => createProgrammaticTestMachine({ crowdedUpperTrap: true }),
      {
        samples: 10,
        minPower: 0.65,
        maxPower: 1.0,
        shooterExitX: 445,
        exitY: 460,
        maxSeconds: 15,
      },
    )
    expect(trappedDwell.dwellQuantiles.p95).toBeGreaterThanOrEqual(14.5)

    // 3. Contiguous shot timing-window profiler from live inlane feeds (sweeping full bat roll 60..380 ms)
    const shots = profileShotWindows(() => createProgrammaticTestMachine(), [
      {
        name: 'left bat -> center-right ramp mouth',
        side: 'left',
        prepare: (m) => m.placeBall(168, 822, 165, 80),
        didHit: (m) => m.didHitRightRamp(),
        delayRangeMs: [60, 380],
        stepMs: 3,
      },
      {
        name: 'right bat -> upper-left target zone',
        side: 'right',
        prepare: (m) => m.placeBall(312, 822, -165, 80),
        didHit: (m) => m.didHitLeftTarget(),
        delayRangeMs: [60, 380],
        stepMs: 3,
      },
    ])
    expect(shots[0].maxContiguousWindowMs).toBeGreaterThanOrEqual(12)
    expect(shots[1].maxContiguousWindowMs).toBeGreaterThanOrEqual(12)

    // 4. Reactive playtest bot & passive multiball tilt drain
    const bot = runReactiveBotSession(() => createProgrammaticTestMachine(), {
      durationSeconds: 30,
      flipperZones: [
        { side: 'left', minX: 150, maxX: 238, minY: 790, maxY: 858 },
        { side: 'right', minX: 242, maxX: 330, minY: 790, maxY: 858 },
      ],
    })
    expect(bot.launches).toBeGreaterThanOrEqual(1)
    expect(bot.batContacts).toBeGreaterThanOrEqual(4)
    expect(bot.stallsDetected).toBe(0)

    const tiltDrain = verifyPassiveTiltDrain(
      () => createProgrammaticTestMachine(),
      (m) => {
        m.placeBall(190, 380, 40, 0)
        m.spawnExtraBall(290, 610)
      },
      { drainY: 870, maxSeconds: 16 },
    )
    expect(tiltDrain.clearedAll).toBe(true)
  }, 15000)
})

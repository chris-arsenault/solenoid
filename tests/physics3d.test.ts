import { describe, expect, it } from 'vitest'
import { PhysicsWorld3D } from '../src/engine/physics3d'
import {
  World3D,
  loftRibbonAlongPath3D,
  sampleCubicBezier3D,
  vec3,
} from '../src/engine/world3d'

describe('PhysicsWorld3D — decoupled 3D rigid-body & mechanical joint solver', () => {
  it('supports simultaneous over-bridge & under-bridge 3D sphere traffic and underside deflection', () => {
    const world = new World3D({ width: 500, length: 900, height: 240 })
    const physics = new PhysicsWorld3D(world)

    // Elevated horizontal overpass crossing X at y = 450, z = 50 (thickness = 4 -> underside at z = 46)
    const bridgeCurve = sampleCubicBezier3D(
      vec3(80, 450, 50),
      vec3(190, 450, 50),
      vec3(310, 450, 50),
      vec3(420, 450, 50),
      12,
    )
    world.spawn({
      id: 'skybridge',
      geometry: {
        kind: 'ribbonSurface',
        sections: loftRibbonAlongPath3D(bridgeCurve, 56),
        thickness: 4,
        sideWallHeight: 14,
        sideWallRadius: 2,
      },
    })

    // Ball A rolls on top of the skybridge (z = 50 + 13.5 = 63.5) along +X
    const upperBall = physics.addSphere({
      id: 'upper_ball',
      position: vec3(110, 450, 63.5),
      velocity: vec3(320, 0, 0),
    })

    // Ball B rolls on the z = 0 floor (z = 13.5) along +Y directly UNDERNEATH the skybridge!
    const underBall = physics.addSphere({
      id: 'under_ball',
      position: vec3(250, 360, 13.5),
      velocity: vec3(0, 420, 0),
    })

    physics.step(0.45)

    // Upper ball stayed supported high on the 3D bridge (z > 60) and rolled > 95 mm along +X
    // (converting 2/7 of initial sliding speed into 3D rolling spin I = 2/5 m R²)
    expect(upperBall.pos.z).toBeGreaterThan(60)
    expect(upperBall.pos.x).toBeGreaterThan(205)

    // Under-deck ball rolled completely unhindered underneath y = 450 onto y > 520 at z = 13.5!
    expect(underBall.pos.y).toBeGreaterThan(520)
    expect(underBall.pos.z).toBeCloseTo(13.5, 1)

    // Ball C launches upward from below the bridge (z = 26, vz = +450) and bounces off the z = 46 underside!
    const jumpingBall = physics.addSphere({
      id: 'jumping_ball',
      position: vec3(320, 450, 26),
      velocity: vec3(0, 0, 550),
    })
    let maxZ = 26
    for (let i = 0; i < 30; i++) {
      physics.step(0.01)
      maxZ = Math.max(maxZ, jumpingBall.pos.z)
    }
    // Underside is at z = 46, so center of R=13.5 sphere can never exceed ~33 mm (never teleports onto top!)
    expect(maxZ).toBeLessThan(35)
  })

  it('solves vertical-axis HingeJoint3D paddles, horizontal-axis 3D spinners, and 1-way overhead flap gates', () => {
    const world = new World3D({ width: 500, length: 900, height: 200 })
    const physics = new PhysicsWorld3D(world)

    // 1. Vertical-axis (0,0,1) hinged tapered paddle striking a ball uphill
    const batObj = world.spawn({
      id: 'left_paddle',
      position: vec3(180, 760, 0),
      geometry: {
        kind: 'tubePath',
        points: [vec3(0, 0, 14), vec3(74, 0, 14)],
        radii: [10, 5.5],
        radius: 8,
      },
      material: { kind: 'rubber', color: '#e6edf7' },
    })
    const batHinge = physics.addHingeJoint({
      object: batObj,
      axis: vec3(0, 0, 1),
      minAngle: -0.58,
      maxAngle: 0.48,
      restAngle: 0.48,
      activeAngle: -0.58,
      driveTorqueNm: 2.8,
      returnTorqueNm: 0.22,
      inertiaKgM2: 0.000042,
    })

    const shotBall = physics.addSphere({
      position: vec3(224, 742, 13.5),
      velocity: vec3(0, 180, 0),
    })
    batHinge.energized = true
    physics.step(0.08)
    // Paddle swung to negative angle and launched the ball rapidly uphill (vy << -500 mm/s)
    expect(batHinge.angle).toBeLessThan(-0.3)
    expect(shotBall.vel.y).toBeLessThan(-500)
    physics.removeSphere(shotBall)

    // 2. Horizontal-axis (1,0,0) free-spinning 3D spinner plate on an overhead z = 36 axle
    //    (above the z = 0..27 ball so the ball rolls cleanly under the axle while spinning the plate 360°!)
    let halfTurns = 0
    const spinnerPlate = world.spawn({
      id: 'spinner_plate',
      position: vec3(320, 420, 36),
      geometry: { kind: 'box', halfExtents: vec3(18, 1.4, 22) }, // spans z = 14..58
      material: { kind: 'chrome', color: '#d8e8f8' },
    })
    const spinnerHinge = physics.addHingeJoint({
      object: spinnerPlate,
      axis: vec3(1, 0, 0), // Horizontal axle! Spins end-over-end through 3D Z!
      inertiaKgM2: 0.0000006, // Stamped sheet-metal target plate
      damping: 1.1,
      spinStepRadians: Math.PI,
      onSpinStep: (_dir, total) => {
        halfTurns = total
      },
    })

    // Fast ball at z = 13.5 strikes lower paddle of plate (~16 mm below the z = 36 overhead axle)
    physics.addSphere({
      position: vec3(320, 480, 13.5),
      velocity: vec3(0, -1450, 0),
    })
    physics.step(0.75)
    expect(halfTurns).toBeGreaterThanOrEqual(5)
    expect(Math.abs(spinnerHinge.angle)).toBeGreaterThan(Math.PI * 5)

    // 3. 1-way hanging wire gate on horizontal axis (1,0,0) at z = 31 with [0, +1.35 rad] stop
    const gateFlap = world.spawn({
      id: 'one_way_flap',
      position: vec3(120, 320, 31),
      geometry: {
        kind: 'box',
        halfExtents: vec3(16, 1.5, 13), // hangs down to z = 18..44 when centered or offset
      },
    })
    // Put hanging geometry below pivot via child mesh so pivot is overhead at z = 32!
    world.remove(gateFlap)
    const gatePivot = world.spawn({ id: 'gate_pivot', position: vec3(120, 320, 36) })
    world.spawn({
      id: 'gate_wire',
      parent: gatePivot,
      position: vec3(0, 0, -12),
      geometry: { kind: 'box', halfExtents: vec3(16, 1.2, 11) }, // hangs down to z = 13..35 at rest
    })
    physics.addHingeJoint({
      object: gatePivot,
      axis: vec3(1, 0, 0),
      minAngle: 0, // Hard stop prevents swinging toward -Y!
      maxAngle: 1.45, // Swings freely upward toward +Y above the 27mm ball!
      restAngle: 0,
      springStiffnessNmPerRad: 0.004,
      inertiaKgM2: 0.0000004,
      damping: 5,
    })

    // Check which direction [0..1.35] opens around +X:
    // Around +X, +angle rotates local (0, 0, -12) to (0, +12*sin(a), -12*cos(a)) -> swings toward +Y!
    // So a ball moving toward +Y pushes the bottom tip toward +Y (opening +angle) and passes right through!
    const forwardBall = physics.addSphere({
      position: vec3(120, 275, 13.5),
      velocity: vec3(0, 650, 0),
    })
    physics.step(0.35)
    expect(forwardBall.pos.y).toBeGreaterThan(345)
    physics.removeSphere(forwardBall)

    // Wait for flap to settle back to restAngle = 0, then shoot a ball in reverse (-Y): blocked by minAngle = 0 stop!
    physics.step(0.4)
    const reverseBall = physics.addSphere({
      position: vec3(120, 365, 13.5),
      velocity: vec3(0, -550, 0),
    })
    physics.step(0.25)
    expect(reverseBall.pos.y).toBeGreaterThan(325)
  })

  it('solves LinearJoint3D Z-retracting drop blocks, Newton cradle recoil, floor apertures, and swept-joint audits', () => {
    const world = new World3D({ width: 500, length: 900, height: 200 })
    const physics = new PhysicsWorld3D(world, { gravity: vec3(0, 0, -9810) })

    // 1. Z-axis retracting drop block: standing at z = 0..28, then retracts below floor to offset = -30
    const dropObj = world.spawn({
      id: 'drop_shield',
      position: vec3(250, 400, 0),
      clipMinZ: 0,
      geometry: { kind: 'box', halfExtents: vec3(18, 5, 28) },
      surface: { bounce: 0.35, grip: 0.1 },
    })
    const dropJoint = physics.addLinearJoint({
      object: dropObj,
      axis: vec3(0, 0, 1),
      minOffset: -32,
      maxOffset: 0,
      initialOffset: 0,
      restOffset: 0,
      stiffnessNPerM: 2400,
      damping: 32,
      massKg: 0.09,
    })

    let dropHits = 0
    physics.setColliderBehavior(dropObj, {
      onContact: () => {
        dropHits++
        dropJoint.setRestOffset(-32)
      },
    })

    const b1 = physics.addSphere({
      position: vec3(250, 450, 13.5),
      velocity: vec3(0, -600, 0),
    })
    physics.step(0.35)
    expect(dropHits).toBe(1)
    // First ball bounced back (+Y) and drop target retracted below floor (offset < -28)
    expect(b1.pos.y).toBeGreaterThan(420)
    expect(dropJoint.offset).toBeLessThan(-28)
    physics.removeSphere(b1)

    // Second ball along the exact same line now rolls straight over the retracted block!
    const b2 = physics.addSphere({
      position: vec3(250, 450, 13.5),
      velocity: vec3(0, -600, 0),
    })
    physics.step(0.25)
    expect(b2.pos.y).toBeLessThan(340)
    physics.removeSphere(b2)

    // 2. 2-ball Newton cradle striking a spring-loaded LinearJoint3D copper anvil
    const anvilObj = world.spawn({
      id: 'copper_anvil',
      position: vec3(120, 200, 14),
      geometry: { kind: 'box', halfExtents: vec3(16, 6, 14) },
    })
    const anvilJoint = physics.addLinearJoint({
      object: anvilObj,
      axis: vec3(0, -1, 0), // recoils in -Y (+offset) when hit from +Y
      minOffset: 0,
      maxOffset: 18,
      initialOffset: 0,
      restOffset: 0,
      stiffnessNPerM: 1200,
      damping: 16,
      massKg: 0.11,
    })

    // Stationary captive ball resting just in front of anvil (y = 200 + 6 + 13.5 = 219.5)
    physics.addSphere({ position: vec3(120, 220, 13.5) })
    // Incoming striker ball hits captive ball from y = 270 -> momentum transfers through captive ball into anvil!
    physics.addSphere({ position: vec3(120, 270, 13.5), velocity: vec3(0, -900, 0) })

    let peakRecoil = 0
    for (let i = 0; i < 40; i++) {
      physics.step(0.005)
      peakRecoil = Math.max(peakRecoil, anvilJoint.offset)
    }
    expect(peakRecoil).toBeGreaterThan(2.5)

    // 3. Floor aperture lets a sphere drop below z = 0 into a sunken subterranean scoop
    const hole = world.spawn({
      id: 'scoop_hole',
      position: vec3(400, 600, 0),
      isTrigger: true,
      geometry: { kind: 'cylinder', radiusBottom: 20, zMin: -40, zMax: 20 },
    })
    physics.addFloorAperture(hole)
    const sinkingBall = physics.addSphere({ position: vec3(400, 600, 13.5) })
    physics.step(0.15)
    expect(sinkingBall.pos.z).toBeLessThan(-5)

    // 4. Swept-joint 3D overlap audit catches a low wire clipping a swinging paddle
    const paddle = world.spawn({
      id: 'test_paddle',
      position: vec3(350, 750, 0),
      geometry: { kind: 'tubePath', points: [vec3(0, 0, 14), vec3(60, 0, 14)], radius: 7 },
    })
    physics.addHingeJoint({
      object: paddle,
      axis: vec3(0, 0, 1),
      minAngle: -0.5,
      maxAngle: 0.5,
      initialAngle: 0.5,
    })
    const lowWire = world.spawn({
      id: 'bad_wire',
      geometry: {
        kind: 'tubePath',
        points: [vec3(385, 725, 16), vec3(385, 745, 16)], // untouched at +0.5 rad, clipped when swung to -0.5 rad!
        radius: 3,
      },
    })
    expect(world.findOverlaps3D()).toHaveLength(0) // Clean at rest pose
    expect(physics.auditSweptJointOverlaps3D().length).toBeGreaterThan(0) // Caught across swing arc!

    // Raising the wire to z = 42 clears the z = 7..21 paddle completely in 3D!
    lowWire.setPosition(0, 0, 26)
    expect(physics.auditSweptJointOverlaps3D()).toHaveLength(0)
  })
})

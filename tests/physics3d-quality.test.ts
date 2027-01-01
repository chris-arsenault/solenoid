import { describe, expect, it } from 'vitest'
import {
  PhysicsWorld3D,
  SolenoidCoil3D,
} from '../src/engine/physics3d'
import {
  PHYSICAL_MATERIAL_PRESETS,
  World3D,
  add3,
  combinePairwiseMaterial3D,
  cross3,
  dot3,
  evaluatePairwiseRestitution3D,
  len3,
  lenSq3,
  loftRibbonAlongPath3D,
  quatFromAxisAngle,
  scale3,
  sub3,
  vec3,
} from '../src/engine/world3d'

describe('Adversarial 3D Material, Frictional Impact, Anti-Tunneling & E&M Physics Verification', () => {
  it('1. guarantees energy passivity (ΔE_k <= 0 at e=0), exact normal separation on angled light hinges, clamped-stop remainder depenetration & acute V-wedge stability', () => {
    // 1a. Grazing oblique impacts against a featherweight angled hinge where off-diagonal K_nt = k_h * c_n * c_t != 0
    for (const bladeAngle of [-0.62, +0.62]) {
      const world = new World3D({ width: 400, length: 400 })
      const physics = new PhysicsWorld3D(world, {
        floorZ: null,
        gravity: vec3(0, 0, 0),
      })

      const paddle = world.spawn({
        id: 'angled_light_paddle',
        position: vec3(160, 200, 0),
        geometry: {
          kind: 'box',
          halfExtents: vec3(42, 4, 18),
        },
        material: { kind: 'rubber', color: '#e2eaf4' },
        surface: {
          bounce: 0,
          baseRestitution: 0,
          grip: 0.82,
          kineticFriction: 0.82,
          staticFriction: 0.95,
          rollingResistance: 0,
        },
      })
      const hinge = physics.addHingeJoint({
        object: paddle,
        axis: vec3(0, 0, 1),
        initialAngle: bladeAngle,
        damping: 0,
        inertiaKgM2: 0.00000045, // Featherweight blade -> massive off-diagonal K_nt coupling!
      })

      // Place sphere just touching the rotated blade face near its outer tip with high oblique closing + tangential slip
      const tipWorld = paddle.pointToWorld(vec3(30, 4 + 13.4, 0))
      const faceNormal = paddle.dirToWorld(vec3(0, 1, 0))
      const faceTan = paddle.dirToWorld(vec3(1, 0, 0))
      const vInit = add3(scale3(faceNormal, -1350), scale3(faceTan, 2100))

      const ball = physics.addSphere({
        position: tipWorld,
        velocity: vInit,
        surface: {
          bounce: 0,
          baseRestitution: 0,
          grip: 0.82,
          kineticFriction: 0.82,
          staticFriction: 0.95,
          rollingResistance: 0,
        },
      })

      const kineticEnergyJ = () => {
        // v in mm/s -> m/s (*1e-3); I_ball = 2/5 m R^2 => 1/2 I ω^2 = 1/5 m |w|^2
        const v2 = lenSq3(ball.vel) * 1e-6
        const w2 = lenSq3(ball.angVel) * 1e-6
        const hI = hinge.inertiaKgMm2 * 1e-6
        return 0.5 * ball.massKg * v2 + 0.2 * ball.massKg * w2 + 0.5 * hI * hinge.omega * hinge.omega
      }

      const eBefore = kineticEnergyJ()
      physics.step(0.0005)
      const eAfter = kineticEnergyJ()

      // Strictly passive at e = 0: zero unphysical kinetic energy creation!
      expect(eAfter).toBeLessThanOrEqual(eBefore + 1e-9)

      // Post-impact relative normal contact velocity must be non-penetrating (>= 0)!
      const sampleAfter = paddle.sampleSurface3D(ball.pos)!
      const vSurfAfter = scale3(
        cross3(hinge.worldAxis, sub3(sampleAfter.closest, hinge.worldPivot)),
        hinge.omega,
      )
      const vPatchAfter = add3(ball.vel, cross3(sampleAfter.normal, ball.angVel))
      const vnRelAfter = dot3(sub3(vPatchAfter, vSurfAfter), sampleAfter.normal)
      expect(vnRelAfter).toBeGreaterThanOrEqual(-1e-3)
    }

    // 1b. Clamped-stop remainder depenetration: featherweight gate 0.005 rad from minAngle=0 stop
    //     overlapped by 6.0 mm transfers 100% of unclamped remainder onto the sphere!
    {
      const world = new World3D({ width: 300, length: 300 })
      const physics = new PhysicsWorld3D(world, { floorZ: null, gravity: vec3(0, 0, 0) })
      const pivot = world.spawn({ id: 'stop_pivot', position: vec3(150, 150, 36) })
      const flap = world.spawn({
        id: 'stop_flap',
        parent: pivot,
        position: vec3(0, 0, -22),
        geometry: { kind: 'box', halfExtents: vec3(18, 2, 14) },
      })
      const gate = physics.addHingeJoint({
        object: pivot,
        axis: vec3(1, 0, 0),
        minAngle: 0,
        maxAngle: 1.3,
        initialAngle: 0.005, // Barely off the minAngle=0 hard stop!
        inertiaKgM2: 0.0000003,
      })

      // Overlap flap by ~6 mm from +Y side pushing gate into minAngle = 0 stop
      const ball = physics.addSphere({
        position: vec3(150, 150 + 2 + 13.5 - 6.0, 14),
        velocity: vec3(0, -400, 0),
      })
      physics.step(0.001)
      expect(gate.angle).toBeCloseTo(0, 4)
      const postSample = flap.sampleSurface3D(ball.pos)!
      // Zero unresolved overlap despite gate clamping against stop after 0.005 rad!
      expect(postSample.signedDistance).toBeGreaterThanOrEqual(ball.radius - 0.05)
      expect(ball.vel.y).toBeGreaterThanOrEqual(0)
    }

    // 1c. Acute 44° V-wedge + floor 3-plane trihedral pocket solved cleanly by 4-contact PGS
    {
      const world = new World3D({ width: 400, length: 400 })
      const physics = new PhysicsWorld3D(world, { gravity: vec3(0, 1800, -9810) })
      const halfAngle = (22 * Math.PI) / 180 // 44° included acute V-wedge!

      world.spawn({
        id: 'wedge_left',
        position: vec3(182, 220, 18),
        rotation: quatFromAxisAngle(vec3(0, 0, 1), -halfAngle),
        geometry: { kind: 'box', halfExtents: vec3(6, 90, 18) },
      })
      world.spawn({
        id: 'wedge_right',
        position: vec3(218, 220, 18),
        rotation: quatFromAxisAngle(vec3(0, 0, 1), halfAngle),
        geometry: { kind: 'box', halfExtents: vec3(6, 90, 18) },
      })

      const wedgeBall = physics.addSphere({
        position: vec3(200, 175, 13.5),
        velocity: vec3(35, 950, 0),
      })
      physics.step(0.35)

      const compiled = world.getCompiledSurface()
      const contacts = compiled.sampleSphereContacts3D(wedgeBall.pos, wedgeBall.radius + 0.15)
      expect(contacts.length).toBeGreaterThanOrEqual(2)
      const sCheck = compiled.sample3D(wedgeBall.pos)!
      expect(sCheck.signedDistance).toBeGreaterThanOrEqual(wedgeBall.radius - 0.25)
      expect(wedgeBall.pos.z).toBeCloseTo(13.5, 1)
    }
  })

  it('2. models 3D frictional sphere-vs-sphere spin/throw transfer, angular momentum conservation & Thornton/viscoelastic material laws', () => {
    // 2a. Sphere-vs-sphere spin transfer & total 3D linear + angular momentum conservation
    {
      const world = new World3D({ width: 400, length: 400 })
      const physics = new PhysicsWorld3D(world, { floorZ: null, gravity: vec3(0, 0, 0) })

      // Cue ball moving +X with strong topspin + sidespin hits stationary object ball at a 25° cut angle
      const r = 13.5
      const impactOffsetY = 2 * r * Math.sin((25 * Math.PI) / 180)
      const impactOffsetX = 2 * r * Math.cos((25 * Math.PI) / 180) - 0.2

      const cue = physics.addSphere({
        position: vec3(200 - impactOffsetX, 200 - impactOffsetY, 50),
        velocity: vec3(1600, 0, 0),
        angularVelocity: vec3(0, 900, 750), // Topspin + English sidespin
      })
      const target = physics.addSphere({
        position: vec3(200, 200, 50),
        velocity: vec3(0, 0, 0),
        angularVelocity: vec3(0, 0, 0),
      })

      const totalLinMom = () =>
        add3(scale3(cue.vel, cue.massKg), scale3(target.vel, target.massKg))
      const totalAngMomAboutOrigin = () => {
        // L_i = r_i × (m_i v_i) + I_i ω_i; since angVel = R * ω_i and I_i = 0.4 m_i R^2, I_i ω_i = 0.4 m_i R * angVel
        const term = (b: typeof cue) =>
          add3(
            cross3(b.pos, scale3(b.vel, b.massKg)),
            scale3(b.angVel, 0.4 * b.massKg * b.radius),
          )
        return add3(term(cue), term(target))
      }

      const pBefore = totalLinMom()
      const lBefore = totalAngMomAboutOrigin()

      // Line of centers before impact
      const lineOfCenters = sub3(target.pos, cue.pos)
      const expectedFrictionlessAngle = Math.atan2(lineOfCenters.y, lineOfCenters.x)

      physics.step(0.0002)

      const pAfter = totalLinMom()
      const lAfter = totalAngMomAboutOrigin()

      // Exact conservation of 3D linear momentum and 3D angular momentum
      expect(len3(sub3(pAfter, pBefore))).toBeLessThan(1e-4)
      expect(len3(sub3(lAfter, lBefore)) / len3(lBefore)).toBeLessThan(1e-3)

      // Object ball acquired real 3D spin from tangential friction + pivoting patch contact!
      expect(len3(target.angVel)).toBeGreaterThan(25)
      // Frictional cut-shot throw deflects object ball away from pure frictionless line-of-centers!
      const actualThrowAngle = Math.atan2(target.vel.y, target.vel.x)
      expect(Math.abs(actualThrowAngle - expectedFrictionlessAngle)).toBeGreaterThan(0.01)
    }

    // 2b. Pairwise Thornton elastoplastic steel-on-steel velocity-dependent restitution
    const measureHeadOnRestitution = (
      kindA: 'steel' | 'ceramic',
      kindB: 'steel' | 'ceramic',
      closingSpeedMmPerS: number,
    ) => {
      const world = new World3D({ width: 400, length: 400 })
      const physics = new PhysicsWorld3D(world, { floorZ: null, gravity: vec3(0, 0, 0) })
      const a = physics.addSphere({
        position: vec3(200 - 26.9, 200, 50),
        velocity: vec3(closingSpeedMmPerS * 0.5, 0, 0),
        material: { kind: kindA, color: '#dde7f2' },
      })
      const b = physics.addSphere({
        position: vec3(200, 200, 50),
        velocity: vec3(-closingSpeedMmPerS * 0.5, 0, 0),
        material: { kind: kindB, color: '#f5f2eb' },
      })
      physics.step(0.001)
      return {
        e: (b.vel.x - a.vel.x) / closingSpeedMmPerS,
        massA: a.massKg,
        massB: b.massKg,
        velA: a.vel.x,
        velB: b.vel.x,
      }
    }

    const gentleClink = measureHeadOnRestitution('steel', 'steel', 130)
    const violentSmash = measureHeadOnRestitution('steel', 'steel', 4600)
    // Gentle 130 mm/s elastic steel clink rebounds crisply (> 0.88), whereas 4.6 m/s smash yields plastically (< 0.62)!
    expect(gentleClink.e).toBeGreaterThan(0.88)
    expect(violentSmash.e).toBeLessThan(0.62)

    // Ceramic sphere is ~2.4x lighter than steel (33.5g vs 80g) from bulk density and rebounds faster in asymmetric collision!
    const steelVsCeramic = measureHeadOnRestitution('steel', 'ceramic', 1200)
    expect(steelVsCeramic.massB).toBeLessThan(steelVsCeramic.massA * 0.5)
    expect(Math.abs(steelVsCeramic.velB)).toBeGreaterThan(Math.abs(steelVsCeramic.velA) * 1.4)

    // 2c. Smooth viscoelastic steel-on-rubber restitution curve across 5..300 mm/s (ZERO 95 mm/s step cliff!)
    const steelRubberPair = combinePairwiseMaterial3D(
      PHYSICAL_MATERIAL_PRESETS.steel,
      13.5,
      PHYSICAL_MATERIAL_PRESETS.rubber,
      Infinity,
    )
    let maxStepJump = 0
    let prevE = evaluatePairwiseRestitution3D(steelRubberPair, 5)
    for (let v = 6; v <= 300; v++) {
      const currE = evaluatePairwiseRestitution3D(steelRubberPair, v)
      maxStepJump = Math.max(maxStepJump, Math.abs(currE - prevE))
      prevE = currE
    }
    // Old 95 mm/s step cliff had a ~0.78 jump in 1 mm/s; continuous model is C^∞ smooth (< 0.045 per 1 mm/s everywhere)!
    expect(maxStepJump).toBeLessThan(0.05)
    expect(evaluatePairwiseRestitution3D(steelRubberPair, 60)).toBeGreaterThan(0.65)
  })

  it('3. dissipates vertical drilling English spin via Hertzian patch pivoting friction and flat rolling via C_rr', () => {
    // 3a. Pure vertical drilling spin (ω_z) on flat rubber vs wood vs steel floor
    const runPivotSpinDecay = (floorKind: 'rubber' | 'wood' | 'steel') => {
      const world = new World3D({ width: 300, length: 300 })
      const physics = new PhysicsWorld3D(world, {
        gravity: vec3(0, 0, -9810),
        floorSurface: PHYSICAL_MATERIAL_PRESETS[floorKind],
      })
      const s = physics.addSphere({
        position: vec3(150, 150, 13.5),
        angularVelocity: vec3(0, 0, 500),
      })
      physics.step(0.6)
      return s.angVel.z
    }

    const spinRubber = runPivotSpinDecay('rubber')
    const spinWood = runPivotSpinDecay('wood')
    const spinSteel = runPivotSpinDecay('steel')

    expect(spinSteel).toBeLessThan(490) // Decays rather than spinning forever!
    expect(spinWood).toBeLessThan(spinSteel) // Wood damps drilling spin faster than hardened steel
    expect(spinRubber).toBeLessThan(spinWood) // Soft conformable rubber patch damps drilling spin fastest!

    // 3b. Rolling resistance (C_rr) on flat horizontal rubber vs steel deck (starting in pure rolling v_x = w_y)
    const runFlatRoll = (floorKind: 'rubber' | 'steel') => {
      const world = new World3D({ width: 600, length: 300 })
      const physics = new PhysicsWorld3D(world, {
        gravity: vec3(0, 0, -9810),
        floorSurface: PHYSICAL_MATERIAL_PRESETS[floorKind],
      })
      const s = physics.addSphere({
        position: vec3(60, 150, 13.5),
        velocity: vec3(400, 0, 0),
        angularVelocity: vec3(0, 400, 0), // Pure rolling state: v + n × w = (400,0,0) + (-400,0,0) = 0
      })
      physics.step(0.8)
      return s.vel.x
    }

    const speedSteel = runFlatRoll('steel')
    const speedRubber = runFlatRoll('rubber')
    expect(speedSteel).toBeLessThan(398)
    expect(speedRubber).toBeLessThan(speedSteel - 35)
  })

  it('4. prevents tunneling at 16,000 mm/s (no 11 m/s clamp) against 2.4mm thin plates, recovers solid-floor penetrations & has exact curb/bevel SDFs', () => {
    // 4a. 16,000 mm/s hyper-fast shot (above removed 11,000 mm/s clamp) into a 2.4mm-thick free spinner & 2.0mm thin wall
    const world = new World3D({ width: 400, length: 600 })
    const physics = new PhysicsWorld3D(world, { gravity: vec3(0, 0, -9810) })

    const spinnerPlate = world.spawn({
      id: 'thin_spinner',
      position: vec3(200, 340, 36),
      geometry: { kind: 'box', halfExtents: vec3(22, 1.2, 22) }, // 2.4 mm total thickness!
      material: { kind: 'chrome', color: '#dde7f2' },
    })
    let spinSteps = 0
    physics.addHingeJoint({
      object: spinnerPlate,
      axis: vec3(1, 0, 0),
      inertiaKgM2: 0.0000006,
      damping: 0.8,
      spinStepRadians: Math.PI,
      onSpinStep: (_d, total) => {
        spinSteps = total
      },
    })

    const thinBackstop = world.spawn({
      id: 'thin_wall',
      csg: 'distinct',
      position: vec3(200, 180, 20),
      geometry: { kind: 'box', halfExtents: vec3(60, 1.0, 24) }, // 2.0 mm razor-thin backstop!
    })
    void thinBackstop

    const bullet = physics.addSphere({
      position: vec3(200, 470, 13.5),
      velocity: vec3(0, -16500, 0), // 16.5 m/s!
    })

    physics.step(0.001)
    // Proves the 11,000 mm/s artificial velocity clamp is completely gone!
    expect(Math.abs(bullet.vel.y)).toBeGreaterThan(16000)

    physics.step(0.05)
    // Bullet spun the 2.4mm spinner violently AND bounced off the 2.0mm backstop at y=180 without tunneling!
    expect(spinSteps).toBeGreaterThanOrEqual(4)
    expect(bullet.pos.y).toBeGreaterThan(180)

    // 4b. Solid-floor recovery even when prevPos.z < floorZ (no permanent floor disablement bug)
    const depressedBall = physics.addSphere({
      position: vec3(100, 500, 13.5),
      velocity: vec3(0, 0, -500),
    })
    // Simulate an extreme external push forcing both pos.z and prevPos.z below floorZ = 0 over solid floor
    depressedBall.pos.z = -1.2
    depressedBall.prevPos.z = -1.2
    physics.step(0.08)
    expect(depressedBall.pos.z).toBeCloseTo(13.5, 1)

    // 4c. Continuous cross-section ribbon curb SDF (zero vertical tube ripples) & unit-gradient Euclidean CSG rim chamfer
    const ribbon = world.spawn({
      id: 'smooth_curb_ramp',
      geometry: {
        kind: 'ribbonSurface',
        sections: loftRibbonAlongPath3D([vec3(80, 300, 40), vec3(80, 200, 40)], 50),
        thickness: 4,
        sideWallHeight: 14,
        sideWallRadius: 2,
      },
    })
    // Sample inner face of right curb (x = 80 + 25 = 105, wallR = 2 -> inner wall at x = 103;
    // probe at x = 100 where curb dist = 3.0 mm, across z = 43.5..53.5 above floor dist > 3.0 mm)
    const curbDists: number[] = []
    for (let z = 43.5; z <= 53.5; z += 0.5) {
      curbDists.push(ribbon.sampleSurface3D(vec3(100, 250, z))!.signedDistance)
    }
    const minCurb = Math.min(...curbDists)
    const maxCurb = Math.max(...curbDists)
    // Exact vertical curb wall has ZERO stacked-tube washboard oscillation (< 1e-6 mm variance)!
    expect(maxCurb - minCurb).toBeLessThan(1e-5)

    // Check unit-gradient |∇d| ≈ 1 on compiled CSG cutout circular rim bevel
    const csgWorld = new World3D({ width: 300, length: 300 })
    csgWorld.spawn({
      id: 'slab',
      position: vec3(150, 150, -15),
      geometry: { kind: 'box', halfExtents: vec3(100, 100, 15) },
    })
    csgWorld.spawn({
      id: 'bore',
      csg: 'subtract',
      position: vec3(150, 150, 0),
      geometry: { kind: 'cylinder', radiusBottom: 24, zMin: -25, zMax: 10 },
    })
    const compiled = csgWorld.compileSurface({ cutoutRimBevelMm: 2.0 })
    // Probe right inside the 2.0 mm 45° rim bevel fan at r = 24.4, z = 0.4
    const pRim = vec3(150 + 24.4, 150, 0.4)
    const eps = 1e-3
    const gx =
      (compiled.sample3D(vec3(pRim.x + eps, pRim.y, pRim.z))!.signedDistance -
        compiled.sample3D(vec3(pRim.x - eps, pRim.y, pRim.z))!.signedDistance) /
      (2 * eps)
    const gz =
      (compiled.sample3D(vec3(pRim.x, pRim.y, pRim.z + eps))!.signedDistance -
        compiled.sample3D(vec3(pRim.x, pRim.y, pRim.z - eps))!.signedDistance) /
      (2 * eps)
    expect(Math.hypot(gx, gz)).toBeCloseTo(1.0, 2)
  })

  it('5. models coupled RL + reluctance (F ∝ I²), motional back-EMF, dynamic EOS re-closure, center diverters & direct tunable mass-coupled strikers', () => {
    // 5a. Quadratic low-current reluctance F ∝ I² + high-current core saturation
    const testCoil = new SolenoidCoil3D({ saturationCurrentA: 15 })
    const f1 = testCoil.evaluateForceN(0.4, 1.0)
    const f2 = testCoil.evaluateForceN(0.4, 2.0)
    const f40 = testCoil.evaluateForceN(0.4, 40.0)
    const f80 = testCoil.evaluateForceN(0.4, 80.0)
    expect(f2 / f1).toBeCloseTo(4.0, 1) // F ∝ I² in linear regime
    expect(f80 / f40).toBeLessThan(1.05) // Ferromagnetic core saturation plateau at I >> I_sat

    // 5b. Motional back-EMF dips mid-stroke current compared to locked-rotor coil
    const makeFlipperRig = (inertiaKgM2: number) => {
      const w = new World3D({ width: 300, length: 300 })
      const p = new PhysicsWorld3D(w, { floorZ: null, gravity: vec3(0, 0, 0) })
      const bat = w.spawn({
        id: 'bat',
        position: vec3(100, 200, 0),
        geometry: { kind: 'tubePath', points: [vec3(0, 0, 14), vec3(74, 0, 14)], radius: 8 },
        material: { kind: 'rubber', color: '#eef4fc' },
      })
      const joint = p.addHingeJoint({
        object: bat,
        axis: vec3(0, 0, 1),
        minAngle: -0.58,
        maxAngle: 0.48,
        restAngle: 0.48,
        activeAngle: -0.58,
        driveTorqueNm: 2.8,
        returnTorqueNm: 0.18,
        inertiaKgM2,
      })
      return { w, p, joint }
    }

    const lockedRig = makeFlipperRig(100) // Locked rotor (ω ≈ 0)
    const fastRig = makeFlipperRig(0.000038) // Fast moving armature (ω >> 0 -> back-EMF > 0!)
    lockedRig.joint.energized = true
    fastRig.joint.energized = true
    lockedRig.p.step(0.007)
    fastRig.p.step(0.007)
    expect(fastRig.joint.solenoid!.lastBackEmfV).toBeGreaterThan(1.5)
    expect(fastRig.joint.coilCurrentA).toBeLessThan(lockedRig.joint.coilCurrentA - 0.35)

    // 5c. Dynamic position-based EOS hysteresis: opens at top stop, RE-CLOSES full power when ball knocks bat down!
    fastRig.p.step(0.06)
    expect(fastRig.joint.angle).toBeCloseTo(-0.58, 2)
    expect(fastRig.joint.eosOpen).toBe(true)
    const holdCurrentA = fastRig.joint.coilCurrentA
    expect(holdCurrentA).toBeLessThan(3.5) // Low EOS hold current that still firmly overcomes return spring!

    // Smash a heavy fast sphere downward into the held bat tip at x = 100 + 62*cos(-0.58)
    const tipX = 100 + 62 * Math.cos(-0.58)
    const tipY = 200 + 62 * Math.sin(-0.58)
    fastRig.p.addSphere({
      position: vec3(tipX, tipY - 22, 14),
      velocity: vec3(0, 4800, 0),
      massKg: 0.16,
    })
    fastRig.p.step(0.008)
    // Ball impact deflected the bat back past eosRecloseFraction -> EOS re-closed full power winding!
    expect(fastRig.joint.angle).toBeGreaterThan(-0.46)
    expect(fastRig.joint.eosOpen).toBe(false)
    expect(fastRig.joint.coilCurrentA).toBeGreaterThan(holdCurrentA + 2.5)

    // 5d. Center-resting diverter stability (returnTorqueNm pulls strictly to restAngle = 0, never to minAngle = -0.45!)
    {
      const w = new World3D({ width: 300, length: 300 })
      const p = new PhysicsWorld3D(w, { floorZ: null, gravity: vec3(0, 0, 0) })
      const divObj = w.spawn({
        id: 'center_diverter',
        position: vec3(150, 150, 0),
        geometry: { kind: 'box', halfExtents: vec3(32, 3, 16) },
      })
      const div = p.addHingeJoint({
        object: divObj,
        axis: vec3(0, 0, 1),
        minAngle: -0.45,
        maxAngle: 0.45,
        restAngle: 0,
        activeAngle: 0.45,
        driveTorqueNm: 1.8,
        returnTorqueNm: 0.18,
        damping: 14,
      })
      div.energized = true
      p.step(0.08)
      expect(div.angle).toBeGreaterThan(0.42)

      div.energized = false
      p.step(0.55)
      expect(div.angle).toBeCloseTo(0, 2) // Settled cleanly at center 0, NOT driven to -0.45!
    }

    // 5e. Direct tunable mass-coupled SolenoidStriker3D: inductive ramp (no 0ms velocity teleport),
    //     direct 1:1 speed calibration for 80g steel balls & faster launch for lighter 33.5g ceramic balls
    {
      const runBumperStrike = (ballKind: 'steel' | 'ceramic') => {
        const bw = new World3D({ width: 300, length: 300 })
        const bp = new PhysicsWorld3D(bw, { gravity: vec3(0, 0, -9810) })
        const bumper = bw.spawn({
          id: 'pop_bumper',
          position: vec3(150, 150, 0),
          geometry: { kind: 'cylinder', radiusBottom: 20, zMin: 0, zMax: 30 },
          material: { kind: 'rubber', color: '#eef4fc' },
        })
        bp.setColliderBehavior(bumper, {
          activeImpulse: { mode: 'radial-xy', speed: 580, minClosingSpeed: 20 },
        })
        const striker = bp.getColliderStriker(bumper)!
        const ball = bp.addSphere({
          position: vec3(150 + 20 + 13.4, 150, 13.5),
          velocity: vec3(-120, 0, 0),
          material: { kind: ballKind, color: '#ffffff' },
        })

        // After 0.5 ms: switch closed, coil drive is still ramping up (not a 0ms magic velocity teleport!)
        bp.step(0.0005)
        const speedAtHalfMs = ball.vel.x

        // After 10 ms: full electromechanical stroke has delivered calibrated momentum to the ball
        bp.step(0.01)
        return {
          speedAtHalfMs,
          finalSpeed: ball.vel.x,
          peakDrive: striker.coilDrive,
        }
      }

      const steelKick = runBumperStrike('steel')
      const ceramicKick = runBumperStrike('ceramic')
      expect(steelKick.speedAtHalfMs).toBeLessThan(360) // Not instant 580 mm/s at 0.5 ms!
      expect(steelKick.finalSpeed).toBeGreaterThan(450)
      expect(steelKick.finalSpeed).toBeLessThan(780) // Directly matches ~580 mm/s tuning target without runaway!
      expect(ceramicKick.finalSpeed).toBeGreaterThan(steelKick.finalSpeed * 1.2) // Lighter 33.5g ceramic accelerates faster!
    }
  })

  it('6. models 3D MagneticPole3D monotonic Kelvin attraction, ceramic immunity, anisotropic eddy spin torque & linear Lenz drag', () => {
    // 6a. Monotonic Kelvin force peaking at minimum air gap & complete immunity of non-magnetic ceramic spheres
    const measureInitialKelvinAccel = (gapMm: number, kind: 'steel' | 'ceramic') => {
      const w = new World3D({ width: 400, length: 400 })
      const p = new PhysicsWorld3D(w, { floorZ: null, gravity: vec3(0, 0, 0) })
      p.addMagneticPole({
        position: vec3(150, 200, 50),
        axis: vec3(1, 0, 0),
        poleRadiusMm: 18,
        permanentFluxDensityT: 1.15,
      })
      const ball = p.addSphere({
        position: vec3(150 + 13.5 + gapMm, 200, 50),
        material: { kind, color: '#ffffff' },
      })
      p.step(0.001)
      return -ball.vel.x / 0.001 // Inward attraction acceleration toward -X (mm/s²)
    }

    const accGap2 = measureInitialKelvinAccel(2, 'steel')
    const accGap12 = measureInitialKelvinAccel(12, 'steel')
    const accGap28 = measureInitialKelvinAccel(28, 'steel')
    const accCeramic = measureInitialKelvinAccel(2, 'ceramic')

    expect(accGap2).toBeGreaterThan(accGap12 * 2.5)
    expect(accGap12).toBeGreaterThan(accGap28 * 2.5)
    expect(accGap28).toBeGreaterThan(0)
    expect(Math.abs(accCeramic)).toBe(0) // Non-magnetic ceramic feels strictly zero Kelvin attraction!

    // 6b. Anisotropic rotational eddy-current braking: ω ⊥ B decays rapidly while ω ∥ B is 100% conserved!
    {
      const w = new World3D({ width: 300, length: 300 })
      const p = new PhysicsWorld3D(w, { floorZ: null, gravity: vec3(0, 0, 0) })
      // Uniform-axis +Z magnetic pole directly beneath centered sphere
      p.addMagneticPole({
        position: vec3(150, 150, 20),
        axis: vec3(0, 0, 1),
        poleRadiusMm: 36,
        permanentFluxDensityT: 1.4,
      })
      const steelBall = p.addSphere({
        position: vec3(150, 150, 35),
        angularVelocity: vec3(600, 0, 600), // ω_x ⊥ B_z, ω_z ∥ B_z
      })
      // Lock position via zero velocity / counteract axial pull by testing pure EddyBrakeZone3D too
      p.removeSphere(steelBall)

      const zoneVol = w.spawn({
        id: 'eddy_test_vol',
        position: vec3(150, 150, 50),
        isTrigger: true,
        geometry: { kind: 'box', halfExtents: vec3(80, 80, 40) },
      })
      p.removeMagneticPole(p.magneticPoles[0])
      p.addEddyBrakeZone({
        volume: zoneVol,
        fluxDensityT: 1.05,
        fieldAxis: vec3(0, 0, 1),
        polePitchMm: 24,
      })

      const spinningSteel = p.addSphere({
        position: vec3(150, 150, 50),
        angularVelocity: vec3(600, 0, 600),
        material: { kind: 'steel', color: '#dde7f2' },
      })
      const spinningCeramic = p.addSphere({
        position: vec3(195, 150, 50),
        angularVelocity: vec3(600, 0, 600),
        material: { kind: 'ceramic', color: '#faf6ef' },
      })

      p.step(0.03)
      // Steel transverse spin (ω_x ⊥ B_z) decayed by > 95%, while parallel spin (ω_z ∥ B_z) stayed 600.0!
      expect(spinningSteel.angVel.x).toBeLessThan(30)
      expect(spinningSteel.angVel.z).toBeCloseTo(600, 4)
      // Non-conducting ceramic sphere conserved BOTH components completely!
      expect(spinningCeramic.angVel.x).toBeCloseTo(600, 4)
      expect(spinningCeramic.angVel.z).toBeCloseTo(600, 4)
    }

    // 6c. Linear-in-v Lenz drag below 120 mm/s (no step cutoff!) & coupled spin+linear braking (no exit topspin surge!)
    {
      const w = new World3D({ width: 500, length: 300 })
      const p = new PhysicsWorld3D(w, {
        gravity: vec3(0, 0, -9810),
        floorSurface: PHYSICAL_MATERIAL_PRESETS.rubber, // High-grip deck after brake strip
      })
      const stripVol = w.spawn({
        id: 'eddy_strip',
        position: vec3(150, 150, 15),
        isTrigger: true,
        geometry: { kind: 'box', halfExtents: vec3(32, 40, 25) }, // 64 mm brake strip: spans x = 118..182
      })
      p.addEddyBrakeZone({
        volume: stripVol,
        fluxDensityT: 0.45,
        fieldAxis: vec3(0, 0, 1),
        polePitchMm: 22,
      })

      // 1) Slow 65 mm/s creeping ball (below the old 120 mm/s deadzone!) still feels linear Lenz drag
      const creepBall = p.addSphere({
        position: vec3(130, 150, 13.5),
        velocity: vec3(65, 0, 0),
        angularVelocity: vec3(0, 65, 0),
      })
      p.step(0.08)
      expect(creepBall.vel.x).toBeLessThan(61)
      p.removeSphere(creepBall)

      // 2) Fast pure-rolling topspin ball (1,800 mm/s) traversing x = 118..182 and exiting onto high-grip rubber at x > 196:
      //    Because eddy braking damps ω_y ⊥ B_z simultaneously with v_x, speed NEVER surges up after exiting!
      const fastBall = p.addSphere({
        position: vec3(70, 150, 13.5),
        velocity: vec3(1800, 0, 0),
        angularVelocity: vec3(0, 1800, 0),
      })
      let exitSpeed: number | null = null
      let maxPostExitSpeed = 0
      for (let step = 0; step < 100; step++) {
        p.step(0.004)
        if (fastBall.pos.x > 198) {
          if (exitSpeed === null) exitSpeed = fastBall.vel.x
          maxPostExitSpeed = Math.max(maxPostExitSpeed, fastBall.vel.x)
        }
      }
      expect(exitSpeed).not.toBeNull()
      expect(exitSpeed!).toBeLessThan(1250)
      expect(maxPostExitSpeed).toBeLessThanOrEqual(exitSpeed! + 1.0) // Zero post-exit topspin surge!
    }
  })
})

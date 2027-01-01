import { describe, expect, it } from 'vitest'
import { PhysicsWorld3D } from '../src/engine/physics3d'
import { Renderer3D } from '../src/engine/renderer3d'
import {
  World3D,
  quatFromAxisAngle,
  vec2,
  vec3,
} from '../src/engine/world3d'

describe('surface-compiler3d — disjoint 3D surface compilation, fuzzy joining, hard-angle smoothing & CSG', () => {
  it('fuzzy-welds disjoint tubes and collinear wall boxes across micro-gaps, eliminating ghost-seam kicks', () => {
    // 1. Disjoint collinear Box walls separated by a 2.4 mm micro-gap (within default 3.0 mm fuzzyJoinGapMm)
    const runSkimTest = (csgMode: 'union' | 'distinct') => {
      const world = new World3D({ width: 400, length: 700 })
      const physics = new PhysicsWorld3D(world, { gravity: vec3(0, 0, -9810) })

      world.spawn({
        id: 'wall_upper',
        csg: csgMode,
        position: vec3(90, 220, 16),
        geometry: { kind: 'box', halfExtents: vec3(10, 80, 16) }, // y = 140..300, right face at x = 100
        surface: { bounce: 0.25, grip: 0.02 },
      })
      world.spawn({
        id: 'wall_lower',
        csg: csgMode,
        position: vec3(90, 382.4, 16), // y = 302.4..462.4 -> 2.4 mm gap at y = 300..302.4!
        geometry: { kind: 'box', halfExtents: vec3(10, 80, 16) },
        surface: { bounce: 0.25, grip: 0.02 },
      })

      // Skim a sphere down the x = 100 wall face pressed lightly inward (-X) across the y = 301.2 gap
      const ball = physics.addSphere({
        position: vec3(113.4, 240, 13.5),
        velocity: vec3(-18, 850, 0),
      })
      physics.step(0.24)
      return { world, ball }
    }

    const compiledRun = runSkimTest('union')
    const compiled = compiledRun.world.getCompiledSurface()
    expect(compiled.seams.length).toBe(1)
    expect(compiled.seams[0].minGapMm).toBeCloseTo(2.4, 1)
    // Inside the 2.4mm gap midpoint (90, 301.2, 16), the flush inset weld bridge seals the interior crack
    // while keeping the outer x = 100 wall skin completely flush (zero outward speed-bump)!
    const gapMidSample = compiled.sample3D(vec3(90, 301.2, 16))!
    expect(gapMidSample.signedDistance).toBeLessThan(0.2)
    // Ball glided smoothly past y = 360 hugging x ≈ 113.5 without popping off the seam
    expect(compiledRun.ball.pos.y).toBeGreaterThan(360)
    expect(compiledRun.ball.pos.x).toBeLessThan(116)

    // 2. Three disjoint TubePath rails (1.9 mm gap at joint 1, overlapping butt-weld at joint 2)
    const tubeWorld = new World3D({ width: 400, length: 700 })
    tubeWorld.spawn({
      id: 'rail_a',
      geometry: { kind: 'tubePath', points: [vec3(60, 120, 14), vec3(60, 260, 14)], radius: 5 },
    })
    tubeWorld.spawn({
      id: 'rail_b',
      geometry: { kind: 'tubePath', points: [vec3(60, 271.9, 14), vec3(140, 360, 14)], radius: 5 }, // 1.9mm surface gap (center dist 11.9 <= 5+5+3)
    })
    tubeWorld.spawn({
      id: 'rail_c',
      geometry: { kind: 'tubePath', points: [vec3(140, 360, 14), vec3(140, 500, 14)], radius: 5 }, // shared vertex butt-weld
    })

    const tubeCompiled = tubeWorld.getCompiledSurface()
    // All 3 disjoint tube segments compiled into 1 continuous arc-filleted proxy!
    expect(tubeCompiled.renderProxies).toHaveLength(1)
    expect(tubeCompiled.renderProxies[0].geometry.kind).toBe('tubePath')
    if (tubeCompiled.renderProxies[0].geometry.kind === 'tubePath') {
      // Interior hard 42° kinks were expanded into smooth multi-point tangent circular arcs
      expect(tubeCompiled.renderProxies[0].geometry.points.length).toBeGreaterThan(8)
    }
    // Intentional chain endpoint weld produces 0 false overlap errors
    expect(tubeWorld.findOverlaps3D()).toHaveLength(0)
  })

  it('smooths hard slope creases (flat deck -> 22° ramp) and lateral wall kinks while keeping 90° wall-to-floor corners flat', () => {
    const world = new World3D({ width: 500, length: 900 })
    // Build floor & ramp purely from disjoint static 3D Box slabs (disable global floorZ!)
    const physics = new PhysicsWorld3D(world, {
      floorZ: null,
      gravity: vec3(0, 0, -9810),
    })

    // Flat horizontal deck slab: top surface at z = 0
    world.spawn({
      id: 'deck_slab',
      position: vec3(250, 450, -12),
      geometry: { kind: 'box', halfExtents: vec3(230, 420, 12) },
      surface: { bounce: 0.2, grip: 0.14 },
    })

    // Disjoint 22° inclined ramp slab intersecting deck_slab around y = 500!
    const slopeAngle = (-22 * Math.PI) / 180 // tilts up (+Z) as ball moves -Y
    // Rotate around +X by +22°: local (0, -L, 0) -> (0, -L cos 22°, -L sin 22°),
    // so rotate by -22° around +X to climb +Z as Y decreases!
    world.spawn({
      id: 'ramp_slab',
      position: vec3(250, 390, 34),
      rotation: quatFromAxisAngle(vec3(1, 0, 0), slopeAngle),
      geometry: { kind: 'box', halfExtents: vec3(60, 125, 8) },
      surface: { bounce: 0.18, grip: 0.14 },
    })

    // Vertical side wall meeting deck_slab at 90°
    world.spawn({
      id: 'vertical_wall',
      position: vec3(40, 650, 18),
      geometry: { kind: 'box', halfExtents: vec3(8, 140, 18) }, // right face at x = 48
      surface: { bounce: 0.4, grip: 0.05 },
    })

    const compiled = world.getCompiledSurface()
    expect(compiled.seams.length).toBeGreaterThanOrEqual(2)

    // 1. Sample compiled surface normals 3 mm above local surface across the 22° deck->ramp crease
    //    (y = 515 -> 475): verify C1-smooth monotonic normal rotation (no 0.375 step cliff!)
    const nyValues: number[] = []
    for (let y = 515; y >= 475; y -= 2.5) {
      const rampZ = Math.max(0, (495.5 - y) * Math.tan((22 * Math.PI) / 180))
      const s = compiled.sample3D(vec3(250, y, rampZ + 3), 36)!
      nyValues.push(s.normal.y)
    }
    let maxStepDeltaNy = 0
    for (let i = 1; i < nyValues.length; i++) {
      maxStepDeltaNy = Math.max(maxStepDeltaNy, Math.abs(nyValues[i] - nyValues[i - 1]))
    }
    // Raw unfilleted 22° jump steps by sin(22°) = 0.375 in a single sample;
    // the 24mm rolling-ball fillet spreads it smoothly (< 0.14 per 2.5mm step)!
    expect(maxStepDeltaNy).toBeLessThan(0.16)

    // 2. Fast ball (vy = -1500 mm/s) rolls across flat deck_slab onto the 22° ramp_slab smoothly
    const climber = physics.addSphere({
      position: vec3(250, 580, 13.5),
      velocity: vec3(0, -1500, 0),
    })
    physics.step(0.22)
    expect(climber.pos.y).toBeLessThan(430)
    expect(climber.pos.z).toBeGreaterThan(28) // Climbed smoothly up the 22° ramp!
    physics.removeSphere(climber)

    // 3. Ball rolling into the 90° vertical_wall stays flat on z = 13.5 (does NOT ride up a giant wall cove!)
    const wallBall = physics.addSphere({
      position: vec3(95, 650, 13.5),
      velocity: vec3(-450, 0, 0),
    })
    physics.step(0.2)
    expect(wallBall.pos.x).toBeGreaterThan(61) // Bounced back in +X
    expect(wallBall.pos.z).toBeCloseTo(13.5, 1) // Stayed flat on the z = 0 deck!
  })

  it('compiles CSG subtract cutouts directly into disjoint deck/platform slabs for raycasts, sweeps, physics & rendering', () => {
    const world = new World3D({ width: 460, length: 800 })
    const physics = new PhysicsWorld3D(world, {
      floorZ: null, // 100% compiled 3D solid geometry — zero hardcoded floor plane!
      gravity: vec3(0, 0, -9810),
    })

    // Base playfield slab: z = -36 .. 0
    world.spawn({
      id: 'base_deck',
      surfaceGroup: 'playfield',
      position: vec3(230, 400, -18),
      geometry: { kind: 'box', halfExtents: vec3(210, 370, 18) },
    })

    // Overlapping raised sculpted island fused into the 'playfield' CSG group: z = -6 .. +26
    world.spawn({
      id: 'raised_peninsula',
      surfaceGroup: 'playfield',
      geometry: {
        kind: 'extrudedPolygon',
        zMin: -6,
        zMax: 26,
        vertices: [vec2(80, 180), vec2(170, 180), vec2(170, 260), vec2(80, 260)],
      },
    })

    // Subtractive CSG scoop bowl carved 26 mm deep into base_deck at (280, 460): z = -26 .. +10
    world.spawn({
      id: 'carved_scoop_cavity',
      csg: 'subtract',
      position: vec3(280, 460, 0),
      geometry: { kind: 'cylinder', radiusBottom: 24, zMin: -26, zMax: 10 },
      material: { kind: 'wood', color: '#1a2d44' },
    })

    // Explicit CSG group union + subtract produces 0 overlap warnings
    expect(world.findOverlaps3D()).toHaveLength(0)

    // 1. Downward 3D raycast hits z = 0 on solid deck, z = 26 on fused peninsula, and z = -26 inside carved scoop!
    const deckHit = world.raycast3D(vec3(200, 460, 80), vec3(0, 0, -1), 200)!
    expect(deckHit.point.z).toBeCloseTo(0, 1)

    const islandHit = world.raycast3D(vec3(125, 220, 80), vec3(0, 0, -1), 200)!
    expect(islandHit.point.z).toBeCloseTo(26, 1)

    const cavityHit = world.raycast3D(vec3(280, 460, 80), vec3(0, 0, -1), 200)!
    expect(cavityHit.point.z).toBeCloseTo(-26, 1)

    // 2. Vertical 13.5mm sphere sweep drops cleanly into the radius=24 carved scoop cavity past z = 0!
    const dropSweep = world.sweepSphere3D(13.5, vec3(280, 460, 30), vec3(280, 460, -8))
    expect(dropSweep.hit).toBeNull()

    // 3. Dynamic sphere rolls across z = 0 deck into the carved CSG scoop and settles on its z = -26 bottom (center z ≈ -12.5)!
    const ball = physics.addSphere({
      position: vec3(235, 460, 13.5),
      velocity: vec3(220, 0, 0),
    })
    physics.step(0.45)
    expect(Math.hypot(ball.pos.x - 280, ball.pos.y - 460)).toBeLessThan(14)
    expect(ball.pos.z).toBeCloseTo(-12.5, 1)

    // 4. Renderer3D renders the compiled surface proxies + subtracted cavity without errors
    const draws: number[] = []
    const stubGrad = { addColorStop: () => {} }
    const ctx = {
      save: () => {},
      restore: () => {},
      fillRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      arc: () => draws.push(1),
      fill: () => draws.push(2),
      stroke: () => draws.push(3),
      createRadialGradient: () => stubGrad,
      fillText: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D

    const renderer = new Renderer3D()
    renderer.render(ctx, world)
    expect(draws.length).toBeGreaterThan(10)
  })
})

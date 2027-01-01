import { describe, expect, it } from 'vitest'
import {
  Object3D,
  World3D,
  loftRibbonAlongPath3D,
  quatFromAxisAngle,
  quatFromEulerXYZ,
  sampleCatmullRom3D,
  sampleCubicBezier3D,
  vec2,
  vec3,
} from '../src/engine/world3d'

describe('World3D — general 3D environment, primitives & spatial queries', () => {
  it('propagates full 3D quaternion parent-child transform hierarchies accurately', () => {
    const world = new World3D({ width: 500, length: 900, height: 240 })
    const pivot = world.spawn({
      id: 'turret_pivot',
      position: vec3(200, 300, 40),
      rotation: quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2), // +90° yaw: local +X -> world +Y
    })
    const arm = new Object3D({
      id: 'turret_arm',
      parent: pivot,
      position: vec3(50, 0, 10),
      geometry: { kind: 'box', halfExtents: vec3(20, 4, 6) },
    })

    // Local (50, 0, 10) rotated +90° around Z from (200, 300, 40) => (200, 350, 50)
    expect(arm.worldPosition.x).toBeCloseTo(200, 5)
    expect(arm.worldPosition.y).toBeCloseTo(350, 5)
    expect(arm.worldPosition.z).toBeCloseTo(50, 5)

    // Pitch the parent 90° around world X so arm swings in 3D Y/Z
    pivot.setRotation(quatFromAxisAngle(vec3(1, 0, 0), Math.PI / 2))
    // Local (50, 0, 10) rotated +90° around X: y' = -z = -10, z' = y = 0 => (250, 290, 40)
    expect(arm.worldPosition.x).toBeCloseTo(250, 5)
    expect(arm.worldPosition.y).toBeCloseTo(290, 5)
    expect(arm.worldPosition.z).toBeCloseTo(40, 5)
  })

  it('evaluates exact 3D signed distance on rotated boxes, frustums, concave polygons, tubes & ribbons', () => {
    const world = new World3D()

    // 1. 3D-tilted box (45° pitch around X)
    const tiltedBox = world.spawn({
      position: vec3(100, 100, 40),
      rotation: quatFromEulerXYZ(Math.PI / 4, 0, 0),
      geometry: { kind: 'box', halfExtents: vec3(20, 20, 10) },
    })
    expect(tiltedBox.containsPoint3D(vec3(100, 100, 40))).toBe(true)
    const sBox = tiltedBox.sampleSurface3D(vec3(100, 100 - 20 * Math.SQRT1_2, 40 + 20 * Math.SQRT1_2))!
    // (0, -20, +20) in rotated coords corresponds to local (0, 0, +20) -> 10mm outside +Z face!
    expect(sBox.signedDistance).toBeCloseTo(10, 3)

    // 2. Concave L-shaped extruded 3D polygon
    const lIsland = world.spawn({
      position: vec3(300, 400, 0),
      geometry: {
        kind: 'extrudedPolygon',
        zMin: 0,
        zMax: 30,
        vertices: [
          vec2(0, 0),
          vec2(60, 0),
          vec2(60, 20),
          vec2(20, 20),
          vec2(20, 60),
          vec2(0, 60),
        ],
      },
    })
    expect(lIsland.containsPoint3D(vec3(310, 410, 15))).toBe(true)
    expect(lIsland.containsPoint3D(vec3(310, 450, 15))).toBe(true)
    // Concave notch cutout at local (40, 40) must be OUTSIDE!
    expect(lIsland.containsPoint3D(vec3(340, 440, 15))).toBe(false)
    // Above zMax = 30 must be outside with +Z normal
    const aboveCap = lIsland.sampleSurface3D(vec3(310, 410, 38))!
    expect(aboveCap.signedDistance).toBeCloseTo(8, 4)
    expect(aboveCap.normal.z).toBeCloseTo(1, 4)

    // 3. Tapered cone frustum cylinder
    const cone = world.spawn({
      position: vec3(180, 220, 0),
      geometry: { kind: 'cylinder', radiusBottom: 20, radiusTop: 10, zMin: 0, zMax: 40 },
    })
    // At mid-height z=20, radius is 15 -> point at r=18 is 3mm outside horizontally (slightly less normal to slant)
    expect(cone.containsPoint3D(vec3(194, 220, 20))).toBe(true)
    expect(cone.containsPoint3D(vec3(197, 220, 20))).toBe(false)

    // 4. Curved 3D lofted ribbon surface with real physical thickness
    const curve = sampleCubicBezier3D(
      vec3(100, 700, 0),
      vec3(100, 500, 36),
      vec3(260, 420, 56),
      vec3(380, 520, 56),
      18,
    )
    const ribbon = world.spawn({
      geometry: {
        kind: 'ribbonSurface',
        sections: loftRibbonAlongPath3D(curve, 52, 0.12),
        thickness: 5,
        sideWallHeight: 12,
        sideWallRadius: 2,
      },
    })
    const endPt = curve[curve.length - 1]
    // Point 13.5mm vertically above 0.12-rad banked top surface -> normal distance = 13.5 * cos(0.12)
    const topSample = ribbon.sampleSurface3D(vec3(endPt.x, endPt.y, endPt.z + 13.5))!
    expect(topSample.signedDistance).toBeCloseTo(13.5 * Math.cos(0.12), 2)
    expect(topSample.normal.z).toBeGreaterThan(0.9)
    // Point on ground floor (z = 13.5) directly underneath z=56 (underside z=51) has > 35mm clearance!
    const underSample = ribbon.sampleSurface3D(vec3(endPt.x, endPt.y, 13.5))!
    expect(underSample.signedDistance).toBeGreaterThan(35)
  })

  it('performs 3D raycasts, sphere-sweep passage checks, and true 3D overlap detection', () => {
    const world = new World3D({ width: 500, length: 800, height: 200 })

    // Two posts leaving a 32 mm gap (clear for a 27 mm diameter / R=13.5 sphere)
    world.spawn({
      id: 'post_left',
      position: vec3(200, 400, 0),
      geometry: { kind: 'cylinder', radiusBottom: 10, zMin: 0, zMax: 32 },
    })
    world.spawn({
      id: 'post_right',
      position: vec3(252, 400, 0), // center-to-center 52 => gap = 52 - 20 = 32 mm > 27 mm
      geometry: { kind: 'cylinder', radiusBottom: 10, zMin: 0, zMax: 32 },
    })

    // Elevated sky-bridge crossing directly over the gap at z = 46..50 (underside z = 46 > 27 mm)
    const bridgePts = sampleCatmullRom3D([
      vec3(120, 400, 50),
      vec3(226, 400, 50),
      vec3(340, 400, 50),
    ])
    world.spawn({
      id: 'overpass',
      geometry: {
        kind: 'ribbonSurface',
        sections: loftRibbonAlongPath3D(bridgePts, 48),
        thickness: 4,
      },
    })

    // Sphere sweep at z = 13.5 between the posts AND under the overpass succeeds cleanly!
    const clearSweep = world.sweepSphere3D(13.5, vec3(226, 330, 13.5), vec3(226, 470, 13.5))
    expect(clearSweep.hit).toBeNull()
    expect(clearSweep.minClearance).toBeCloseTo(2.5, 1) // (32 - 27) / 2 = 2.5 mm each side

    // Moving post_right 8 mm closer narrows gap to 24 mm (< 27 mm) -> sphere sweep detects collision!
    world.get('post_right')!.setPosition(244, 400, 0)
    const pinchedSweep = world.sweepSphere3D(13.5, vec3(222, 330, 13.5), vec3(222, 470, 13.5))
    expect(pinchedSweep.hit).not.toBeNull()

    // 3D raycast downward from z = 120 hits the overpass at z = 50, NOT the ground!
    const downHit = world.raycast3D(vec3(226, 400, 120), vec3(0, 0, -1), 200)
    expect(downHit).not.toBeNull()
    expect(downHit!.object.id).toBe('overpass')
    expect(downHit!.point.z).toBeCloseTo(50, 1)

    // True 3D overlap check: a wire rail at z = 38 (between post_left zMax=32 and overpass zMin=46)
    // does NOT overlap either, whereas lowering that wire rail by 16mm to z = 22 pierces post_left!
    const wire = world.spawn({
      id: 'guide_wire',
      geometry: {
        kind: 'tubePath',
        points: [vec3(170, 400, 38), vec3(230, 400, 38)],
        radius: 2.5,
      },
    })
    expect(world.findOverlaps3D()).toHaveLength(0)

    wire.setPosition(0, 0, -16) // shifts wire down from z=38 to z=22, piercing post_left!
    const overlaps = world.findOverlaps3D()
    expect(overlaps.length).toBeGreaterThan(0)
    const ids = [overlaps[0].objectA.id, overlaps[0].objectB.id].sort()
    expect(ids).toEqual(['guide_wire', 'post_left'])
  })
})

// Compile-time 3D static surface compiler for World3D.
// Takes disjoint static 3D primitives (unions + subtractive CSG cutters),
// welds nearly-touching surfaces/chains within a fuzzy join tolerance
// (eliminating internal ghost seams & micro-gaps), smooths hard angular kinks
// and concave intersection creases with exact tangent circular / rolling-ball
// fillets, and produces a unified CompiledStaticSurface3D for spatial queries,
// 1ms rigid-body physics, and continuous-depth 3D rendering.

import {
  type AABB3D,
  type ExtrudedPolygonGeometry3D,
  Object3D,
  type RibbonSection3D,
  type SurfaceMaterial3D,
  type SurfaceSample3D,
  type Vec2,
  type Vec3,
  aabbIntersects,
  add3,
  clampScalar,
  cross3,
  dist3,
  dot3,
  getCompiledPolygon,
  getCompiledRibbon,
  isSolidGeometry3D,
  len3,
  lenSq3,
  lerp3,
  norm3,
  quatFromAxisAngle,
  quatRotateVec3,
  scale3,
  sub3,
} from './world3d'

export type CSGOperation3D = 'union' | 'subtract' | 'distinct'

export interface SurfaceCompileOptions3D {
  /** Maximum gap in mm across which disjoint static union surfaces are welded shut (default 3.0 mm) */
  fuzzyJoinGapMm?: number
  /** Circular fillet radius in mm applied to sharp polyline kinks along/across welded tubes (default 16.0 mm) */
  tubeCornerRadiusMm?: number
  /** Circular fillet radius in mm applied to sharp 2D corners on extruded polygons (default 3.5 mm) */
  polygonCornerRadiusMm?: number
  /** Number of C1 kink-smoothing passes on welded 3D ribbon tracks (default 2) */
  ribbonSmoothPasses?: number
  /** Rolling-ball fillet radius in mm at hard lateral wall-to-wall creases (default 18.0 mm) */
  lateralCreaseFilletRadiusMm?: number
  /** Rolling-ball fillet radius in mm at hard walkable slope-to-slope / floor-to-ramp creases (default 24.0 mm) */
  slopeCreaseFilletRadiusMm?: number
  /** Chamfer/bevel radius in mm on rims carved by 'subtract' CSG cutters (default 1.5 mm) */
  cutoutRimBevelMm?: number
  /** Minimum deflection angle in degrees treated as a hard angle to smooth (default 6.0°) */
  minCreaseAngleDeg?: number
  /** Maximum deflection angle in degrees eligible for crease filleting (default 115.0°, avoiding 180° opposing lane walls) */
  maxCreaseAngleDeg?: number
}

export const DEFAULT_SURFACE_COMPILE_OPTIONS: Required<SurfaceCompileOptions3D> = {
  fuzzyJoinGapMm: 3.0,
  tubeCornerRadiusMm: 16.0,
  polygonCornerRadiusMm: 3.5,
  ribbonSmoothPasses: 2,
  lateralCreaseFilletRadiusMm: 18.0,
  slopeCreaseFilletRadiusMm: 24.0,
  cutoutRimBevelMm: 1.5,
  minCreaseAngleDeg: 16.0,
  maxCreaseAngleDeg: 115.0,
}

export interface CompiledSurfaceSample3D extends SurfaceSample3D {
  sourceObject: Object3D
  surface: SurfaceMaterial3D
}

export interface CompiledSeamInfo3D {
  readonly objectIds: [string, string]
  readonly minGapMm: number
  readonly maxCreaseAngleDeg: number
  readonly witnessPoints: readonly Vec3[]
}

interface CompiledPrimitiveTemplate {
  index: number
  proxy: Object3D
  primarySourceIndex: number
  sourceIndices: number[]
  surfaceGroup: string
  aabb: AABB3D
  isWeldBridge?: boolean
}

interface InternalCompiledSeamTemplate {
  primAIndex: number
  primBIndex: number
  minGapMm: number
  maxCreaseAngleDeg: number
  witnesses: Vec3[]
  seamAABB: AABB3D
}

interface CompiledCutterTemplate {
  cutterIndex: number
  proxy: Object3D
}

interface CachedSurfaceTemplate {
  options: Required<SurfaceCompileOptions3D>
  prims: CompiledPrimitiveTemplate[]
  internalSeams: InternalCompiledSeamTemplate[]
  cols: number
  rows: number
  primCells: CompiledPrimitiveTemplate[][]
  seamCells: InternalCompiledSeamTemplate[][]
  cutterCells: CompiledCutterTemplate[][]
  chainWeldedIndexPairs: [number, number][]
  shallowSeamIndexPairs: [number, number][]
}

const surfaceTemplateCache = new Map<string, CachedSurfaceTemplate>()

// ─── 1. Polyline Welding & Exact 3D Circular Arc Corner Filleting ────────────

interface WorldTubeChain {
  surfaceGroup: string
  points: Vec3[]
  radii: number[]
  sourceIndices: number[]
  closed: boolean
  templateSourceIndex: number
  templateObj: Object3D
}

function extractWorldTubeChain(
  obj: Object3D,
  sourceIndex: number,
  surfaceGroup: string,
): WorldTubeChain | null {
  if (obj.geometry.kind !== 'tubePath') return null
  const g = obj.geometry
  if (g.points.length === 0) return null
  const points = g.points.map((p) => obj.pointToWorld(p))
  const radii = g.points.map((_, i) => g.radii?.[i] ?? g.radius)
  const sourceIndices = g.points.map(() => sourceIndex)
  return {
    surfaceGroup,
    points,
    radii,
    sourceIndices,
    closed: Boolean(g.closed),
    templateSourceIndex: sourceIndex,
    templateObj: obj,
  }
}

function reverseChain(chain: WorldTubeChain): void {
  chain.points.reverse()
  chain.radii.reverse()
  chain.sourceIndices.reverse()
}

/**
 * Welds disjoint open TubePath chains in the same surfaceGroup whose endpoints
 * overlap or lie within `fuzzyJoinGapMm + endpointRadii` (eliminating internal
 * butt-joint endcaps and closing micro-gaps).
 */
function weldTubeChains(chains: WorldTubeChain[], fuzzyJoinGapMm: number): WorldTubeChain[] {
  const work = chains.map((c) => ({
    ...c,
    points: [...c.points],
    radii: [...c.radii],
    sourceIndices: [...c.sourceIndices],
  }))

  let mergedAny = true
  while (mergedAny) {
    mergedAny = false
    for (let i = 0; i < work.length && !mergedAny; i++) {
      const a = work[i]
      if (a.closed || a.points.length < 2) continue
      for (let j = i + 1; j < work.length; j++) {
        const b = work[j]
        if (b.closed || b.points.length < 2) continue
        if (a.surfaceGroup !== b.surfaceGroup) continue
        // Only weld tubes of compatible visual/physical radius (within 2.2x) so a thick
        // tapered paddle isn't accidentally welded into a thin wire rail
        const rA0 = a.radii[0],
          rA1 = a.radii[a.radii.length - 1]
        const rB0 = b.radii[0],
          rB1 = b.radii[b.radii.length - 1]

        const candidates: {
          mode: 'aEnd_bStart' | 'aEnd_bEnd' | 'aStart_bStart' | 'aStart_bEnd'
          dist: number
          r1: number
          r2: number
        }[] = [
          {
            mode: 'aEnd_bStart',
            dist: dist3(a.points[a.points.length - 1], b.points[0]),
            r1: rA1,
            r2: rB0,
          },
          {
            mode: 'aEnd_bEnd',
            dist: dist3(a.points[a.points.length - 1], b.points[b.points.length - 1]),
            r1: rA1,
            r2: rB1,
          },
          {
            mode: 'aStart_bStart',
            dist: dist3(a.points[0], b.points[0]),
            r1: rA0,
            r2: rB0,
          },
          {
            mode: 'aStart_bEnd',
            dist: dist3(a.points[0], b.points[b.points.length - 1]),
            r1: rA0,
            r2: rB1,
          },
        ]

        candidates.sort((x, y) => x.dist - y.dist)
        const best = candidates[0]
        const ratio = Math.max(best.r1, best.r2) / Math.max(0.5, Math.min(best.r1, best.r2))
        // Surface-to-surface gap between spherical tube tips is centerDist - (r1 + r2);
        // weld when endpoints touch/overlap near the tip or leave a gap <= fuzzyJoinGapMm!
        const maxCenterWeldDist = best.r1 + best.r2 + fuzzyJoinGapMm
        if (ratio <= 2.2 && best.dist <= maxCenterWeldDist) {
          if (best.mode === 'aEnd_bEnd') reverseChain(b)
          else if (best.mode === 'aStart_bStart') reverseChain(a)
          else if (best.mode === 'aStart_bEnd') {
            reverseChain(a)
            reverseChain(b)
          }

          const endA = a.points[a.points.length - 1]
          const startB = b.points[0]
          if (dist3(endA, startB) <= 0.5) {
            // Coincident weld: average joint vertex and drop duplicate startB
            a.points[a.points.length - 1] = lerp3(endA, startB, 0.5)
            a.radii[a.radii.length - 1] = 0.5 * (a.radii[a.radii.length - 1] + b.radii[0])
            a.points.push(...b.points.slice(1))
            a.radii.push(...b.radii.slice(1))
            a.sourceIndices.push(...b.sourceIndices.slice(1))
          } else {
            // Fuzzy bridge segment across micro-gap: connects endA -> startB seamlessly
            a.points.push(...b.points)
            a.radii.push(...b.radii)
            a.sourceIndices.push(...b.sourceIndices)
          }

          // Check if the newly welded chain now closes onto itself within fuzzyJoinGapMm
          const loopDist = dist3(a.points[0], a.points[a.points.length - 1])
          if (
            a.points.length >= 4 &&
            loopDist <= a.radii[0] + a.radii[a.radii.length - 1] + fuzzyJoinGapMm
          ) {
            if (loopDist <= 0.5) {
              a.points.pop()
              a.radii.pop()
              a.sourceIndices.pop()
            }
            a.closed = true
          }

          work.splice(j, 1)
          mergedAny = true
          break
        }
      }
    }
  }

  return work
}

/**
 * Replaces sharp angular kinks (`deflection >= minAngleDeg`) along a 3D tube
 * chain with exact G1-tangent circular 3D fillet arcs of radius `filletRadiusMm`.
 */
function filletTubeChain3D(
  chain: WorldTubeChain,
  filletRadiusMm: number,
  minAngleDeg: number,
): WorldTubeChain {
  const n = chain.points.length
  if (filletRadiusMm <= 0.1 || n < 3) return chain

  const minCos = Math.cos((155 * Math.PI) / 180) // Don't fillet 180° hairpins
  const maxCos = Math.cos((Math.max(1, minAngleDeg) * Math.PI) / 180)

  const outPts: Vec3[] = []
  const outRadii: number[] = []
  const outSources: number[] = []

  const count = chain.closed ? n : n
  for (let i = 0; i < count; i++) {
    const isEndpoint = !chain.closed && (i === 0 || i === n - 1)
    if (isEndpoint) {
      outPts.push(chain.points[i])
      outRadii.push(chain.radii[i])
      outSources.push(chain.sourceIndices[i])
      continue
    }

    const pPrev = chain.points[(i - 1 + n) % n]
    const pCurr = chain.points[i]
    const pNext = chain.points[(i + 1) % n]

    const vIn = sub3(pCurr, pPrev)
    const vOut = sub3(pNext, pCurr)
    const lenIn = len3(vIn)
    const lenOut = len3(vOut)
    if (lenIn < 1e-3 || lenOut < 1e-3) {
      outPts.push(pCurr)
      outRadii.push(chain.radii[i])
      outSources.push(chain.sourceIndices[i])
      continue
    }

    const uIn = scale3(vIn, 1 / lenIn)
    const uOut = scale3(vOut, 1 / lenOut)
    const cosDeflect = clampScalar(dot3(uIn, uOut), -1, 1)

    if (cosDeflect >= maxCos || cosDeflect <= minCos) {
      outPts.push(pCurr)
      outRadii.push(chain.radii[i])
      outSources.push(chain.sourceIndices[i])
      continue
    }

    const theta = Math.acos(cosDeflect) // Exterior deflection angle in (0, PI)
    const tanHalf = Math.tan(theta * 0.5)
    const maxTrim = Math.min(lenIn * 0.42, lenOut * 0.42)
    const trim = Math.min(filletRadiusMm * tanHalf, maxTrim)
    if (trim < 0.35) {
      outPts.push(pCurr)
      outRadii.push(chain.radii[i])
      outSources.push(chain.sourceIndices[i])
      continue
    }

    const rEff = trim / tanHalf
    const tIn = sub3(pCurr, scale3(uIn, trim))
    const tOut = add3(pCurr, scale3(uOut, trim))

    // Circle center C in the osculating plane spanned by (-uIn, +uOut)
    const bisector = norm3(sub3(uOut, uIn))
    const centerDist = rEff / Math.cos(theta * 0.5)
    const center = add3(pCurr, scale3(bisector, centerDist))
    const armStart = sub3(tIn, center)
    const axis = norm3(cross3(armStart, sub3(tOut, center)))

    const arcSteps = Math.max(3, Math.min(8, Math.ceil((theta * 180) / (Math.PI * 14))))
    const rPrev = chain.radii[(i - 1 + n) % n]
    const rCurr = chain.radii[i]
    const rNext = chain.radii[(i + 1) % n]
    const rAtIn = rCurr + (rPrev - rCurr) * (trim / lenIn)
    const rAtOut = rCurr + (rNext - rCurr) * (trim / lenOut)

    for (let s = 0; s <= arcSteps; s++) {
      const f = s / arcSteps
      const pt =
        s === 0
          ? tIn
          : s === arcSteps
            ? tOut
            : add3(center, quatRotateVec3(quatFromAxisAngle(axis, theta * f), armStart))
      outPts.push(pt)
      outRadii.push(rAtIn + (rAtOut - rAtIn) * f)
      outSources.push(chain.sourceIndices[i])
    }
  }

  return {
    ...chain,
    points: outPts,
    radii: outRadii,
    sourceIndices: outSources,
  }
}

// ─── 2. Extruded Polygon 2D Corner Filleting ─────────────────────────────────

function filletPolygon2D(
  vertices: readonly Vec2[],
  cornerRadiusMm: number,
  minAngleDeg: number,
): Vec2[] {
  const n = vertices.length
  if (cornerRadiusMm <= 0.1 || n < 3) return vertices.map((v) => ({ ...v }))

  const maxCos = Math.cos((Math.max(1, minAngleDeg) * Math.PI) / 180)
  const minCos = Math.cos((162 * Math.PI) / 180)
  const out: Vec2[] = []

  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n]
    const curr = vertices[i]
    const next = vertices[(i + 1) % n]

    const dx1 = curr.x - prev.x,
      dy1 = curr.y - prev.y
    const dx2 = next.x - curr.x,
      dy2 = next.y - curr.y
    const l1 = Math.hypot(dx1, dy1)
    const l2 = Math.hypot(dx2, dy2)
    if (l1 < 1e-3 || l2 < 1e-3) {
      out.push({ ...curr })
      continue
    }

    const ux1 = dx1 / l1,
      uy1 = dy1 / l1
    const ux2 = dx2 / l2,
      uy2 = dy2 / l2
    const cosTheta = clampScalar(ux1 * ux2 + uy1 * uy2, -1, 1)
    if (cosTheta >= maxCos || cosTheta <= minCos) {
      out.push({ ...curr })
      continue
    }

    const theta = Math.acos(cosTheta)
    const tanHalf = Math.tan(theta * 0.5)
    const trim = Math.min(cornerRadiusMm * tanHalf, l1 * 0.35, l2 * 0.35)
    if (trim < 0.25) {
      out.push({ ...curr })
      continue
    }

    const rEff = trim / tanHalf
    const tIn = { x: curr.x - ux1 * trim, y: curr.y - uy1 * trim }
    const tOut = { x: curr.x + ux2 * trim, y: curr.y + uy2 * trim }
    const bx = ux2 - ux1,
      by = uy2 - uy1
    const bLen = Math.hypot(bx, by) || 1
    const cDist = rEff / Math.cos(theta * 0.5)
    const cx = curr.x + (bx / bLen) * cDist
    const cy = curr.y + (by / bLen) * cDist

    const angStart = Math.atan2(tIn.y - cy, tIn.x - cx)
    let dAng = Math.atan2(tOut.y - cy, tOut.x - cx) - angStart
    while (dAng > Math.PI) dAng -= Math.PI * 2
    while (dAng < -Math.PI) dAng += Math.PI * 2

    const steps = Math.max(3, Math.min(6, Math.ceil((Math.abs(dAng) * 180) / (Math.PI * 18))))
    for (let s = 0; s <= steps; s++) {
      const a = angStart + (dAng * s) / steps
      out.push({ x: cx + Math.cos(a) * rEff, y: cy + Math.sin(a) * rEff })
    }
  }

  return out
}

// ─── 3. Ribbon Welding & C1 Slope/Turn Kink Smoothing ────────────────────────

interface WorldRibbonChain {
  surfaceGroup: string
  sections: RibbonSection3D[]
  thickness: number
  sideWallHeight: number
  sideWallRadius: number
  sourceIndices: Set<number>
  templateSourceIndex: number
  templateObj: Object3D
}

function extractWorldRibbonChain(
  obj: Object3D,
  sourceIndex: number,
  surfaceGroup: string,
): WorldRibbonChain | null {
  if (obj.geometry.kind !== 'ribbonSurface') return null
  const g = obj.geometry
  if (g.sections.length < 2) return null
  const sections: RibbonSection3D[] = g.sections.map((s) => ({
    pos: obj.pointToWorld(s.pos),
    right: norm3(obj.dirToWorld(s.right)),
    up: norm3(obj.dirToWorld(s.up)),
    width: s.width,
  }))
  return {
    surfaceGroup,
    sections,
    thickness: g.thickness,
    sideWallHeight: g.sideWallHeight ?? 0,
    sideWallRadius: g.sideWallRadius ?? 2,
    sourceIndices: new Set([sourceIndex]),
    templateSourceIndex: sourceIndex,
    templateObj: obj,
  }
}

function weldAndSmoothRibbons(
  ribbons: WorldRibbonChain[],
  fuzzyJoinGapMm: number,
  smoothPasses: number,
  minAngleDeg: number,
): WorldRibbonChain[] {
  const work = ribbons.map((r) => ({
    ...r,
    sections: [...r.sections],
    sourceIndices: new Set(r.sourceIndices),
  }))

  let merged = true
  while (merged) {
    merged = false
    for (let i = 0; i < work.length && !merged; i++) {
      const a = work[i]
      for (let j = i + 1; j < work.length; j++) {
        const b = work[j]
        if (a.surfaceGroup !== b.surfaceGroup) continue
        const endA = a.sections[a.sections.length - 1]
        const startB = b.sections[0]
        const gap = dist3(endA.pos, startB.pos)
        if (gap <= fuzzyJoinGapMm + 3 && Math.abs(endA.width - startB.width) <= 16) {
          const fwdA = norm3(sub3(endA.pos, a.sections[a.sections.length - 2].pos))
          const fwdB = norm3(sub3(b.sections[1].pos, startB.pos))
          if (dot3(fwdA, fwdB) > 0.15) {
            if (gap <= 0.6) {
              a.sections[a.sections.length - 1] = {
                pos: lerp3(endA.pos, startB.pos, 0.5),
                right: norm3(lerp3(endA.right, startB.right, 0.5)),
                up: norm3(lerp3(endA.up, startB.up, 0.5)),
                width: 0.5 * (endA.width + startB.width),
              }
              a.sections.push(...b.sections.slice(1))
            } else {
              a.sections.push(...b.sections)
            }
            for (const s of b.sourceIndices) a.sourceIndices.add(s)
            work.splice(j, 1)
            merged = true
            break
          }
        }
      }
    }
  }

  // Smooth sharp interior pitch/heading kinks via localized corner-cutting subdivision
  const maxCos = Math.cos((Math.max(1, minAngleDeg) * Math.PI) / 180)
  for (const r of work) {
    let secs = r.sections
    for (let pass = 0; pass < smoothPasses; pass++) {
      if (secs.length < 3) break
      const next: RibbonSection3D[] = [secs[0]]
      let changed = false
      for (let i = 1; i < secs.length - 1; i++) {
        const prev = secs[i - 1]
        const curr = secs[i]
        const after = secs[i + 1]
        const v1 = sub3(curr.pos, prev.pos)
        const v2 = sub3(after.pos, curr.pos)
        const l1 = len3(v1),
          l2 = len3(v2)
        if (l1 < 1e-3 || l2 < 1e-3) {
          next.push(curr)
          continue
        }
        const cosAng = dot3(scale3(v1, 1 / l1), scale3(v2, 1 / l2))
        if (cosAng < maxCos) {
          // Chaikin 1/4 - 3/4 corner-cutting split preserves endpoints and C1-smooths the kink
          changed = true
          const tA = Math.min(0.32, 14 / l1)
          const tB = Math.min(0.32, 14 / l2)
          next.push(
            {
              pos: lerp3(curr.pos, prev.pos, tA),
              right: norm3(lerp3(curr.right, prev.right, tA)),
              up: norm3(lerp3(curr.up, prev.up, tA)),
              width: curr.width * (1 - tA) + prev.width * tA,
            },
            {
              pos: lerp3(curr.pos, after.pos, tB),
              right: norm3(lerp3(curr.right, after.right, tB)),
              up: norm3(lerp3(curr.up, after.up, tB)),
              width: curr.width * (1 - tB) + after.width * tB,
            },
          )
        } else {
          next.push(curr)
        }
      }
      next.push(secs[secs.length - 1])
      secs = next
      if (!changed) break
    }
    r.sections = secs
  }

  return work
}

// ─── 4. Pairwise Seam Discovery & Fuzzy-Gap Weld Bridge Synthesis ────────────

function intersectAABB(a: AABB3D, b: AABB3D, inflate: number): AABB3D | null {
  const minX = Math.max(a.minX - inflate, b.minX - inflate)
  const minY = Math.max(a.minY - inflate, b.minY - inflate)
  const minZ = Math.max(a.minZ - inflate, b.minZ - inflate)
  const maxX = Math.min(a.maxX + inflate, b.maxX + inflate)
  const maxY = Math.min(a.maxY + inflate, b.maxY + inflate)
  const maxZ = Math.min(a.maxZ + inflate, b.maxZ + inflate)
  if (minX > maxX || minY > maxY || minZ > maxZ) return null
  return { minX, minY, minZ, maxX, maxY, maxZ }
}

function estimateMinFeatureHalfThickness(obj: Object3D): number {
  const g = obj.geometry
  switch (g.kind) {
    case 'box':
      return Math.min(g.halfExtents.x, g.halfExtents.y, g.halfExtents.z)
    case 'cylinder':
      return Math.min(g.radiusBottom, g.radiusTop ?? g.radiusBottom, 0.5 * Math.abs(g.zMax - g.zMin))
    case 'extrudedPolygon': {
      const b = obj.getWorldAABB()
      return Math.min(0.5 * (b.maxX - b.minX), 0.5 * (b.maxY - b.minY), 0.5 * Math.abs(g.zMax - g.zMin))
    }
    case 'tubePath':
      return g.radius
    case 'ribbonSurface':
      return Math.max(1, g.thickness * 0.5)
    case 'sphere':
      return g.radius
    default:
      return 3
  }
}

interface DiscoveredPairSeam {
  minGapMm: number
  maxCreaseAngleDeg: number
  witnessPairs: { pA: Vec3; pB: Vec3; mid: Vec3; gap: number }[]
}

function discoverPairSeam(
  objA: Object3D,
  objB: Object3D,
  fuzzyJoinGapMm: number,
): DiscoveredPairSeam | null {
  const overlapBox = intersectAABB(
    objA.getWorldAABB(),
    objB.getWorldAABB(),
    Math.max(1.5, fuzzyJoinGapMm * 0.6 + 0.8),
  )
  if (!overlapBox) return null

  // Compact 3x3x2 seed grid across the intersection box converges in <0.4ms per pair
  const seeds: Vec3[] = []
  const nx = Math.max(2, Math.min(3, Math.ceil((overlapBox.maxX - overlapBox.minX) / 36) + 1))
  const ny = Math.max(2, Math.min(3, Math.ceil((overlapBox.maxY - overlapBox.minY) / 36) + 1))
  const nz = Math.max(2, Math.min(2, Math.ceil((overlapBox.maxZ - overlapBox.minZ) / 36) + 1))

  for (let ix = 0; ix < nx; ix++) {
    const x = nx === 1 ? 0.5 * (overlapBox.minX + overlapBox.maxX) : overlapBox.minX + ((overlapBox.maxX - overlapBox.minX) * ix) / (nx - 1)
    for (let iy = 0; iy < ny; iy++) {
      const y = ny === 1 ? 0.5 * (overlapBox.minY + overlapBox.maxY) : overlapBox.minY + ((overlapBox.maxY - overlapBox.minY) * iy) / (ny - 1)
      for (let iz = 0; iz < nz; iz++) {
        const z = nz === 1 ? 0.5 * (overlapBox.minZ + overlapBox.maxZ) : overlapBox.minZ + ((overlapBox.maxZ - overlapBox.minZ) * iz) / (nz - 1)
        seeds.push({ x, y, z })
      }
    }
  }

  let minGapMm = Infinity
  let maxCreaseAngleDeg = 0
  const witnessPairs: { pA: Vec3; pB: Vec3; mid: Vec3; gap: number }[] = []

  for (const seed of seeds) {
    let p = seed
    let sA: SurfaceSample3D | null = null
    let sB: SurfaceSample3D | null = null

    // Alternating projection converges rapidly onto the mutual seam / closest approach!
    for (let iter = 0; iter < 3; iter++) {
      sA = objA.sampleSurface3D(p)
      if (!sA) break
      sB = objB.sampleSurface3D(sA.closest)
      if (!sB) break
      p = lerp3(sA.closest, sB.closest, 0.5)
    }
    if (!sA || !sB) continue

    sA = objA.sampleSurface3D(p)
    sB = objB.sampleSurface3D(p)
    if (!sA || !sB) continue

    // True surface-to-surface gap at midpoint p:
    // If A and B overlap at p, max(sdA, sdB) <= 0; if separated by gap g, sdA + sdB ≈ g!
    const gap =
      sA.signedDistance <= 0 && sB.signedDistance <= 0
        ? Math.max(sA.signedDistance, sB.signedDistance)
        : Math.max(0, sA.signedDistance) + Math.max(0, sB.signedDistance)

    if (gap < minGapMm) minGapMm = gap

    if (gap <= fuzzyJoinGapMm + 0.15) {
      const mid = lerp3(sA.closest, sB.closest, 0.5)
      // Deduplicate witnesses within 6 mm
      if (!witnessPairs.some((w) => dist3(w.mid, mid) < 6)) {
        const cosN = clampScalar(dot3(sA.normal, sB.normal), -1, 1)
        const angleDeg = (Math.acos(cosN) * 180) / Math.PI
        if (angleDeg > maxCreaseAngleDeg) maxCreaseAngleDeg = angleDeg
        witnessPairs.push({
          pA: sA.closest,
          pB: sB.closest,
          mid,
          gap,
        })
      }
    }
  }

  if (minGapMm > fuzzyJoinGapMm || witnessPairs.length === 0) return null
  return { minGapMm, maxCreaseAngleDeg, witnessPairs }
}

// ─── 5. CompiledStaticSurface3D Spatial Grid & Exact Fillet/CSG Evaluator ────

const COMPILER_CELL_MM = 44

function toGridCol(x: number, cols: number): number {
  return clampScalar(Math.floor(x / COMPILER_CELL_MM) + 2, 0, cols - 1)
}

function toGridRow(y: number, rows: number): number {
  return clampScalar(Math.floor(y / COMPILER_CELL_MM) + 2, 0, rows - 1)
}

function insertIntoTemplateGrid<T>(
  grid: T[][],
  cols: number,
  rows: number,
  item: T,
  box: AABB3D,
  inflate: number,
): void {
  const c0 = toGridCol(box.minX - inflate, cols),
    c1 = toGridCol(box.maxX + inflate, cols)
  const r0 = toGridRow(box.minY - inflate, rows),
    r1 = toGridRow(box.maxY + inflate, rows)
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const bucket = grid[r * cols + c]
      if (!bucket.includes(item)) bucket.push(item)
    }
  }
}

export class CompiledStaticSurface3D {
  readonly options: Required<SurfaceCompileOptions3D>
  readonly seams: readonly CompiledSeamInfo3D[]
  /** Compiled visual/collision proxies representing the welded & filleted union shapes */
  readonly renderProxies: readonly Object3D[]
  /** Subtractive CSG cutters carved out of the static surface */
  readonly subtractCutters: readonly Object3D[]
  /** Standalone 'distinct' static objects not welded into union neighbors */
  readonly distinctObjects: readonly Object3D[]
  /** Set of all original authoring static Object3Ds absorbed into this compiled surface */
  readonly compiledSourceObjects: ReadonlySet<Object3D>

  private readonly _template: CachedSurfaceTemplate
  private readonly _unionSources: readonly Object3D[]
  private readonly _authoringCutters: readonly Object3D[]
  private readonly _chainWeldedPairs = new Set<string>()
  private readonly _shallowSeamPairs = new Set<string>()
  private readonly _minCreaseCos: number
  private readonly _maxCreaseCos: number
  private readonly _evalStamp: Int32Array
  private readonly _evalSamples: (SurfaceSample3D | null)[]
  private _evalQueryId = 1

  constructor(params: {
    template: CachedSurfaceTemplate
    unionSources: Object3D[]
    authoringCutters: Object3D[]
    distinctObjects: Object3D[]
  }) {
    const { template, unionSources, authoringCutters, distinctObjects } = params
    this._template = template
    this._unionSources = unionSources
    this._authoringCutters = authoringCutters
    this.options = template.options
    this.renderProxies = template.prims.map((p) => p.proxy)
    this.subtractCutters = authoringCutters
    this.distinctObjects = distinctObjects
    this.compiledSourceObjects = new Set(unionSources)

    this._evalStamp = new Int32Array(template.prims.length + 1)
    this._evalSamples = new Array<SurfaceSample3D | null>(template.prims.length + 1).fill(null)
    this._minCreaseCos = Math.cos((template.options.maxCreaseAngleDeg * Math.PI) / 180)
    this._maxCreaseCos = Math.cos((template.options.minCreaseAngleDeg * Math.PI) / 180)

    for (const [ia, ib] of template.chainWeldedIndexPairs) {
      const a = unionSources[ia],
        b = unionSources[ib]
      if (a && b && a !== b) {
        const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`
        this._chainWeldedPairs.add(key)
      }
    }
    for (const [ia, ib] of template.shallowSeamIndexPairs) {
      const a = unionSources[ia],
        b = unionSources[ib]
      if (a && b && a !== b) {
        const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`
        this._shallowSeamPairs.add(key)
      }
    }

    this.seams = template.internalSeams.map((s) => {
      const primA = template.prims[s.primAIndex]
      const primB = template.prims[s.primBIndex]
      return {
        objectIds: [
          unionSources[primA.primarySourceIndex]?.id ?? primA.proxy.id,
          unionSources[primB.primarySourceIndex]?.id ?? primB.proxy.id,
        ],
        minGapMm: s.minGapMm,
        maxCreaseAngleDeg: s.maxCreaseAngleDeg,
        witnessPoints: s.witnesses,
      }
    })
  }

  get isEmpty(): boolean {
    return this._template.prims.length === 0
  }

  /**
   * True if two authoring static objects form an intentional compiled join:
   * - CSG 'subtract' cutter against union geometry,
   * - Explicit shared non-default `surfaceGroup` CSG union assembly,
   * - Endpoint-welded tube or ribbon chain, or
   * - Flush / fuzzy-bridged seam (penetration <= 2.2 mm).
   * Unrelated 'default'-group objects piercing deep through each other (> 2.2 mm)
   * return false so `findOverlaps3D()` still catches accidental placement collisions.
   */
  isIntentionalCompiledJoin(a: Object3D, b: Object3D, measuredPenetrationMm = 0): boolean {
    if (this.subtractCutters.includes(a) && this.compiledSourceObjects.has(b)) return true
    if (this.subtractCutters.includes(b) && this.compiledSourceObjects.has(a)) return true
    if (
      this.compiledSourceObjects.has(a) &&
      this.compiledSourceObjects.has(b) &&
      a.surfaceGroup !== 'default' &&
      a.surfaceGroup === b.surfaceGroup
    ) {
      return true
    }
    const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`
    if (this._chainWeldedPairs.has(key)) return true
    if (this._shallowSeamPairs.has(key) && measuredPenetrationMm <= 2.2) return true
    return false
  }

  private toCol(x: number): number {
    return toGridCol(x, this._template.cols)
  }

  private toRow(y: number): number {
    return toGridRow(y, this._template.rows)
  }

  /**
   * Evaluates the compiled 3D signed distance, smooth welded/filleted normal,
   * CSG subtractions, and dominant source Object3D at `worldPoint`.
   */
  sample3D(
    worldPoint: Vec3,
    searchRadius = 40,
    allowGlobalFallback = true,
  ): CompiledSurfaceSample3D | null {
    const allPrims = this._template.prims
    if (allPrims.length === 0) return null

    const maxFillet = Math.max(
      this.options.lateralCreaseFilletRadiusMm,
      this.options.slopeCreaseFilletRadiusMm,
    )
    const zBand = searchRadius + maxFillet + 4
    const qid = ++this._evalQueryId
    const cols = this._template.cols
    const cellIdx = this.toRow(worldPoint.y) * cols + this.toCol(worldPoint.x)

    // 1. Fast zero-allocation single-cell lookup when searchRadius <= 42, else multi-cell
    let best: CompiledSurfaceSample3D | null = null
    if (searchRadius <= 42) {
      const bucket = this._template.primCells[cellIdx]
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i]
        if (this._evalStamp[entry.index] === qid) continue
        if (worldPoint.z < entry.aabb.minZ - zBand || worldPoint.z > entry.aabb.maxZ + zBand) {
          continue
        }
        const s = entry.proxy.sampleSurface3D(worldPoint)
        this._evalStamp[entry.index] = qid
        this._evalSamples[entry.index] = s
        if (!s) continue
        if (!best || s.signedDistance < best.signedDistance) {
          const src = this._unionSources[entry.primarySourceIndex]
          best = {
            ...s,
            sourceObject: src,
            surface: src.surface,
          }
        }
      }
    } else {
      const c0 = this.toCol(worldPoint.x - searchRadius)
      const c1 = this.toCol(worldPoint.x + searchRadius)
      const r0 = this.toRow(worldPoint.y - searchRadius)
      const r1 = this.toRow(worldPoint.y + searchRadius)
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const bucket = this._template.primCells[r * cols + c]
          for (let i = 0; i < bucket.length; i++) {
            const entry = bucket[i]
            if (this._evalStamp[entry.index] === qid) continue
            if (worldPoint.z < entry.aabb.minZ - zBand || worldPoint.z > entry.aabb.maxZ + zBand) {
              continue
            }
            const s = entry.proxy.sampleSurface3D(worldPoint)
            this._evalStamp[entry.index] = qid
            this._evalSamples[entry.index] = s
            if (!s) continue
            if (!best || s.signedDistance < best.signedDistance) {
              const src = this._unionSources[entry.primarySourceIndex]
              best = {
                ...s,
                sourceObject: src,
                surface: src.surface,
              }
            }
          }
        }
      }
    }

    // Fallback to global scan only for long-range raycast/SDF queries outside the 46mm grid band
    if (!best) {
      if (!allowGlobalFallback) return null
      for (let i = 0; i < allPrims.length; i++) {
        const entry = allPrims[i]
        const s = entry.proxy.sampleSurface3D(worldPoint)
        this._evalStamp[entry.index] = qid
        this._evalSamples[entry.index] = s
        if (!s) continue
        if (!best || s.signedDistance < best.signedDistance) {
          const src = this._unionSources[entry.primarySourceIndex]
          best = {
            ...s,
            sourceObject: src,
            surface: src.surface,
          }
        }
      }
      if (!best) return null
    }

    // 2. Apply exact arbitrary-angle rolling-ball concave fillet across nearby compiled seams
    const localSeams = this._template.seamCells[cellIdx]
    for (let i = 0; i < localSeams.length; i++) {
      const seam = localSeams[i]
      const sA = this._evalStamp[seam.primAIndex] === qid ? this._evalSamples[seam.primAIndex] : null
      const sB = this._evalStamp[seam.primBIndex] === qid ? this._evalSamples[seam.primBIndex] : null
      if (!sA || !sB) continue

      const nA = sA.normal
      const nB = sB.normal

      const walkA = clampScalar((nA.z - 0.25) / 0.45, 0, 1)
      const walkB = clampScalar((nB.z - 0.25) / 0.45, 0, 1)
      const latA = clampScalar((0.45 - Math.abs(nA.z)) / 0.35, 0, 1)
      const latB = clampScalar((0.45 - Math.abs(nB.z)) / 0.35, 0, 1)
      const wSlope = walkA * walkB
      const wLat = latA * latB
      const wOrth = Math.max(0, 1 - wSlope - wLat)
      const rF =
        wSlope * this.options.slopeCreaseFilletRadiusMm +
        wLat * this.options.lateralCreaseFilletRadiusMm +
        wOrth * 1.5

      const u = rF - sA.signedDistance
      const v = rF - sB.signedDistance
      if (u <= 0 || v <= 0) continue

      const cosAng = dot3(nA, nB)
      if (cosAng < this._minCreaseCos || cosAng > this._maxCreaseCos) continue

      const sin2 = 1 - cosAng * cosAng
      if (sin2 < 1e-6) continue
      const a = (u - cosAng * v) / sin2
      const b = (v - cosAng * u) / sin2
      if (a <= 0 || b <= 0) continue

      const L = Math.sqrt(Math.max(0, a * u + b * v))
      const dFillet = rF - L
      if (dFillet < best.signedDistance) {
        const nFillet = norm3(add3(scale3(nA, a), scale3(nB, b)), best.normal)
        const weightB = b / (a + b)
        const srcA = this._unionSources[allPrims[seam.primAIndex].primarySourceIndex]
        const srcB = this._unionSources[allPrims[seam.primBIndex].primarySourceIndex]
        const dominant = weightB > 0.5 ? srcB : srcA
        const wA = 1 - weightB
        best = {
          signedDistance: dFillet,
          normal: nFillet,
          closest: sub3(worldPoint, scale3(nFillet, dFillet)),
          sourceObject: dominant,
          surface: {
            ...dominant.surface,
            bounce: srcA.surface.bounce * wA + srcB.surface.bounce * weightB,
            grip: srcA.surface.grip * wA + srcB.surface.grip * weightB,
            baseRestitution:
              (srcA.surface.baseRestitution ?? srcA.surface.bounce) * wA +
              (srcB.surface.baseRestitution ?? srcB.surface.bounce) * weightB,
            kineticFriction:
              (srcA.surface.kineticFriction ?? srcA.surface.grip) * wA +
              (srcB.surface.kineticFriction ?? srcB.surface.grip) * weightB,
            staticFriction:
              (srcA.surface.staticFriction ?? srcA.surface.grip) * wA +
              (srcB.surface.staticFriction ?? srcB.surface.grip) * weightB,
          },
        }
      }
    }

    // 3. Apply CSG Subtractive Cutters ('subtract') with exact exterior-opening & rim bevel distance
    const cuttersToTest = this._template.cutterCells[cellIdx]
    const rBev = this.options.cutoutRimBevelMm

    for (let i = 0; i < cuttersToTest.length; i++) {
      const cutterEntry = cuttersToTest[i]
      const cutterProxy = cutterEntry.proxy
      const authoringCutter = this._authoringCutters[cutterEntry.cutterIndex] ?? cutterProxy
      const sc = cutterProxy.sampleSurface3D(worldPoint)
      if (!sc) continue

      const prevBest: CompiledSurfaceSample3D = best
      const unionDist: number = prevBest.signedDistance

      if (unionDist > 0) {
        const scFoot = cutterProxy.sampleSurface3D(prevBest.closest)
        if (scFoot && scFoot.signedDistance < -0.05) {
          const rimOffset = -scFoot.signedDistance
          const dTrueRim = Math.hypot(unionDist, rimOffset)
          const rimPt = scFoot.closest
          const toPoint = sub3(worldPoint, rimPt)
          const nRimOut = lenSq3(toPoint) > 1e-8 ? norm3(toPoint, prevBest.normal) : prevBest.normal
          best = {
            signedDistance: dTrueRim,
            normal: nRimOut,
            closest: rimPt,
            sourceObject: authoringCutter,
            surface: authoringCutter.surface,
          }
          continue
        }
      }

      const negC: number = -sc.signedDistance
      const invNormal = scale3(sc.normal, -1)

      // Exact unit-gradient (|∇d| = 1) Gram-matrix Euclidean circular-arc convex rim chamfer/fillet
      if (rBev > 0.05) {
        const uPrime = unionDist + rBev
        const vPrime = negC + rBev
        if (uPrime > 0 && vPrime > 0) {
          const cosAng = dot3(prevBest.normal, invNormal)
          const sin2 = 1 - cosAng * cosAng
          if (sin2 > 1e-5) {
            const a = (uPrime - cosAng * vPrime) / sin2
            const b = (vPrime - cosAng * uPrime) / sin2
            if (a > 0 && b > 0) {
              const L = Math.sqrt(Math.max(0, a * uPrime + b * vPrime))
              const dRim = L - rBev
              const nRim =
                L > 1e-9
                  ? scale3(add3(scale3(prevBest.normal, a), scale3(invNormal, b)), 1 / L)
                  : norm3(add3(prevBest.normal, invNormal), prevBest.normal)
              const wCutter = b / (a + b)
              best = {
                signedDistance: dRim,
                normal: nRim,
                closest: sub3(worldPoint, scale3(nRim, dRim)),
                sourceObject: wCutter > 0.5 ? authoringCutter : prevBest.sourceObject,
                surface: wCutter > 0.5 ? authoringCutter.surface : prevBest.surface,
              }
              continue
            }
          }
        }
      }

      if (negC > unionDist) {
        best = {
          signedDistance: negC,
          normal: invNormal,
          closest: sc.closest,
          sourceObject: authoringCutter,
          surface: authoringCutter.surface,
        }
      }
    }

    return best
  }

  /**
   * Returns all active contact constraints (up to 4 distinct normals, covering
   * acute <63° V-wedges, 90° wall-floor creases, and 3-plane trihedral corners)
   * for a sphere of `radius`.
   */
  sampleSphereContacts3D(worldPoint: Vec3, radius: number): CompiledSurfaceSample3D[] {
    const maxFillet = Math.max(
      this.options.lateralCreaseFilletRadiusMm,
      this.options.slopeCreaseFilletRadiusMm,
    )
    const queryR = Math.max(radius + 8, maxFillet + 4)
    const primary = this.sample3D(worldPoint, queryR, false)
    if (!primary || primary.signedDistance >= radius) return []

    const contacts: CompiledSurfaceSample3D[] = [primary]
    const cellIdx = this.toRow(worldPoint.y) * this._template.cols + this.toCol(worldPoint.x)
    const cellBucket = this._template.primCells[cellIdx]
    const firstGeom = cellBucket[0]?.proxy.geometry
    const singlePrimitiveCanMultiContact =
      firstGeom !== undefined &&
      (firstGeom.kind === 'ribbonSurface' ||
        firstGeom.kind === 'extrudedPolygon' ||
        firstGeom.kind === 'tubePath')
    if (
      cellBucket.length <= 1 &&
      this._template.cutterCells[cellIdx].length === 0 &&
      !singlePrimitiveCanMultiContact
    ) {
      return contacts
    }

    const tryAddProbe = (probePt: Vec3): CompiledSurfaceSample3D | null => {
      if (contacts.length >= 4) return null
      const cand = this.sample3D(probePt, queryR, false)
      if (!cand) return null
      for (let i = 0; i < contacts.length; i++) {
        // Reject near-parallel duplicate normals (< ~25.8° separation); allow acute V-wedges & 90° corners
        if (dot3(contacts[i].normal, cand.normal) >= 0.9) return null
      }
      const trueSignedDist = dot3(sub3(worldPoint, cand.closest), cand.normal)
      if (trueSignedDist >= radius || trueSignedDist < -radius * 1.5) return null
      const added: CompiledSurfaceSample3D = {
        ...cand,
        signedDistance: trueSignedDist,
      }
      contacts.push(added)
      return added
    }

    const shift0 = Math.max(1.5, radius - primary.signedDistance + 1.4)
    const c1 = tryAddProbe(add3(worldPoint, scale3(primary.normal, shift0)))

    if (c1) {
      // Probe along combined outward escape vector to unmask a 3rd plane in trihedral corners
      const shift1 = Math.max(1.5, radius - c1.signedDistance + 1.4)
      const combinedProbe = add3(
        add3(worldPoint, scale3(primary.normal, shift0)),
        scale3(c1.normal, shift1),
      )
      const c2 = tryAddProbe(combinedProbe)

      // Also check orthogonal tangent axis for tight channel / slot side-walls
      if (contacts.length < 4) {
        const crossDir = cross3(primary.normal, c1.normal)
        if (lenSq3(crossDir) > 1e-4) {
          const ortho = norm3(crossDir)
          tryAddProbe(add3(combinedProbe, scale3(ortho, radius * 0.45)))
          if (!c2 && contacts.length < 4) {
            tryAddProbe(add3(combinedProbe, scale3(ortho, -radius * 0.45)))
          }
        }
      }
    }

    return contacts
  }
}

// ─── Deterministic Static Scene Signature & Compiler Entry Point ─────────────

function hashObjectSignature(obj: Object3D): string {
  const wp = obj.worldPosition
  const wr = obj.worldRotation
  const g = obj.geometry
  let gSig: string = g.kind
  switch (g.kind) {
    case 'box':
      gSig += `:${g.halfExtents.x.toFixed(2)},${g.halfExtents.y.toFixed(2)},${g.halfExtents.z.toFixed(2)},${g.bevel ?? 0}`
      break
    case 'cylinder':
      gSig += `:${g.radiusBottom.toFixed(2)},${(g.radiusTop ?? g.radiusBottom).toFixed(2)},${g.zMin.toFixed(2)},${g.zMax.toFixed(2)}`
      break
    case 'extrudedPolygon':
      gSig += `:${g.zMin.toFixed(2)},${g.zMax.toFixed(2)},${g.vertices.length}:${g.vertices.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(';')}`
      break
    case 'tubePath':
      gSig += `:${g.radius.toFixed(2)},${g.closed ? 1 : 0},${g.points.length}:${g.points[0]?.x.toFixed(1)},${g.points[0]?.y.toFixed(1)},${g.points[g.points.length - 1]?.x.toFixed(1)},${g.points[g.points.length - 1]?.y.toFixed(1)}`
      break
    case 'ribbonSurface':
      gSig += `:${g.thickness.toFixed(2)},${g.sideWallHeight ?? 0},${g.sections.length}:${g.sections[0]?.pos.x.toFixed(1)},${g.sections[0]?.pos.y.toFixed(1)},${g.sections[g.sections.length - 1]?.pos.x.toFixed(1)},${g.sections[g.sections.length - 1]?.pos.y.toFixed(1)}`
      break
    case 'sphere':
      gSig += `:${g.radius.toFixed(2)}`
      break
    default:
      break
  }
  return `${obj.csg}|${obj.surfaceGroup}|${obj.visible ? 1 : 0}|${obj.material.kind}:${obj.material.color}|${wp.x.toFixed(2)},${wp.y.toFixed(2)},${wp.z.toFixed(2)}|${wr.x.toFixed(3)},${wr.y.toFixed(3)},${wr.z.toFixed(3)},${wr.w.toFixed(3)}|${gSig}`
}

export function compileStaticSurface3D(
  objects: readonly Object3D[],
  worldDims: { width: number; length: number },
  options: SurfaceCompileOptions3D = {},
): CompiledStaticSurface3D {
  const opts: Required<SurfaceCompileOptions3D> = {
    ...DEFAULT_SURFACE_COMPILE_OPTIONS,
    ...options,
  }

  const unionSolids: Object3D[] = []
  const subtractCutters: Object3D[] = []
  const distinctObjects: Object3D[] = []

  for (const obj of objects) {
    if (obj.mobility !== 'static' || obj.isTrigger || !isSolidGeometry3D(obj.geometry)) continue
    const csg: CSGOperation3D = obj.csg
    if (csg === 'subtract') {
      subtractCutters.push(obj)
    } else if (!obj.collidable) {
      continue
    } else if (csg === 'distinct') {
      distinctObjects.push(obj)
    } else {
      unionSolids.push(obj)
    }
  }

  const sigKey =
    `${worldDims.width}x${worldDims.length}|${opts.fuzzyJoinGapMm},${opts.tubeCornerRadiusMm},${opts.polygonCornerRadiusMm},${opts.ribbonSmoothPasses},${opts.lateralCreaseFilletRadiusMm},${opts.slopeCreaseFilletRadiusMm},${opts.cutoutRimBevelMm},${opts.minCreaseAngleDeg},${opts.maxCreaseAngleDeg}|U:` +
    unionSolids.map(hashObjectSignature).join('#') +
    '|S:' +
    subtractCutters.map(hashObjectSignature).join('#')

  const cached = surfaceTemplateCache.get(sigKey)
  if (cached) {
    return new CompiledStaticSurface3D({
      template: cached,
      unionSources: unionSolids,
      authoringCutters: subtractCutters,
      distinctObjects,
    })
  }

  // Extend open-air protruding caps of 'subtract' cutters well clear of *locally overlapping*
  // union solids so finite cutter caps sitting a few mm outside a surface never create phantom SDF lids.
  const compiledCutters: CompiledCutterTemplate[] = subtractCutters.map((c, idx) => {
    const g = c.geometry
    const b = c.getWorldAABB()
    let localUnionMaxZ = -Infinity
    for (const u of unionSolids) {
      const ub = u.getWorldAABB()
      if (ub.maxX >= b.minX && ub.minX <= b.maxX && ub.maxY >= b.minY && ub.minY <= b.maxY) {
        if (ub.maxZ > localUnionMaxZ) localUnionMaxZ = ub.maxZ
      }
    }
    if (
      g.kind === 'cylinder' &&
      Number.isFinite(localUnionMaxZ) &&
      b.maxZ > localUnionMaxZ &&
      b.maxZ < localUnionMaxZ + 60
    ) {
      const zLo = Math.min(g.zMin, g.zMax)
      const zHi = Math.max(g.zMin, g.zMax) + 80
      return {
        cutterIndex: idx,
        proxy: new Object3D({
          id: `compiled_cutter_${idx}`,
          position: { ...c.worldPosition },
          rotation: { ...c.worldRotation },
          mobility: 'static',
          csg: 'subtract',
          material: c.material,
          surface: c.surface,
          visible: c.visible,
          geometry: {
            kind: 'cylinder',
            radiusBottom: g.radiusBottom,
            radiusTop: g.radiusTop,
            zMin: zLo,
            zMax: zHi,
          },
        }),
      }
    }
    if (
      g.kind === 'extrudedPolygon' &&
      Number.isFinite(localUnionMaxZ) &&
      b.maxZ > localUnionMaxZ &&
      b.maxZ < localUnionMaxZ + 60
    ) {
      const zLo = Math.min(g.zMin, g.zMax)
      const zHi = Math.max(g.zMin, g.zMax) + 80
      return {
        cutterIndex: idx,
        proxy: new Object3D({
          id: `compiled_cutter_${idx}`,
          position: { ...c.worldPosition },
          rotation: { ...c.worldRotation },
          mobility: 'static',
          csg: 'subtract',
          material: c.material,
          surface: c.surface,
          visible: c.visible,
          geometry: {
            kind: 'extrudedPolygon',
            vertices: g.vertices,
            zMin: zLo,
            zMax: zHi,
          },
        }),
      }
    }
    return { cutterIndex: idx, proxy: c }
  })

  const chainWeldedIndexPairs: [number, number][] = []
  const shallowSeamIndexPairs: [number, number][] = []
  const recordIndexPairs = (
    target: [number, number][],
    setA: Iterable<number>,
    setB: Iterable<number>,
  ) => {
    for (const a of setA) {
      for (const b of setB) {
        if (a !== b) target.push([a, b])
      }
    }
  }

  const tubeInputs: WorldTubeChain[] = []
  const ribbonInputs: WorldRibbonChain[] = []
  const otherSolids: { obj: Object3D; sourceIndex: number }[] = []

  for (let idx = 0; idx < unionSolids.length; idx++) {
    const obj = unionSolids[idx]
    const grp = obj.surfaceGroup
    if (obj.geometry.kind === 'tubePath') {
      const ch = extractWorldTubeChain(obj, idx, grp)
      if (ch) tubeInputs.push(ch)
    } else if (obj.geometry.kind === 'ribbonSurface') {
      const rb = extractWorldRibbonChain(obj, idx, grp)
      if (rb) ribbonInputs.push(rb)
    } else {
      otherSolids.push({ obj, sourceIndex: idx })
    }
  }

  const prims: CompiledPrimitiveTemplate[] = []
  let nextIdx = 0

  // 1. Weld & arc-fillet TubePath chains
  const weldedTubes = weldTubeChains(tubeInputs, opts.fuzzyJoinGapMm)
  for (const rawChain of weldedTubes) {
    const uniqueSources = Array.from(new Set(rawChain.sourceIndices))
    recordIndexPairs(chainWeldedIndexPairs, uniqueSources, uniqueSources)
    const smoothChain = filletTubeChain3D(
      rawChain,
      opts.tubeCornerRadiusMm,
      opts.minCreaseAngleDeg,
    )
    const tmpl = smoothChain.templateObj
    const avgR =
      smoothChain.radii.reduce((acc, r) => acc + r, 0) / Math.max(1, smoothChain.radii.length)
    const proxy = new Object3D({
      id: `compiled_tube_${nextIdx}`,
      mobility: 'static',
      material: tmpl.material,
      surface: tmpl.surface,
      visible: tmpl.visible,
      geometry: {
        kind: 'tubePath',
        points: smoothChain.points,
        radii: smoothChain.radii,
        radius: avgR,
        closed: smoothChain.closed,
      },
    })
    prims.push({
      index: nextIdx++,
      proxy,
      primarySourceIndex: smoothChain.templateSourceIndex,
      sourceIndices: uniqueSources,
      surfaceGroup: smoothChain.surfaceGroup,
      aabb: { ...proxy.getWorldAABB() },
    })
  }

  // 2. Weld & C1-smooth RibbonSurface tracks
  const weldedRibbons = weldAndSmoothRibbons(
    ribbonInputs,
    opts.fuzzyJoinGapMm,
    opts.ribbonSmoothPasses,
    opts.minCreaseAngleDeg,
  )
  for (const rb of weldedRibbons) {
    const uniqueSources = Array.from(rb.sourceIndices)
    recordIndexPairs(chainWeldedIndexPairs, uniqueSources, uniqueSources)
    const tmpl = rb.templateObj
    const proxy = new Object3D({
      id: `compiled_ribbon_${nextIdx}`,
      mobility: 'static',
      material: tmpl.material,
      surface: tmpl.surface,
      visible: tmpl.visible,
      geometry: {
        kind: 'ribbonSurface',
        sections: rb.sections,
        thickness: rb.thickness,
        sideWallHeight: rb.sideWallHeight,
        sideWallRadius: rb.sideWallRadius,
      },
    })
    prims.push({
      index: nextIdx++,
      proxy,
      primarySourceIndex: rb.templateSourceIndex,
      sourceIndices: uniqueSources,
      surfaceGroup: rb.surfaceGroup,
      aabb: { ...proxy.getWorldAABB() },
    })
  }

  // 3. Corner-fillet ExtrudedPolygons & include Boxes / Cylinders / Static Spheres
  for (const { obj, sourceIndex } of otherSolids) {
    let proxy: Object3D
    if (obj.geometry.kind === 'extrudedPolygon' && opts.polygonCornerRadiusMm > 0.1) {
      const poly = getCompiledPolygon(obj.geometry)
      const filletedVerts = filletPolygon2D(
        poly.ccw,
        opts.polygonCornerRadiusMm,
        Math.max(10, opts.minCreaseAngleDeg),
      )
      const filletedGeom: ExtrudedPolygonGeometry3D = {
        kind: 'extrudedPolygon',
        vertices: filletedVerts,
        zMin: obj.geometry.zMin,
        zMax: obj.geometry.zMax,
      }
      proxy = new Object3D({
        id: `compiled_poly_${nextIdx}`,
        position: { ...obj.worldPosition },
        rotation: { ...obj.worldRotation },
        mobility: 'static',
        material: obj.material,
        surface: obj.surface,
        visible: obj.visible,
        clipMinZ: obj.clipMinZ,
        geometry: filletedGeom,
      })
    } else {
      // Detached immutable world-space proxy so template cache never retains a specific World3D
      proxy = new Object3D({
        id: `compiled_solid_${nextIdx}`,
        position: { ...obj.worldPosition },
        rotation: { ...obj.worldRotation },
        mobility: 'static',
        material: obj.material,
        surface: obj.surface,
        visible: obj.visible,
        clipMinZ: obj.clipMinZ,
        geometry: obj.geometry,
      })
    }
    prims.push({
      index: nextIdx++,
      proxy,
      primarySourceIndex: sourceIndex,
      sourceIndices: [sourceIndex],
      surfaceGroup: obj.surfaceGroup,
      aabb: { ...proxy.getWorldAABB() },
    })
  }

  // 4. Discover inter-primitive seams, record welded pairs & synthesize fuzzy-gap weld bridges
  const basePrimCount = prims.length
  const internalSeams: InternalCompiledSeamTemplate[] = []

  for (let i = 0; i < basePrimCount; i++) {
    const a = prims[i]
    for (let j = i + 1; j < basePrimCount; j++) {
      const b = prims[j]
      if (a.surfaceGroup !== b.surfaceGroup) continue
      if (!aabbIntersects(a.aabb, b.aabb, opts.fuzzyJoinGapMm + 2)) continue

      const seam = discoverPairSeam(a.proxy, b.proxy, opts.fuzzyJoinGapMm)
      if (!seam) continue

      recordIndexPairs(shallowSeamIndexPairs, a.sourceIndices, b.sourceIndices)

      const witnesses = seam.witnessPairs.map((w) => w.mid)
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity
      for (const pt of witnesses) {
        if (pt.x < minX) minX = pt.x
        if (pt.y < minY) minY = pt.y
        if (pt.z < minZ) minZ = pt.z
        if (pt.x > maxX) maxX = pt.x
        if (pt.y > maxY) maxY = pt.y
        if (pt.z > maxZ) maxZ = pt.z
      }

      internalSeams.push({
        primAIndex: a.index,
        primBIndex: b.index,
        minGapMm: seam.minGapMm,
        maxCreaseAngleDeg: seam.maxCreaseAngleDeg,
        witnesses,
        seamAABB: { minX, minY, minZ, maxX, maxY, maxZ },
      })

      const gapWitnesses = seam.witnessPairs.filter((w) => w.gap > 0.08 && w.gap <= opts.fuzzyJoinGapMm)
      if (gapWitnesses.length > 0) {
        const halfThick = Math.min(
          estimateMinFeatureHalfThickness(a.proxy),
          estimateMinFeatureHalfThickness(b.proxy),
        )
        const bridgeR = Math.max(0.6, Math.min(halfThick * 0.8, 0.5 * seam.minGapMm + 1.2))
        const sharedMinX = Math.max(a.aabb.minX, b.aabb.minX)
        const sharedMaxX = Math.min(a.aabb.maxX, b.aabb.maxX)
        const sharedMinY = Math.max(a.aabb.minY, b.aabb.minY)
        const sharedMaxY = Math.min(a.aabb.maxY, b.aabb.maxY)
        const sharedMinZ = Math.max(a.aabb.minZ, b.aabb.minZ)
        const sharedMaxZ = Math.min(a.aabb.maxZ, b.aabb.maxZ)

        const insetFlush = (pt: Vec3): Vec3 => ({
          x:
            sharedMaxX - sharedMinX >= 2 * bridgeR
              ? clampScalar(pt.x, sharedMinX + bridgeR, sharedMaxX - bridgeR)
              : pt.x,
          y:
            sharedMaxY - sharedMinY >= 2 * bridgeR
              ? clampScalar(pt.y, sharedMinY + bridgeR, sharedMaxY - bridgeR)
              : pt.y,
          z:
            sharedMaxZ - sharedMinZ >= 2 * bridgeR
              ? clampScalar(pt.z, sharedMinZ + bridgeR, sharedMaxZ - bridgeR)
              : pt.z,
        })

        const tmplSrc = unionSolids[a.primarySourceIndex]
        const tmplSrcB = unionSolids[b.primarySourceIndex]
        const mergedIndices = Array.from(new Set([...a.sourceIndices, ...b.sourceIndices]))

        if (gapWitnesses.length >= 2) {
          const insetPts = gapWitnesses.map((w) => insetFlush(w.mid))
          const origin = insetPts[0]
          const far = insetPts.reduce(
            (bestP, p) => (dist3(origin, p) > dist3(origin, bestP) ? p : bestP),
            insetPts[0],
          )
          const axis = norm3(sub3(far, origin), { x: 1, y: 0, z: 0 })
          const ordered = [...insetPts].sort(
            (u, v) => dot3(sub3(u, origin), axis) - dot3(sub3(v, origin), axis),
          )
          const beadProxy = new Object3D({
            id: `compiled_weld_bead_${nextIdx}`,
            mobility: 'static',
            material: tmplSrc.material,
            surface: tmplSrc.surface,
            visible: tmplSrc.visible && tmplSrcB.visible,
            geometry: {
              kind: 'tubePath',
              points: ordered,
              radius: bridgeR,
            },
          })
          prims.push({
            index: nextIdx++,
            proxy: beadProxy,
            primarySourceIndex: a.primarySourceIndex,
            sourceIndices: mergedIndices,
            surfaceGroup: a.surfaceGroup,
            aabb: { ...beadProxy.getWorldAABB() },
            isWeldBridge: true,
          })
        } else {
          const w = gapWitnesses[0]
          const bridgeProxy = new Object3D({
            id: `compiled_weld_plug_${nextIdx}`,
            mobility: 'static',
            material: tmplSrc.material,
            surface: tmplSrc.surface,
            visible: tmplSrc.visible && tmplSrcB.visible,
            geometry: {
              kind: 'tubePath',
              points: [insetFlush(w.pA), insetFlush(w.pB)],
              radius: bridgeR,
            },
          })
          prims.push({
            index: nextIdx++,
            proxy: bridgeProxy,
            primarySourceIndex: a.primarySourceIndex,
            sourceIndices: mergedIndices,
            surfaceGroup: a.surfaceGroup,
            aabb: { ...bridgeProxy.getWorldAABB() },
            isWeldBridge: true,
          })
        }
      }
    }
  }

  // Build spatial grids once per unique static layout template
  const cols = Math.max(1, Math.ceil(worldDims.width / COMPILER_CELL_MM) + 4)
  const rows = Math.max(1, Math.ceil(worldDims.length / COMPILER_CELL_MM) + 4)
  const totalCells = cols * rows
  const primCells: CompiledPrimitiveTemplate[][] = Array.from({ length: totalCells }, () => [])
  const seamCells: InternalCompiledSeamTemplate[][] = Array.from({ length: totalCells }, () => [])
  const cutterCells: CompiledCutterTemplate[][] = Array.from({ length: totalCells }, () => [])
  const maxFillet = Math.max(opts.lateralCreaseFilletRadiusMm, opts.slopeCreaseFilletRadiusMm)
  const primGridMargin = maxFillet + 22

  for (const entry of prims) {
    const g = entry.proxy.geometry
    if (g.kind === 'ribbonSurface') {
      for (const patch of getCompiledRibbon(g).patches) {
        insertIntoTemplateGrid(primCells, cols, rows, entry, patch.localAABB, primGridMargin)
      }
    } else if (g.kind === 'tubePath' && g.points.length >= 2) {
      const pts = g.points
      const segCount = g.closed ? pts.length : pts.length - 1
      for (let i = 0; i < segCount; i++) {
        const j = (i + 1) % pts.length
        const pA = entry.proxy.pointToWorld(pts[i])
        const pB = entry.proxy.pointToWorld(pts[j])
        const rMax = Math.max(g.radii?.[i] ?? g.radius, g.radii?.[j] ?? g.radius)
        insertIntoTemplateGrid(
          primCells,
          cols,
          rows,
          entry,
          {
            minX: Math.min(pA.x, pB.x) - rMax,
            minY: Math.min(pA.y, pB.y) - rMax,
            minZ: Math.min(pA.z, pB.z) - rMax,
            maxX: Math.max(pA.x, pB.x) + rMax,
            maxY: Math.max(pA.y, pB.y) + rMax,
            maxZ: Math.max(pA.z, pB.z) + rMax,
          },
          primGridMargin,
        )
      }
    } else {
      insertIntoTemplateGrid(primCells, cols, rows, entry, entry.aabb, primGridMargin)
    }
  }

  for (const seam of internalSeams) {
    insertIntoTemplateGrid(seamCells, cols, rows, seam, seam.seamAABB, primGridMargin)
  }

  for (const cutterEntry of compiledCutters) {
    insertIntoTemplateGrid(
      cutterCells,
      cols,
      rows,
      cutterEntry,
      cutterEntry.proxy.getWorldAABB(),
      primGridMargin,
    )
  }

  const template: CachedSurfaceTemplate = {
    options: opts,
    prims,
    internalSeams,
    cols,
    rows,
    primCells,
    seamCells,
    cutterCells,
    chainWeldedIndexPairs,
    shallowSeamIndexPairs,
  }
  if (surfaceTemplateCache.size > 32) {
    const oldest = surfaceTemplateCache.keys().next().value
    if (oldest !== undefined) surfaceTemplateCache.delete(oldest)
  }
  surfaceTemplateCache.set(sigKey, template)

  return new CompiledStaticSurface3D({
    template,
    unionSources: unionSolids,
    authoringCutters: subtractCutters,
    distinctObjects,
  })
}

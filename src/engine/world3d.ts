// General-purpose 3D environment, transform hierarchy, physical materials,
// geometric object primitives, static surface compilation (CSG + fuzzy welding
// + hard-angle smoothing), and 3D spatial queries (overlap, raycast,
// sphere-sweep). Contains zero game-specific or pinball-specific constructs.

import {
  type CSGOperation3D,
  CompiledStaticSurface3D,
  type SurfaceCompileOptions3D,
  compileStaticSurface3D,
} from './surface-compiler3d'

export type { CSGOperation3D, SurfaceCompileOptions3D }
export { CompiledStaticSurface3D }

export interface Vec2 {
  x: number
  y: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Quat {
  x: number
  y: number
  z: number
  w: number
}

export interface AABB3D {
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

export const vec2 = (x: number, y: number): Vec2 => ({ x, y })
export const vec3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z })

export const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale3 = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s })
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
export const lenSq3 = (v: Vec3): number => v.x * v.x + v.y * v.y + v.z * v.z
export const len3 = (v: Vec3): number => Math.hypot(v.x, v.y, v.z)
export const dist3 = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
})
export function norm3(v: Vec3, fallback: Vec3 = { x: 0, y: 0, z: 1 }): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z)
  return l > 1e-12 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { ...fallback }
}
export const clampScalar = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v

export const quatIdentity = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 })

export function quatNormalize(q: Quat): Quat {
  const l = Math.hypot(q.x, q.y, q.z, q.w)
  return l > 1e-12 ? { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l } : quatIdentity()
}

export function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const n = norm3(axis)
  const half = angleRad * 0.5
  const s = Math.sin(half)
  return { x: n.x * s, y: n.y * s, z: n.z * s, w: Math.cos(half) }
}

export function quatFromEulerXYZ(rx: number, ry: number, rz: number): Quat {
  const cx = Math.cos(rx * 0.5),
    sx = Math.sin(rx * 0.5)
  const cy = Math.cos(ry * 0.5),
    sy = Math.sin(ry * 0.5)
  const cz = Math.cos(rz * 0.5),
    sz = Math.sin(rz * 0.5)
  return {
    x: sx * cy * cz - cx * sy * sz,
    y: cx * sy * cz + sx * cy * sz,
    z: cx * cy * sz - sx * sy * cz,
    w: cx * cy * cz + sx * sy * sz,
  }
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}

export const quatConjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })

export function quatRotateVec3(q: Quat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

export function aabbIntersects(a: AABB3D, b: AABB3D, margin = 0): boolean {
  return (
    a.maxX + margin >= b.minX &&
    a.minX - margin <= b.maxX &&
    a.maxY + margin >= b.minY &&
    a.minY - margin <= b.maxY &&
    a.maxZ + margin >= b.minZ &&
    a.minZ - margin <= b.maxZ
  )
}

// ─── Materials & Physical Surface Properties ─────────────────────────────────

export type MaterialKind3D =
  | 'steel'
  | 'ceramic'
  | 'metal'
  | 'chrome'
  | 'brass'
  | 'copper-coil'
  | 'acrylic'
  | 'rubber'
  | 'plastic'
  | 'wood'
  | 'emissive'
  | 'invisible'

export interface Material3D {
  kind: MaterialKind3D
  color: string
  secondaryColor?: string
  edgeColor?: string
  opacity?: number
  roughness?: number
  emissiveColor?: string
  emissiveIntensity?: number
  castShadow?: boolean
}

export interface PhysicalMaterialProps3D {
  /** Low-speed elastic bounce coefficient e0 in [0..0.99] (defaults to `bounce`) */
  baseRestitution: number
  /** Impact closing speed v_y (mm/s) above which plastic yield smoothly reduces bounce (~290 mm/s for hardened steel; high for elastomers) */
  yieldSpeedMmPerS: number
  /** Viscoelastic rate-damping coefficient α_visc in (s/m)^0.5 for polymer/wood hysteresis */
  viscoelasticLoss: number
  /** Static Coulomb friction coefficient μ_s */
  staticFriction: number
  /** Kinetic/sliding Coulomb friction coefficient μ_k (<= μ_s, defaults to `grip`) */
  kineticFriction: number
  /** Dimensionless rolling resistance coefficient C_rr (= δ_roll / R) */
  rollingResistance: number
  /** Normalized surface conformability / softness in (0..1] (0.005 ceramic, 0.008 steel, 0.08 wood, 0.25 plastic, 0.95 rubber) */
  compliance: number
  /** Bulk mass density ρ in kg/m³ (derives automatic ball mass when massKg is omitted) */
  densityKgPerM3: number
  /** Bulk electrical conductivity σ_e in S/m (governs eddy-current spin braking & gradient Lenz drag) */
  electricalConductivitySPerM: number
  /** Initial magnetic susceptibility χ_m = μ_r - 1 (0 for ceramic/polymer/brass/copper, >> 1 for ferromagnetic steel) */
  magneticSusceptibility: number
  /** Ferromagnetic saturation polarization J_sat = μ_0 M_sat in Tesla (~2.10 T for hardened steel, 0 for non-ferromagnetic) */
  saturationPolarizationT: number
}

export interface SurfaceMaterial3D extends Partial<PhysicalMaterialProps3D> {
  bounce: number
  grip: number
}

export type ResolvedPhysicalMaterial3D = Required<SurfaceMaterial3D>

export const PHYSICAL_MATERIAL_PRESETS: Record<MaterialKind3D, ResolvedPhysicalMaterial3D> = {
  // Hardened AISI 52100 chrome bearing steel (solid balls, heavy anvils, hardened pins)
  steel: {
    bounce: 0.96,
    grip: 0.14,
    baseRestitution: 0.96,
    yieldSpeedMmPerS: 290,
    viscoelasticLoss: 0.008,
    staticFriction: 0.18,
    kineticFriction: 0.14,
    rollingResistance: 0.00055,
    compliance: 0.008,
    densityKgPerM3: 7810,
    electricalConductivitySPerM: 4.6e6,
    magneticSusceptibility: 450,
    saturationPolarizationT: 2.1,
  },
  // Silicon-nitride / zirconia glazed ceramic (non-magnetic, non-conducting, lighter & harder than steel)
  ceramic: {
    bounce: 0.975,
    grip: 0.09,
    baseRestitution: 0.975,
    yieldSpeedMmPerS: 950,
    viscoelasticLoss: 0.004,
    staticFriction: 0.12,
    kineticFriction: 0.09,
    rollingResistance: 0.00035,
    compliance: 0.005,
    densityKgPerM3: 3250,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Structural post-mounted Stainless 304 sheet-metal guide rails & ball guides (flexural mounting loss)
  metal: {
    bounce: 0.26,
    grip: 0.08,
    baseRestitution: 0.26,
    yieldSpeedMmPerS: 1200,
    viscoelasticLoss: 0.06,
    staticFriction: 0.11,
    kineticFriction: 0.08,
    rollingResistance: 0.0008,
    compliance: 0.012,
    densityKgPerM3: 7900,
    electricalConductivitySPerM: 1.4e6,
    magneticSusceptibility: 0.05,
    saturationPolarizationT: 0.02,
  },
  // Polished chrome-plated wireforms & spinner blades
  chrome: {
    bounce: 0.24,
    grip: 0.05,
    baseRestitution: 0.24,
    yieldSpeedMmPerS: 1400,
    viscoelasticLoss: 0.05,
    staticFriction: 0.075,
    kineticFriction: 0.05,
    rollingResistance: 0.0006,
    compliance: 0.009,
    densityKgPerM3: 7840,
    electricalConductivitySPerM: 4.2e6,
    magneticSusceptibility: 220,
    saturationPolarizationT: 1.75,
  },
  // Solid machined C36000 brass posts/bells (non-magnetic, high electrical conductivity)
  brass: {
    bounce: 0.3,
    grip: 0.09,
    baseRestitution: 0.3,
    yieldSpeedMmPerS: 800,
    viscoelasticLoss: 0.04,
    staticFriction: 0.13,
    kineticFriction: 0.09,
    rollingResistance: 0.0009,
    compliance: 0.016,
    densityKgPerM3: 8500,
    electricalConductivitySPerM: 1.55e7,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Wound copper solenoid / anvil assemblies
  'copper-coil': {
    bounce: 0.22,
    grip: 0.12,
    baseRestitution: 0.22,
    yieldSpeedMmPerS: 750,
    viscoelasticLoss: 0.07,
    staticFriction: 0.16,
    kineticFriction: 0.12,
    rollingResistance: 0.0011,
    compliance: 0.018,
    densityKgPerM3: 8940,
    electricalConductivitySPerM: 5.8e7,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Cast PMMA / Lexan polycarbonate clear ramps
  acrylic: {
    bounce: 0.22,
    grip: 0.06,
    baseRestitution: 0.22,
    yieldSpeedMmPerS: 3200,
    viscoelasticLoss: 0.16,
    staticFriction: 0.085,
    kineticFriction: 0.06,
    rollingResistance: 0.0014,
    compliance: 0.22,
    densityKgPerM3: 1190,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Natural / silicone pinball elastomer rings & flipper sleeves (Shore 45A-50A)
  rubber: {
    bounce: 0.84,
    grip: 0.64,
    baseRestitution: 0.84,
    yieldSpeedMmPerS: 50000,
    viscoelasticLoss: 0.155,
    staticFriction: 0.78,
    kineticFriction: 0.64,
    rollingResistance: 0.0085,
    compliance: 0.95,
    densityKgPerM3: 1140,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Molded ABS / Delrin targets & posts
  plastic: {
    bounce: 0.38,
    grip: 0.16,
    baseRestitution: 0.38,
    yieldSpeedMmPerS: 2800,
    viscoelasticLoss: 0.18,
    staticFriction: 0.21,
    kineticFriction: 0.16,
    rollingResistance: 0.0018,
    compliance: 0.26,
    densityKgPerM3: 1180,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  // Clear-coated hard rock maple cabinet playfield
  wood: {
    bounce: 0.3,
    grip: 0.18,
    baseRestitution: 0.3,
    yieldSpeedMmPerS: 2200,
    viscoelasticLoss: 0.14,
    staticFriction: 0.23,
    kineticFriction: 0.18,
    rollingResistance: 0.0019,
    compliance: 0.085,
    densityKgPerM3: 710,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  emissive: {
    bounce: 0.32,
    grip: 0.14,
    baseRestitution: 0.32,
    yieldSpeedMmPerS: 2800,
    viscoelasticLoss: 0.16,
    staticFriction: 0.18,
    kineticFriction: 0.14,
    rollingResistance: 0.0016,
    compliance: 0.24,
    densityKgPerM3: 1180,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
  invisible: {
    bounce: 0.22,
    grip: 0.08,
    baseRestitution: 0.22,
    yieldSpeedMmPerS: 1400,
    viscoelasticLoss: 0.06,
    staticFriction: 0.11,
    kineticFriction: 0.08,
    rollingResistance: 0.0008,
    compliance: 0.012,
    densityKgPerM3: 7800,
    electricalConductivitySPerM: 0,
    magneticSusceptibility: 0,
    saturationPolarizationT: 0,
  },
}

export const DEFAULT_SURFACE_BY_MATERIAL: Record<MaterialKind3D, SurfaceMaterial3D> =
  PHYSICAL_MATERIAL_PRESETS

export function resolvePhysicalMaterial3D(
  surface: SurfaceMaterial3D | undefined,
  fallbackKind: MaterialKind3D = 'metal',
): ResolvedPhysicalMaterial3D {
  const preset = PHYSICAL_MATERIAL_PRESETS[fallbackKind] ?? PHYSICAL_MATERIAL_PRESETS.metal
  if (!surface) return { ...preset }
  const bounce = surface.bounce ?? surface.baseRestitution ?? preset.bounce
  const grip = surface.grip ?? surface.kineticFriction ?? preset.grip
  const kineticFriction = surface.kineticFriction ?? grip
  const staticFriction =
    surface.staticFriction ??
    Math.max(
      kineticFriction,
      kineticFriction * (preset.staticFriction / Math.max(1e-4, preset.kineticFriction)),
    )
  return {
    bounce,
    grip,
    baseRestitution: surface.baseRestitution ?? bounce,
    yieldSpeedMmPerS: Math.max(15, surface.yieldSpeedMmPerS ?? preset.yieldSpeedMmPerS),
    viscoelasticLoss: Math.max(0, surface.viscoelasticLoss ?? preset.viscoelasticLoss),
    staticFriction,
    kineticFriction,
    rollingResistance: Math.max(0, surface.rollingResistance ?? preset.rollingResistance),
    compliance: clampScalar(surface.compliance ?? preset.compliance, 1e-4, 1),
    densityKgPerM3: Math.max(50, surface.densityKgPerM3 ?? preset.densityKgPerM3),
    electricalConductivitySPerM:
      surface.electricalConductivitySPerM ?? preset.electricalConductivitySPerM,
    magneticSusceptibility: surface.magneticSusceptibility ?? preset.magneticSusceptibility,
    saturationPolarizationT: surface.saturationPolarizationT ?? preset.saturationPolarizationT,
  }
}

export interface PairwiseContactMaterial3D {
  /** Effective contact radius R* in mm */
  effectiveRadiusMm: number
  /** Combined surface compliance cA + cB */
  combinedCompliance: number
  /** Dynamic plastic yield velocity v_y in mm/s */
  yieldVelocityMmPerS: number
  /** Baseline elastic restitution e0 of the contacting pair */
  baseRestitution: number
  /** Effective viscoelastic dissipation rate in (s/m)^0.5 */
  viscoelasticLoss: number
  /** Pairwise static Coulomb friction μ_s */
  staticFriction: number
  /** Pairwise kinetic Coulomb friction μ_k */
  kineticFriction: number
  /** Pairwise rolling resistance C_rr */
  rollingResistance: number
}

const THORNTON_COEFF = Math.sqrt((6 * Math.sqrt(3)) / 5)

/**
 * Combines two physical materials (sphere A of radius `radiusAMm` against sphere/collider B
 * of local radius `radiusBMm`, pass `Infinity` for locally planar/convex-large colliders)
 * directly from their tunable compliance, bounce, yield-speed, and friction parameters.
 */
export function combinePairwiseMaterial3D(
  matA: ResolvedPhysicalMaterial3D,
  radiusAMm: number,
  matB: ResolvedPhysicalMaterial3D,
  radiusBMm = Infinity,
): PairwiseContactMaterial3D {
  const cA = Math.max(1e-4, matA.compliance)
  const cB = Math.max(1e-4, matB.compliance)
  const combinedCompliance = cA + cB
  const wA = cA / combinedCompliance
  const wB = cB / combinedCompliance

  const rA = Math.max(0.5, radiusAMm)
  const effectiveRadiusMm = Number.isFinite(radiusBMm)
    ? 1 / (1 / rA + 1 / Math.max(0.5, radiusBMm))
    : rA

  const yieldVelocityMmPerS = Math.min(matA.yieldSpeedMmPerS, matB.yieldSpeedMmPerS)
  const baseRestitution = clampScalar(matA.baseRestitution * matB.baseRestitution, 0, 0.99)
  const viscoelasticLoss = wA * matA.viscoelasticLoss + wB * matB.viscoelasticLoss

  // When one partner is > 4x more conformable (e.g. rubber/wood/plastic against steel),
  // deformation concentrates in the soft partner; when hardnesses match, harmonic mean preserves low-grip polish.
  const complianceRatio = Math.max(cA, cB) / Math.min(cA, cB)
  let kineticFriction: number
  let staticFriction: number
  if (complianceRatio > 4) {
    kineticFriction = wA * matA.kineticFriction + wB * matB.kineticFriction
    staticFriction = wA * matA.staticFriction + wB * matB.staticFriction
  } else {
    const kSum = matA.kineticFriction + matB.kineticFriction
    kineticFriction = kSum > 1e-6 ? (2 * matA.kineticFriction * matB.kineticFriction) / kSum : 0
    const sSum = matA.staticFriction + matB.staticFriction
    staticFriction = sSum > 1e-6 ? (2 * matA.staticFriction * matB.staticFriction) / sSum : 0
  }
  staticFriction = Math.max(staticFriction, kineticFriction)
  const rollingResistance = Math.max(
    matA.rollingResistance,
    wA * matA.rollingResistance + wB * matB.rollingResistance,
  )

  return {
    effectiveRadiusMm,
    combinedCompliance,
    yieldVelocityMmPerS,
    baseRestitution,
    viscoelasticLoss,
    staticFriction,
    kineticFriction,
    rollingResistance,
  }
}

/**
 * Evaluates the continuous velocity-dependent normal coefficient of restitution e(v_n):
 * - C¹-continuous plastic-yield decay above `yieldVelocityMmPerS`
 * - Continuous viscoelastic rate damping 1 / (1 + α_visc * sqrt(v_n_m_s))
 * - Smooth C^∞ micro-gravity resting roll-off below ~14 mm/s (zero step cliffs!)
 */
export function evaluatePairwiseRestitution3D(
  pair: PairwiseContactMaterial3D,
  closingSpeedMmPerS: number,
): number {
  if (closingSpeedMmPerS <= 1e-4 || pair.baseRestitution <= 0) return 0

  let e = pair.baseRestitution

  if (closingSpeedMmPerS > pair.yieldVelocityMmPerS) {
    const r = pair.yieldVelocityMmPerS / closingSpeedMmPerS
    const r2 = r * r
    const term1 = Math.sqrt(Math.max(0, 1 - r2 / 6))
    const denom = r + 2 * Math.sqrt(Math.max(0, 1.2 - 0.2 * r2))
    const term2 = Math.pow(r / Math.max(1e-9, denom), 0.25)
    e *= Math.min(1, THORNTON_COEFF * term1 * term2)
  }

  if (pair.viscoelasticLoss > 0) {
    const vMetersPerS = closingSpeedMmPerS * 1e-3
    e /= 1 + pair.viscoelasticLoss * Math.sqrt(vMetersPerS)
  }

  const u = closingSpeedMmPerS / 14
  const u2 = u * u
  const settleSmooth = (u2 * u) / (1 + u2 * u)

  return clampScalar(e * settleSmooth, 0, 0.99)
}

/**
 * Computes the effective circular contact-patch radius (in mm) for pivoting/drilling
 * English spin friction directly from pairwise surface compliance and rolling indentation.
 */
export function computeContactPatchRadiusMm3D(
  pair: PairwiseContactMaterial3D,
  closingSpeedMmPerS: number,
  normalSupportForceN = 0,
): number {
  const vMps = Math.max(0, closingSpeedMmPerS) * 1e-3
  const loadMetric = vMps * vMps + 0.015 * Math.max(0, normalSupportForceN)
  const dynPatchFrac =
    loadMetric > 1e-8 ? 0.22 * Math.pow(pair.combinedCompliance * loadMetric, 0.2) : 0
  const contourFrac = Math.max(dynPatchFrac, Math.sqrt(Math.max(0, pair.rollingResistance)))
  return pair.effectiveRadiusMm * clampScalar(contourFrac, 0, 0.55)
}

// ─── General 3D Geometric Primitives ─────────────────────────────────────────

export interface BoxGeometry3D {
  readonly kind: 'box'
  readonly halfExtents: Vec3
  readonly bevel?: number
}

export interface ExtrudedPolygonGeometry3D {
  readonly kind: 'extrudedPolygon'
  readonly vertices: readonly Vec2[]
  readonly zMin: number
  readonly zMax: number
}

export interface CylinderGeometry3D {
  readonly kind: 'cylinder'
  readonly radiusBottom: number
  readonly radiusTop?: number
  readonly zMin: number
  readonly zMax: number
}

export interface TubePathGeometry3D {
  readonly kind: 'tubePath'
  readonly points: readonly Vec3[]
  readonly radius: number
  readonly radii?: readonly number[]
  readonly closed?: boolean
}

export interface RibbonSection3D {
  readonly pos: Vec3
  readonly right: Vec3
  readonly up: Vec3
  readonly width: number
}

export interface RibbonSurfaceGeometry3D {
  readonly kind: 'ribbonSurface'
  readonly sections: readonly RibbonSection3D[]
  readonly thickness: number
  readonly sideWallHeight?: number
  readonly sideWallRadius?: number
}

export interface SphereGeometry3D {
  readonly kind: 'sphere'
  readonly radius: number
}

export interface DecalGeometry3D {
  readonly kind: 'decal'
  readonly shape: 'rect' | 'circle' | 'ring' | 'arrow' | 'diamond' | 'polygon' | 'text'
  readonly width: number
  readonly height: number
  readonly vertices?: readonly Vec2[]
  readonly text?: string
  readonly font?: string
  readonly lineWidth?: number
}

export interface PointLightGeometry3D {
  readonly kind: 'light'
  readonly radius: number
  readonly intensity: number
  readonly shape?: 'circle' | 'ring' | 'arrow' | 'diamond' | 'bar'
  readonly length?: number
  readonly angle?: number
}

export interface EmptyGeometry3D {
  readonly kind: 'empty'
}

export type Geometry3D =
  | BoxGeometry3D
  | ExtrudedPolygonGeometry3D
  | CylinderGeometry3D
  | TubePathGeometry3D
  | RibbonSurfaceGeometry3D
  | SphereGeometry3D
  | DecalGeometry3D
  | PointLightGeometry3D
  | EmptyGeometry3D

// ─── Curve & Lofting Pure Math Utilities ─────────────────────────────────────

export function sampleCubicBezier3D(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  segments: number,
): Vec3[] {
  const n = Math.max(1, Math.round(segments))
  const out: Vec3[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    const b0 = u * u * u
    const b1 = 3 * u * u * t
    const b2 = 3 * u * t * t
    const b3 = t * t * t
    out.push({
      x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
      y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
      z: b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z,
    })
  }
  return out
}

export function sampleCatmullRom3D(
  controlPoints: readonly Vec3[],
  subdivisionsPerSpan = 8,
): Vec3[] {
  if (controlPoints.length < 2) return controlPoints.map((p) => ({ ...p }))
  const pts: Vec3[] = []
  const n = controlPoints.length
  const steps = Math.max(1, Math.round(subdivisionsPerSpan))
  for (let i = 0; i < n - 1; i++) {
    const p0 = controlPoints[Math.max(0, i - 1)]
    const p1 = controlPoints[i]
    const p2 = controlPoints[i + 1]
    const p3 = controlPoints[Math.min(n - 1, i + 2)]
    const end = i === n - 2 ? steps : steps - 1
    for (let s = 0; s <= end; s++) {
      const t = s / steps
      const t2 = t * t
      const t3 = t2 * t
      pts.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        z:
          0.5 *
          (2 * p1.z +
            (-p0.z + p2.z) * t +
            (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
            (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      })
    }
  }
  return pts
}

/**
 * Lofts a sequence of 3D cross-sections along a 3D centerline curve with optional
 * variable width and banking angle (radians around forward tangent).
 */
export function loftRibbonAlongPath3D(
  centerline: readonly Vec3[],
  width: number | ((t: number, index: number) => number),
  bankAngle: number | ((t: number, index: number) => number) = 0,
  worldUp: Vec3 = { x: 0, y: 0, z: 1 },
): RibbonSection3D[] {
  const n = centerline.length
  if (n === 0) return []
  const out: RibbonSection3D[] = []
  let prevRight: Vec3 = { x: 1, y: 0, z: 0 }
  for (let i = 0; i < n; i++) {
    const pPrev = centerline[Math.max(0, i - 1)]
    const pNext = centerline[Math.min(n - 1, i + 1)]
    const tangent = norm3(sub3(pNext, pPrev), { x: 0, y: 1, z: 0 })
    let right = cross3(tangent, worldUp)
    if (lenSq3(right) < 1e-8) right = prevRight
    else right = norm3(right)
    if (i > 0 && dot3(right, prevRight) < 0) right = scale3(right, -1)
    prevRight = right
    let up = norm3(cross3(right, tangent), worldUp)
    const t = n > 1 ? i / (n - 1) : 0
    const bank = typeof bankAngle === 'function' ? bankAngle(t, i) : bankAngle
    if (Math.abs(bank) > 1e-7) {
      const qBank = quatFromAxisAngle(tangent, bank)
      right = quatRotateVec3(qBank, right)
      up = quatRotateVec3(qBank, up)
    }
    const w = typeof width === 'function' ? width(t, i) : width
    out.push({ pos: { ...centerline[i] }, right, up, width: w })
  }
  return out
}

// ─── Precompiled Local Geometry Caches & Exact 3D Signed Distance ────────────

export interface SurfaceSample3D {
  /** Negative inside solid volume, 0 on boundary, positive outside */
  signedDistance: number
  /** Unit outward normal in world coordinates */
  normal: Vec3
  /** Closest surface boundary point in world coordinates */
  closest: Vec3
}

interface CompiledPolygonCache {
  ccw: Vec2[]
  edgeDir: Vec2[]
  edgeLen: number[]
  edgeOutNormal: Vec2[]
  triangles: [Vec2, Vec2, Vec2][]
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface CompiledRibbonPatch {
  a: RibbonSection3D
  b: RibbonSection3D
  fwdA: Vec3
  fwdB: Vec3
  spanLen: number
  localAABB: AABB3D
  leftA: Vec3
  leftB: Vec3
  rightA: Vec3
  rightB: Vec3
}

interface CompiledRibbonCache {
  patches: CompiledRibbonPatch[]
  localAABB: AABB3D
}

const polygonCache = new WeakMap<ExtrudedPolygonGeometry3D, CompiledPolygonCache>()
const ribbonCache = new WeakMap<RibbonSurfaceGeometry3D, CompiledRibbonCache>()

function signedPolygonArea2D(pts: readonly Vec2[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.y - q.x * p.y
  }
  return a * 0.5
}

function pointInTriangle2D(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
  const c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x)
  const c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x)
  return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9
}

export function triangulatePolygon2D(ccw: readonly Vec2[]): [Vec2, Vec2, Vec2][] {
  const n = ccw.length
  if (n < 3) return []
  if (n === 3) return [[ccw[0], ccw[1], ccw[2]]]
  const idx = Array.from({ length: n }, (_, i) => i)
  const tris: [Vec2, Vec2, Vec2][] = []
  let guard = n * n * 2
  while (idx.length > 3 && guard-- > 0) {
    let earFound = false
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length]
      const iCurr = idx[i]
      const iNext = idx[(i + 1) % idx.length]
      const a = ccw[iPrev]
      const b = ccw[iCurr]
      const c = ccw[iNext]
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (cross <= 1e-8) continue
      let containsOther = false
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j]
        if (k === iPrev || k === iCurr || k === iNext) continue
        if (pointInTriangle2D(ccw[k], a, b, c)) {
          containsOther = true
          break
        }
      }
      if (!containsOther) {
        tris.push([a, b, c])
        idx.splice(i, 1)
        earFound = true
        break
      }
    }
    if (!earFound) break
  }
  if (idx.length === 3) {
    tris.push([ccw[idx[0]], ccw[idx[1]], ccw[idx[2]]])
  }
  return tris
}

export function getCompiledPolygon(geom: ExtrudedPolygonGeometry3D): CompiledPolygonCache {
  let cached = polygonCache.get(geom)
  if (cached) return cached
  const area = signedPolygonArea2D(geom.vertices)
  const ccw =
    area >= 0
      ? geom.vertices.map((v) => ({ x: v.x, y: v.y }))
      : [...geom.vertices].reverse().map((v) => ({ x: v.x, y: v.y }))
  const edgeDir: Vec2[] = []
  const edgeLen: number[] = []
  const edgeOutNormal: Vec2[] = []
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i]
    const b = ccw[(i + 1) % ccw.length]
    minX = Math.min(minX, a.x)
    minY = Math.min(minY, a.y)
    maxX = Math.max(maxX, a.x)
    maxY = Math.max(maxY, a.y)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const l = Math.hypot(dx, dy) || 1
    edgeDir.push({ x: dx / l, y: dy / l })
    edgeLen.push(l)
    // For CCW polygon in (x right, y down/up), right-hand normal (dy, -dx)/l points outward
    edgeOutNormal.push({ x: dy / l, y: -dx / l })
  }
  if (!Number.isFinite(minX)) {
    minX = minY = maxX = maxY = 0
  }
  cached = {
    ccw,
    edgeDir,
    edgeLen,
    edgeOutNormal,
    triangles: triangulatePolygon2D(ccw),
    minX,
    minY,
    maxX,
    maxY,
  }
  polygonCache.set(geom, cached)
  return cached
}

function pointInPolygon2D(x: number, y: number, ccw: readonly Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = ccw.length - 1; i < ccw.length; j = i++) {
    const xi = ccw[i].x,
      yi = ccw[i].y
    const xj = ccw[j].x,
      yj = ccw[j].y
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export function getCompiledRibbon(geom: RibbonSurfaceGeometry3D): CompiledRibbonCache {
  let cached = ribbonCache.get(geom)
  if (cached) return cached
  const secs = geom.sections
  const patches: CompiledRibbonPatch[] = []
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity
  const wallH = geom.sideWallHeight ?? 0
  const wallR = geom.sideWallRadius ?? 2
  const thick = Math.max(0.5, geom.thickness)

  const forwards: Vec3[] = secs.map((s, idx) => {
    const prev = secs[Math.max(0, idx - 1)].pos
    const next = secs[Math.min(secs.length - 1, idx + 1)].pos
    const raw = sub3(next, prev)
    if (lenSq3(raw) > 1e-8) return norm3(raw)
    return norm3(cross3(s.up, s.right), { x: 0, y: 1, z: 0 })
  })

  for (let i = 0; i + 1 < secs.length; i++) {
    const a = secs[i]
    const b = secs[i + 1]
    const span = sub3(b.pos, a.pos)
    const spanLen = Math.max(1e-4, len3(span))
    const leftA = add3(a.pos, scale3(a.right, -a.width * 0.5))
    const rightA = add3(a.pos, scale3(a.right, a.width * 0.5))
    const leftB = add3(b.pos, scale3(b.right, -b.width * 0.5))
    const rightB = add3(b.pos, scale3(b.right, b.width * 0.5))

    const corners: Vec3[] = [
      leftA,
      rightA,
      leftB,
      rightB,
      add3(leftA, scale3(a.up, -thick)),
      add3(rightA, scale3(a.up, -thick)),
      add3(leftB, scale3(b.up, -thick)),
      add3(rightB, scale3(b.up, -thick)),
    ]
    if (wallH > 0) {
      const topOff = wallH + wallR
      corners.push(
        add3(leftA, scale3(a.up, topOff)),
        add3(rightA, scale3(a.up, topOff)),
        add3(leftB, scale3(b.up, topOff)),
        add3(rightB, scale3(b.up, topOff)),
      )
    }

    let pMinX = Infinity,
      pMinY = Infinity,
      pMinZ = Infinity
    let pMaxX = -Infinity,
      pMaxY = -Infinity,
      pMaxZ = -Infinity
    for (const c of corners) {
      pMinX = Math.min(pMinX, c.x - wallR)
      pMinY = Math.min(pMinY, c.y - wallR)
      pMinZ = Math.min(pMinZ, c.z - wallR)
      pMaxX = Math.max(pMaxX, c.x + wallR)
      pMaxY = Math.max(pMaxY, c.y + wallR)
      pMaxZ = Math.max(pMaxZ, c.z + wallR)
    }
    minX = Math.min(minX, pMinX)
    minY = Math.min(minY, pMinY)
    minZ = Math.min(minZ, pMinZ)
    maxX = Math.max(maxX, pMaxX)
    maxY = Math.max(maxY, pMaxY)
    maxZ = Math.max(maxZ, pMaxZ)

    patches.push({
      a,
      b,
      fwdA: forwards[i],
      fwdB: forwards[i + 1],
      spanLen,
      localAABB: { minX: pMinX, minY: pMinY, minZ: pMinZ, maxX: pMaxX, maxY: pMaxY, maxZ: pMaxZ },
      leftA,
      leftB,
      rightA,
      rightB,
    })
  }
  if (!Number.isFinite(minX)) {
    minX = minY = minZ = maxX = maxY = maxZ = 0
  }
  cached = {
    patches,
    localAABB: { minX, minY, minZ, maxX, maxY, maxZ },
  }
  ribbonCache.set(geom, cached)
  return cached
}

// Local-space signed distance samplers

function sampleBoxLocal(q: Vec3, geom: BoxGeometry3D): SurfaceSample3D {
  const bevel = Math.max(0, geom.bevel ?? 0)
  const hx = Math.max(1e-4, geom.halfExtents.x - bevel)
  const hy = Math.max(1e-4, geom.halfExtents.y - bevel)
  const hz = Math.max(1e-4, geom.halfExtents.z - bevel)
  const sx = q.x < 0 ? -1 : 1
  const sy = q.y < 0 ? -1 : 1
  const sz = q.z < 0 ? -1 : 1
  const dx = Math.abs(q.x) - hx
  const dy = Math.abs(q.y) - hy
  const dz = Math.abs(q.z) - hz

  if (dx > 0 || dy > 0 || dz > 0) {
    const ox = Math.max(dx, 0)
    const oy = Math.max(dy, 0)
    const oz = Math.max(dz, 0)
    const d = Math.hypot(ox, oy, oz)
    const normal =
      d > 1e-12 ? { x: (sx * ox) / d, y: (sy * oy) / d, z: (sz * oz) / d } : { x: 0, y: 0, z: 1 }
    const sd = d - bevel
    return {
      signedDistance: sd,
      normal,
      closest: sub3(q, scale3(normal, sd)),
    }
  }

  // Strictly inside core box
  let normal: Vec3
  let coreDist: number
  if (dx >= dy && dx >= dz) {
    coreDist = dx
    normal = { x: sx, y: 0, z: 0 }
  } else if (dy >= dx && dy >= dz) {
    coreDist = dy
    normal = { x: 0, y: sy, z: 0 }
  } else {
    coreDist = dz
    normal = { x: 0, y: 0, z: sz }
  }
  const sd = coreDist - bevel
  return {
    signedDistance: sd,
    normal,
    closest: sub3(q, scale3(normal, sd)),
  }
}

function combinePlanarAndSlab(
  q: Vec3,
  sd2d: number,
  nx2: number,
  ny2: number,
  zMin: number,
  zMax: number,
): SurfaceSample3D {
  const zMid = 0.5 * (zMin + zMax)
  const sz = q.z >= zMid ? 1 : -1
  const dz = q.z >= zMid ? q.z - zMax : zMin - q.z

  if (sd2d > 0 && dz > 0) {
    const d = Math.hypot(sd2d, dz)
    const normal = {
      x: (nx2 * sd2d) / d,
      y: (ny2 * sd2d) / d,
      z: (sz * dz) / d,
    }
    return {
      signedDistance: d,
      normal,
      closest: sub3(q, scale3(normal, d)),
    }
  }
  if (sd2d > 0) {
    const normal = { x: nx2, y: ny2, z: 0 }
    return {
      signedDistance: sd2d,
      normal,
      closest: sub3(q, scale3(normal, sd2d)),
    }
  }
  if (dz > 0) {
    const normal = { x: 0, y: 0, z: sz }
    return {
      signedDistance: dz,
      normal,
      closest: sub3(q, scale3(normal, dz)),
    }
  }
  // Inside both 2D footprint and Z slab
  if (sd2d > dz) {
    const normal = { x: nx2, y: ny2, z: 0 }
    return {
      signedDistance: sd2d,
      normal,
      closest: sub3(q, scale3(normal, sd2d)),
    }
  }
  const normal = { x: 0, y: 0, z: sz }
  return {
    signedDistance: dz,
    normal,
    closest: sub3(q, scale3(normal, dz)),
  }
}

function sampleCylinderLocal(q: Vec3, geom: CylinderGeometry3D): SurfaceSample3D {
  const r0 = Math.max(1e-4, geom.radiusBottom)
  const r1 = Math.max(1e-4, geom.radiusTop ?? geom.radiusBottom)
  const zMin = Math.min(geom.zMin, geom.zMax)
  const zMax = Math.max(geom.zMin, geom.zMax)
  const rho = Math.hypot(q.x, q.y)
  const rx = rho > 1e-12 ? q.x / rho : 1
  const ry = rho > 1e-12 ? q.y / rho : 0

  if (Math.abs(r0 - r1) < 1e-6) {
    return combinePlanarAndSlab(q, rho - r0, rx, ry, zMin, zMax)
  }

  // Exact cone frustum in 2D (rho >= 0, z)
  const h = Math.max(1e-4, zMax - zMin)
  const tLinear = clampScalar((q.z - zMin) / h, 0, 1)
  const rAtZ = r0 + (r1 - r0) * tLinear
  const inside = q.z >= zMin && q.z <= zMax && rho <= rAtZ

  // Closest point on slanted mantle segment (r0, zMin) -> (r1, zMax)
  const dr = r1 - r0
  const segLen2 = dr * dr + h * h
  const tm = clampScalar(((rho - r0) * dr + (q.z - zMin) * h) / segLen2, 0, 1)
  const mr = r0 + dr * tm
  const mz = zMin + h * tm
  const dMantle = Math.hypot(rho - mr, q.z - mz)
  const mantleLen = Math.sqrt(segLen2)
  const mOutR = h / mantleLen
  const mOutZ = -dr / mantleLen

  // Bottom cap (0..r0 at zMin) & top cap (0..r1 at zMax)
  const br = Math.min(rho, r0)
  const dBot = Math.hypot(rho - br, q.z - zMin)
  const tr = Math.min(rho, r1)
  const dTop = Math.hypot(rho - tr, q.z - zMax)

  let bestDist = dMantle
  let cr = mr,
    cz = mz
  let nr = mOutR,
    nz = mOutZ

  if (dBot < bestDist) {
    bestDist = dBot
    cr = br
    cz = zMin
    if (inside || rho <= r0) {
      nr = 0
      nz = -1
    } else {
      nr = (rho - br) / (dBot || 1)
      nz = (q.z - zMin) / (dBot || 1)
    }
  }
  if (dTop < bestDist) {
    bestDist = dTop
    cr = tr
    cz = zMax
    if (inside || rho <= r1) {
      nr = 0
      nz = 1
    } else {
      nr = (rho - tr) / (dTop || 1)
      nz = (q.z - zMax) / (dTop || 1)
    }
  }

  if (!inside && bestDist === dMantle && dMantle > 1e-9) {
    nr = (rho - mr) / dMantle
    nz = (q.z - mz) / dMantle
  }

  const sd = inside ? -bestDist : bestDist
  const normal = norm3({ x: rx * nr, y: ry * nr, z: nz })
  return {
    signedDistance: sd,
    normal,
    closest: { x: rx * cr, y: ry * cr, z: cz },
  }
}

function sampleExtrudedPolygonLocal(q: Vec3, geom: ExtrudedPolygonGeometry3D): SurfaceSample3D {
  const poly = getCompiledPolygon(geom)
  const n = poly.ccw.length
  if (n < 3) {
    return { signedDistance: Infinity, normal: { x: 0, y: 0, z: 1 }, closest: { ...q } }
  }
  let bestD2 = Infinity
  let bestNx = 1,
    bestNy = 0
  for (let i = 0; i < n; i++) {
    const a = poly.ccw[i]
    const dir = poly.edgeDir[i]
    const len = poly.edgeLen[i]
    const t = clampScalar((q.x - a.x) * dir.x + (q.y - a.y) * dir.y, 0, len)
    const cx = a.x + dir.x * t
    const cy = a.y + dir.y * t
    const dx = q.x - cx
    const dy = q.y - cy
    const d2 = dx * dx + dy * dy
    if (d2 < bestD2) {
      bestD2 = d2
      const d = Math.sqrt(d2)
      if (d > 1e-9) {
        bestNx = dx / d
        bestNy = dy / d
      } else {
        bestNx = poly.edgeOutNormal[i].x
        bestNy = poly.edgeOutNormal[i].y
      }
    }
  }
  const inside2d = pointInPolygon2D(q.x, q.y, poly.ccw)
  const dist2d = Math.sqrt(bestD2)
  if (inside2d) {
    bestNx = -bestNx
    bestNy = -bestNy
  }
  const sd2d = inside2d ? -dist2d : dist2d
  const zMin = Math.min(geom.zMin, geom.zMax)
  const zMax = Math.max(geom.zMin, geom.zMax)
  return combinePlanarAndSlab(q, sd2d, bestNx, bestNy, zMin, zMax)
}

function sampleTaperedCapsuleSegment(
  q: Vec3,
  a: Vec3,
  b: Vec3,
  rA: number,
  rB: number,
): SurfaceSample3D {
  const ab = sub3(b, a)
  const len2 = lenSq3(ab)
  if (len2 < 1e-10) {
    const d = dist3(q, a)
    const n = d > 1e-12 ? scale3(sub3(q, a), 1 / d) : { x: 0, y: 0, z: 1 }
    const sd = d - rA
    return { signedDistance: sd, normal: n, closest: add3(a, scale3(n, rA)) }
  }
  const len = Math.sqrt(len2)
  const aq = sub3(q, a)
  let t = dot3(aq, ab) / len2
  if (Math.abs(rA - rB) > 1e-6) {
    const perp = len3(sub3(aq, scale3(ab, t)))
    t -= (perp * (rA - rB)) / len2
  }
  t = clampScalar(t, 0, 1)
  const center = add3(a, scale3(ab, t))
  const r = rA + (rB - rA) * t
  const diff = sub3(q, center)
  const d = len3(diff)
  const normal =
    d > 1e-12
      ? scale3(diff, 1 / d)
      : norm3(cross3(ab, Math.abs(ab.z) < 0.9 * len ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }))
  const sd = d - r
  return {
    signedDistance: sd,
    normal,
    closest: add3(center, scale3(normal, r)),
  }
}

function sampleTubePathLocal(q: Vec3, geom: TubePathGeometry3D): SurfaceSample3D {
  const pts = geom.points
  if (pts.length === 0) {
    return { signedDistance: Infinity, normal: { x: 0, y: 0, z: 1 }, closest: { ...q } }
  }
  if (pts.length === 1) {
    const r = geom.radii?.[0] ?? geom.radius
    return sampleTaperedCapsuleSegment(q, pts[0], pts[0], r, r)
  }
  let best: SurfaceSample3D | null = null
  const segCount = geom.closed ? pts.length : pts.length - 1
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % pts.length
    const rA = geom.radii?.[i] ?? geom.radius
    const rB = geom.radii?.[j] ?? geom.radius
    const s = sampleTaperedCapsuleSegment(q, pts[i], pts[j], rA, rB)
    if (!best || s.signedDistance < best.signedDistance) {
      best = s
    }
  }
  return best!
}

function sampleRibbonSurfaceLocal(q: Vec3, geom: RibbonSurfaceGeometry3D): SurfaceSample3D {
  const cache = getCompiledRibbon(geom)
  if (cache.patches.length === 0) {
    return { signedDistance: Infinity, normal: { x: 0, y: 0, z: 1 }, closest: { ...q } }
  }
  const halfThick = Math.max(0.25, geom.thickness * 0.5)
  const wallH = geom.sideWallHeight ?? 0
  const wallR = geom.sideWallRadius ?? 2
  let best: SurfaceSample3D | null = null

  for (const p of cache.patches) {
    // Broad check against expanded patch AABB when we already have a close hit
    if (best) {
      const m = Math.max(0, best.signedDistance) + 4
      const box = p.localAABB
      if (
        q.x < box.minX - m ||
        q.x > box.maxX + m ||
        q.y < box.minY - m ||
        q.y > box.maxY + m ||
        q.z < box.minZ - m ||
        q.z > box.maxZ + m
      ) {
        continue
      }
    }

    // Signed longitudinal coordinates between cut plane A and cut plane B
    const uA = dot3(sub3(q, p.a.pos), p.fwdA)
    const uB = dot3(sub3(p.b.pos, q), p.fwdB)
    let t: number
    let dLong = 0
    if (uA >= 0 && uB >= 0 && uA + uB > 1e-5) {
      t = uA / (uA + uB)
    } else {
      t = clampScalar(dot3(sub3(q, p.a.pos), sub3(p.b.pos, p.a.pos)) / (p.spanLen * p.spanLen), 0, 1)
      dLong = t <= 0 ? Math.max(0, -uA) : Math.max(0, -uB)
    }

    const pos = lerp3(p.a.pos, p.b.pos, t)
    const right = norm3(lerp3(p.a.right, p.b.right, t), p.a.right)
    // Slope-accurate surface normal accounting for vertical climb/drop along span
    const spanVec = sub3(p.b.pos, p.a.pos)
    const upInterp = norm3(lerp3(p.a.up, p.b.up, t), p.a.up)
    const surfUp = norm3(cross3(right, spanVec), upInterp)
    const up = dot3(surfUp, upInterp) >= 0 ? surfUp : scale3(surfUp, -1)

    const halfW = 0.25 * (p.a.width * (1 - t) + p.b.width * t) * 2
    // Mid-plane of physical slab sits at pos - up * halfThick so top surface is exactly at pos!
    const midCenter = add3(pos, scale3(up, -halfThick))
    const rel = sub3(q, midCenter)
    const across = dot3(rel, right)
    const normalCoord = dot3(rel, up)

    const dAcross = Math.abs(across) - halfW
    const dThick = Math.abs(normalCoord) - halfThick

    let slabSample: SurfaceSample3D
    if (dAcross <= 0 && dThick <= 0 && dLong <= 0) {
      // Inside slab
      if (dThick >= dAcross) {
        const signUp = normalCoord >= 0 ? 1 : -1
        const n = scale3(up, signUp)
        slabSample = {
          signedDistance: dThick,
          normal: n,
          closest: sub3(q, scale3(n, dThick)),
        }
      } else {
        const signR = across >= 0 ? 1 : -1
        const n = scale3(right, signR)
        slabSample = {
          signedDistance: dAcross,
          normal: n,
          closest: sub3(q, scale3(n, dAcross)),
        }
      }
    } else if (dLong <= 0) {
      // Within cut-plane wedge [A..B]: measure purely in the cross-section plane (right, up)
      // so curved turns and helixes never suffer chord-facet bumps!
      const overAcross = across - clampScalar(across, -halfW, halfW)
      const overNormal = normalCoord - clampScalar(normalCoord, -halfThick, halfThick)
      const diff = add3(scale3(right, overAcross), scale3(up, overNormal))
      const d = len3(diff)
      const n = d > 1e-12 ? scale3(diff, 1 / d) : up
      slabSample = {
        signedDistance: d,
        normal: n,
        closest: sub3(q, diff),
      }
    } else {
      const clampedAcross = clampScalar(across, -halfW, halfW)
      const clampedNormal = clampScalar(normalCoord, -halfThick, halfThick)
      const closestOnSlab = add3(
        midCenter,
        add3(scale3(right, clampedAcross), scale3(up, clampedNormal)),
      )
      const diff = sub3(q, closestOnSlab)
      const d = len3(diff)
      const n = d > 1e-12 ? scale3(diff, 1 / d) : up
      slabSample = {
        signedDistance: d,
        normal: n,
        closest: closestOnSlab,
      }
    }

    if (!best || slabSample.signedDistance < best.signedDistance) {
      best = slabSample
    }

    // Optional raised 3D side rails/curbs along left and right edges:
    // Exact continuous 2D cross-section rounded curb wall SDF in (across, normalCoord)
    // spanning normalCoord in [0, halfThick + wallH] at across = ±halfW (zero vertical tube ripples!)
    if (wallH > 0) {
      const topSpineN = halfThick + wallH
      const clampedSpineN = clampScalar(normalCoord, 0, topSpineN)
      const dN = normalCoord - clampedSpineN

      for (const sideSign of [-1, 1] as const) {
        const curbAcross = sideSign * halfW
        const dA = across - curbAcross
        let curbSample: SurfaceSample3D
        if (dLong <= 0) {
          const distToSpine = Math.hypot(dA, dN)
          const n =
            distToSpine > 1e-9
              ? scale3(add3(scale3(right, dA), scale3(up, dN)), 1 / distToSpine)
              : scale3(right, -sideSign)
          const sd = distToSpine - wallR
          curbSample = {
            signedDistance: sd,
            normal: n,
            closest: sub3(q, scale3(n, sd)),
          }
        } else {
          const spinePt = add3(
            midCenter,
            add3(scale3(right, curbAcross), scale3(up, clampedSpineN)),
          )
          const diff = sub3(q, spinePt)
          const distToSpine = len3(diff)
          const n = distToSpine > 1e-9 ? scale3(diff, 1 / distToSpine) : scale3(right, -sideSign)
          const sd = distToSpine - wallR
          curbSample = {
            signedDistance: sd,
            normal: n,
            closest: add3(spinePt, scale3(n, wallR)),
          }
        }
        if (curbSample.signedDistance < best.signedDistance) {
          best = curbSample
        }
      }
    }
  }

  return best!
}

export function isSolidGeometry3D(geom: Geometry3D): boolean {
  return (
    geom.kind === 'box' ||
    geom.kind === 'extrudedPolygon' ||
    geom.kind === 'cylinder' ||
    geom.kind === 'tubePath' ||
    geom.kind === 'ribbonSurface' ||
    geom.kind === 'sphere'
  )
}

export function sampleGeometryLocal3D(q: Vec3, geom: Geometry3D): SurfaceSample3D | null {
  switch (geom.kind) {
    case 'box':
      return sampleBoxLocal(q, geom)
    case 'cylinder':
      return sampleCylinderLocal(q, geom)
    case 'extrudedPolygon':
      return sampleExtrudedPolygonLocal(q, geom)
    case 'tubePath':
      return sampleTubePathLocal(q, geom)
    case 'ribbonSurface':
      return sampleRibbonSurfaceLocal(q, geom)
    case 'sphere': {
      const d = len3(q)
      const n = d > 1e-12 ? scale3(q, 1 / d) : { x: 0, y: 0, z: 1 }
      return {
        signedDistance: d - geom.radius,
        normal: n,
        closest: scale3(n, geom.radius),
      }
    }
    default:
      return null
  }
}

function computeLocalAABB(geom: Geometry3D): AABB3D {
  switch (geom.kind) {
    case 'box': {
      const { x, y, z } = geom.halfExtents
      return { minX: -x, minY: -y, minZ: -z, maxX: x, maxY: y, maxZ: z }
    }
    case 'cylinder': {
      const r = Math.max(geom.radiusBottom, geom.radiusTop ?? geom.radiusBottom)
      const zMin = Math.min(geom.zMin, geom.zMax)
      const zMax = Math.max(geom.zMin, geom.zMax)
      return { minX: -r, minY: -r, minZ: zMin, maxX: r, maxY: r, maxZ: zMax }
    }
    case 'extrudedPolygon': {
      const c = getCompiledPolygon(geom)
      const zMin = Math.min(geom.zMin, geom.zMax)
      const zMax = Math.max(geom.zMin, geom.zMax)
      return { minX: c.minX, minY: c.minY, minZ: zMin, maxX: c.maxX, maxY: c.maxY, maxZ: zMax }
    }
    case 'tubePath': {
      if (geom.points.length === 0) {
        return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }
      }
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity
      for (let i = 0; i < geom.points.length; i++) {
        const p = geom.points[i]
        const r = geom.radii?.[i] ?? geom.radius
        minX = Math.min(minX, p.x - r)
        minY = Math.min(minY, p.y - r)
        minZ = Math.min(minZ, p.z - r)
        maxX = Math.max(maxX, p.x + r)
        maxY = Math.max(maxY, p.y + r)
        maxZ = Math.max(maxZ, p.z + r)
      }
      return { minX, minY, minZ, maxX, maxY, maxZ }
    }
    case 'ribbonSurface':
      return { ...getCompiledRibbon(geom).localAABB }
    case 'sphere': {
      const r = geom.radius
      return { minX: -r, minY: -r, minZ: -r, maxX: r, maxY: r, maxZ: r }
    }
    case 'decal': {
      const hw = geom.width * 0.5
      const hh = geom.height * 0.5
      return { minX: -hw, minY: -hh, minZ: -0.5, maxX: hw, maxY: hh, maxZ: 0.5 }
    }
    case 'light': {
      const r = Math.max(geom.radius, (geom.length ?? 0) * 0.5)
      return { minX: -r, minY: -r, minZ: -1, maxX: r, maxY: r, maxZ: 1 }
    }
    case 'empty':
      return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }
  }
}

// ─── Scene Graph: Object3D & World3D ─────────────────────────────────────────

export type ObjectMobility3D = 'static' | 'kinematic' | 'dynamic'

export interface Object3DInit {
  id?: string
  name?: string
  tags?: readonly string[]
  position?: Vec3
  rotation?: Quat
  geometry?: Geometry3D
  material?: Material3D
  surface?: SurfaceMaterial3D
  mobility?: ObjectMobility3D
  /** Static surface compilation role: 'union' (default), 'subtract' (CSG cutout), or 'distinct' */
  csg?: CSGOperation3D
  /** Static welding group name (default 'default'); only static objects in the same group fuzzy-weld */
  surfaceGroup?: string
  collidable?: boolean
  isTrigger?: boolean
  visible?: boolean
  clipMinZ?: number
  parent?: Object3D
  userData?: Record<string, unknown>
}

let nextObjectNumericId = 1

export class Object3D {
  readonly id: string
  name: string
  readonly tags: Set<string>
  geometry: Geometry3D
  material: Material3D
  surface: SurfaceMaterial3D
  mobility: ObjectMobility3D
  csg: CSGOperation3D
  surfaceGroup: string
  collidable: boolean
  isTrigger: boolean
  visible: boolean
  /** Optional world Z plane below which visual geometry is clipped (e.g. z=0 floor slot) */
  clipMinZ?: number
  userData: Record<string, unknown>

  parent: Object3D | null = null
  readonly children: Object3D[] = []

  private _localPos: Vec3
  private _localRot: Quat
  private _worldPos: Vec3 = { x: 0, y: 0, z: 0 }
  private _worldRot: Quat = { x: 0, y: 0, z: 0, w: 1 }
  private _worldInvRot: Quat = { x: 0, y: 0, z: 0, w: 1 }
  private _worldDirty = true
  private _aabbDirty = true
  private _localAABB: AABB3D
  private _worldAABB: AABB3D = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }

  /** Incremented whenever static layout needs re-indexing */
  worldRef: World3D | null = null

  constructor(init: Object3DInit = {}) {
    this.id = init.id ?? `obj3d_${nextObjectNumericId++}`
    this.name = init.name ?? this.id
    this.tags = new Set(init.tags ?? [])
    this.geometry = init.geometry ?? { kind: 'empty' }
    this.material = init.material ?? { kind: 'metal', color: '#8ca0b8' }
    this.surface = resolvePhysicalMaterial3D(init.surface, this.material.kind)
    this.mobility = init.mobility ?? 'static'
    this.csg = init.csg ?? 'union'
    this.surfaceGroup = init.surfaceGroup ?? 'default'
    this.isTrigger = init.isTrigger ?? false
    this.collidable =
      init.collidable ?? (!this.isTrigger && this.csg !== 'subtract' && isSolidGeometry3D(this.geometry))
    this.visible = init.visible ?? this.material.kind !== 'invisible'
    this.clipMinZ = init.clipMinZ
    this.userData = init.userData ? { ...init.userData } : {}

    this._localPos = init.position ? { ...init.position } : { x: 0, y: 0, z: 0 }
    this._localRot = init.rotation ? quatNormalize(init.rotation) : quatIdentity()
    this._localAABB = computeLocalAABB(this.geometry)

    if (init.parent) {
      init.parent.addChild(this)
    }
  }

  get localPosition(): Readonly<Vec3> {
    return this._localPos
  }

  get localRotation(): Readonly<Quat> {
    return this._localRot
  }

  get worldPosition(): Readonly<Vec3> {
    this.syncWorldTransform()
    return this._worldPos
  }

  get worldRotation(): Readonly<Quat> {
    this.syncWorldTransform()
    return this._worldRot
  }

  setPosition(x: number, y: number, z: number): this {
    this._localPos.x = x
    this._localPos.y = y
    this._localPos.z = z
    this.markTransformDirty()
    return this
  }

  setPositionVec(p: Vec3): this {
    return this.setPosition(p.x, p.y, p.z)
  }

  setRotation(q: Quat): this {
    const n = quatNormalize(q)
    this._localRot.x = n.x
    this._localRot.y = n.y
    this._localRot.z = n.z
    this._localRot.w = n.w
    this.markTransformDirty()
    return this
  }

  setAxisAngle(axis: Vec3, angleRad: number): this {
    return this.setRotation(quatFromAxisAngle(axis, angleRad))
  }

  setGeometry(geometry: Geometry3D): this {
    this.geometry = geometry
    this._localAABB = computeLocalAABB(geometry)
    this._aabbDirty = true
    if (this.mobility === 'static') this.worldRef?.notifyStaticChanged()
    return this
  }

  addChild(child: Object3D): this {
    if (child.parent === this) return this
    if (child.parent) child.parent.removeChild(child)
    child.parent = this
    this.children.push(child)
    child.markTransformDirty()
    if (this.worldRef && child.worldRef !== this.worldRef) {
      this.worldRef.registerSubtree(child)
    }
    return this
  }

  removeChild(child: Object3D): this {
    const idx = this.children.indexOf(child)
    if (idx >= 0) {
      this.children.splice(idx, 1)
      child.parent = null
      child.markTransformDirty()
    }
    return this
  }

  private markTransformDirty(): void {
    this._worldDirty = true
    this._aabbDirty = true
    if (this.mobility === 'static') this.worldRef?.notifyStaticChanged()
    for (const c of this.children) {
      c.markTransformDirty()
    }
  }

  syncWorldTransform(): void {
    if (!this._worldDirty) return
    if (this.parent) {
      this.parent.syncWorldTransform()
      const pr = this.parent._worldRot
      const pp = this.parent._worldPos
      const rotatedOffset = quatRotateVec3(pr, this._localPos)
      this._worldPos.x = pp.x + rotatedOffset.x
      this._worldPos.y = pp.y + rotatedOffset.y
      this._worldPos.z = pp.z + rotatedOffset.z
      const wr = quatNormalize(quatMultiply(pr, this._localRot))
      this._worldRot = wr
      this._worldInvRot = quatConjugate(wr)
    } else {
      this._worldPos.x = this._localPos.x
      this._worldPos.y = this._localPos.y
      this._worldPos.z = this._localPos.z
      this._worldRot = { ...this._localRot }
      this._worldInvRot = quatConjugate(this._localRot)
    }
    this._worldDirty = false
  }

  pointToWorld(localPoint: Vec3): Vec3 {
    this.syncWorldTransform()
    const r = quatRotateVec3(this._worldRot, localPoint)
    return {
      x: this._worldPos.x + r.x,
      y: this._worldPos.y + r.y,
      z: this._worldPos.z + r.z,
    }
  }

  pointToLocal(worldPoint: Vec3): Vec3 {
    this.syncWorldTransform()
    return quatRotateVec3(this._worldInvRot, {
      x: worldPoint.x - this._worldPos.x,
      y: worldPoint.y - this._worldPos.y,
      z: worldPoint.z - this._worldPos.z,
    })
  }

  dirToWorld(localDir: Vec3): Vec3 {
    this.syncWorldTransform()
    return quatRotateVec3(this._worldRot, localDir)
  }

  dirToLocal(worldDir: Vec3): Vec3 {
    this.syncWorldTransform()
    return quatRotateVec3(this._worldInvRot, worldDir)
  }

  getWorldAABB(): Readonly<AABB3D> {
    this.syncWorldTransform()
    if (!this._aabbDirty) return this._worldAABB
    const b = this._localAABB
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity
    const xs = [b.minX, b.maxX]
    const ys = [b.minY, b.maxY]
    const zs = [b.minZ, b.maxZ]
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          const wp = this.pointToWorld({ x: xs[ix], y: ys[iy], z: zs[iz] })
          if (wp.x < minX) minX = wp.x
          if (wp.y < minY) minY = wp.y
          if (wp.z < minZ) minZ = wp.z
          if (wp.x > maxX) maxX = wp.x
          if (wp.y > maxY) maxY = wp.y
          if (wp.z > maxZ) maxZ = wp.z
        }
      }
    }
    this._worldAABB = { minX, minY, minZ, maxX, maxY, maxZ }
    this._aabbDirty = false
    return this._worldAABB
  }

  /** Exact 3D signed-distance and outward surface normal at a world-space point */
  sampleSurface3D(worldPoint: Vec3): SurfaceSample3D | null {
    const local = this.pointToLocal(worldPoint)
    const sample = sampleGeometryLocal3D(local, this.geometry)
    if (!sample) return null
    return {
      signedDistance: sample.signedDistance,
      normal: this.dirToWorld(sample.normal),
      closest: this.pointToWorld(sample.closest),
    }
  }

  containsPoint3D(worldPoint: Vec3, tolerance = 0): boolean {
    const aabb = this.getWorldAABB()
    if (
      worldPoint.x < aabb.minX - tolerance ||
      worldPoint.x > aabb.maxX + tolerance ||
      worldPoint.y < aabb.minY - tolerance ||
      worldPoint.y > aabb.maxY + tolerance ||
      worldPoint.z < aabb.minZ - tolerance ||
      worldPoint.z > aabb.maxZ + tolerance
    ) {
      return false
    }
    const s = this.sampleSurface3D(worldPoint)
    return s !== null && s.signedDistance <= tolerance
  }
}

// ─── Spatial Queries: Raycast, Sphere Sweep, Volume Overlap ──────────────────

export interface RaycastHit3D {
  object: Object3D
  distance: number
  point: Vec3
  normal: Vec3
}

export interface SphereSweepHit3D {
  object: Object3D
  /** Normalized fraction in [0..1] along the swept segment */
  t: number
  /** Sphere center at first contact */
  center: Vec3
  /** Contact point on the hit object */
  point: Vec3
  /** Outward surface normal at contact */
  normal: Vec3
  /** Minimum surface gap observed when no collision occurred, or penetration <= 0 */
  clearance: number
}

export interface OverlapPair3D {
  objectA: Object3D
  objectB: Object3D
  /** Estimated penetration depth (> 0) in millimetres */
  penetration: number
  /** World point of deepest detected penetration */
  point: Vec3
  /** Separation normal from B toward A */
  normal: Vec3
}

export interface OverlapQueryOptions3D {
  /** Minimum penetration depth in mm to report (default 0.35 mm, ignoring flush touching faces) */
  tolerance?: number
  /** Optional predicate to skip intentional compound/joint sibling pairs */
  ignorePair?: (a: Object3D, b: Object3D) => boolean
  /** Include trigger volumes in overlap search (default false — solid colliders only) */
  includeTriggers?: boolean
}

function rayIntersectsAABB(
  origin: Vec3,
  invDir: Vec3,
  box: AABB3D,
  maxDist: number,
  inflate = 0,
): number | null {
  const t1 = (box.minX - inflate - origin.x) * invDir.x
  const t2 = (box.maxX + inflate - origin.x) * invDir.x
  const t3 = (box.minY - inflate - origin.y) * invDir.y
  const t4 = (box.maxY + inflate - origin.y) * invDir.y
  const t5 = (box.minZ - inflate - origin.z) * invDir.z
  const t6 = (box.maxZ + inflate - origin.z) * invDir.z

  const tMin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6), 0)
  const tMax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6), maxDist)
  return tMax >= tMin ? tMin : null
}

/** Generate representative surface sample points in local space for solid-vs-solid 3D overlap checks */
function collectSurfaceWitnessPoints(obj: Object3D): Vec3[] {
  const g = obj.geometry
  const localPts: Vec3[] = []
  switch (g.kind) {
    case 'box': {
      const { x: hx, y: hy, z: hz } = g.halfExtents
      const vals = [-1, 0, 1]
      for (const sx of vals) {
        for (const sy of vals) {
          for (const sz of vals) {
            if (sx === 0 && sy === 0 && sz === 0) continue
            localPts.push({ x: sx * hx, y: sy * hy, z: sz * hz })
          }
        }
      }
      break
    }
    case 'cylinder': {
      const r0 = g.radiusBottom
      const r1 = g.radiusTop ?? g.radiusBottom
      const zMin = Math.min(g.zMin, g.zMax)
      const zMax = Math.max(g.zMin, g.zMax)
      const zMid = 0.5 * (zMin + zMax)
      const rMid = 0.5 * (r0 + r1)
      localPts.push({ x: 0, y: 0, z: zMin }, { x: 0, y: 0, z: zMax }, { x: 0, y: 0, z: zMid })
      for (let k = 0; k < 12; k++) {
        const th = (k * Math.PI * 2) / 12
        const c = Math.cos(th),
          s = Math.sin(th)
        localPts.push(
          { x: c * r0, y: s * r0, z: zMin },
          { x: c * rMid, y: s * rMid, z: zMid },
          { x: c * r1, y: s * r1, z: zMax },
        )
      }
      break
    }
    case 'extrudedPolygon': {
      const poly = getCompiledPolygon(g)
      const zMin = Math.min(g.zMin, g.zMax)
      const zMax = Math.max(g.zMin, g.zMax)
      const zs = [zMin, 0.5 * (zMin + zMax), zMax]
      for (let i = 0; i < poly.ccw.length; i++) {
        const a = poly.ccw[i]
        const b = poly.ccw[(i + 1) % poly.ccw.length]
        const steps = Math.max(1, Math.ceil(poly.edgeLen[i] / 14))
        for (let s = 0; s < steps; s++) {
          const t = s / steps
          const px = a.x + (b.x - a.x) * t
          const py = a.y + (b.y - a.y) * t
          for (const z of zs) localPts.push({ x: px, y: py, z })
        }
      }
      for (const tri of poly.triangles) {
        const cx = (tri[0].x + tri[1].x + tri[2].x) / 3
        const cy = (tri[0].y + tri[1].y + tri[2].y) / 3
        localPts.push({ x: cx, y: cy, z: zMin }, { x: cx, y: cy, z: zMax })
      }
      break
    }
    case 'tubePath': {
      const pts = g.points
      if (pts.length === 0) break
      const segCount = g.closed ? pts.length : Math.max(1, pts.length - 1)
      for (let i = 0; i < segCount; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        const rA = g.radii?.[i] ?? g.radius
        const rB = g.radii?.[(i + 1) % pts.length] ?? g.radius
        const segLen = dist3(a, b)
        const minR = Math.max(1.5, Math.min(rA, rB))
        const steps = Math.max(2, Math.ceil(segLen / Math.min(10, minR * 1.6)))
        const tangent = norm3(sub3(b, a), { x: 1, y: 0, z: 0 })
        const perp1 = norm3(
          cross3(tangent, Math.abs(tangent.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }),
        )
        const perp2 = cross3(tangent, perp1)
        for (let s = 0; s <= steps; s++) {
          const t = s / steps
          const c = lerp3(a, b, t)
          const r = rA + (rB - rA) * t
          localPts.push(
            c,
            add3(c, scale3(perp1, r)),
            add3(c, scale3(perp1, -r)),
            add3(c, scale3(perp2, r)),
            add3(c, scale3(perp2, -r)),
          )
        }
      }
      break
    }
    case 'ribbonSurface': {
      const cache = getCompiledRibbon(g)
      const thick = Math.max(0.5, g.thickness)
      const wallH = g.sideWallHeight ?? 0
      for (const p of cache.patches) {
        for (const u of [0, 0.5, 1]) {
          const pos = lerp3(p.a.pos, p.b.pos, u)
          const right = norm3(lerp3(p.a.right, p.b.right, u), p.a.right)
          const up = norm3(lerp3(p.a.up, p.b.up, u), p.a.up)
          const hw = 0.5 * (p.a.width * (1 - u) + p.b.width * u)
          for (const v of [-1, -0.5, 0, 0.5, 1]) {
            const topPt = add3(pos, scale3(right, v * hw))
            localPts.push(topPt, add3(topPt, scale3(up, -thick)))
          }
          if (wallH > 0) {
            localPts.push(
              add3(add3(pos, scale3(right, -hw)), scale3(up, wallH)),
              add3(add3(pos, scale3(right, hw)), scale3(up, wallH)),
            )
          }
        }
      }
      break
    }
    case 'sphere': {
      const r = g.radius
      localPts.push({ x: 0, y: 0, z: 0 })
      const dirs = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0.707, 0.707, 0],
        [-0.707, 0.707, 0],
        [0.707, -0.707, 0],
        [-0.707, -0.707, 0],
      ]
      for (const [dx, dy, dz] of dirs) {
        localPts.push({ x: dx * r, y: dy * r, z: dz * r })
      }
      break
    }
    default:
      break
  }
  return localPts.map((p) => obj.pointToWorld(p))
}

export interface World3DOptions {
  width?: number
  length?: number
  height?: number
  backgroundColor?: string
  surfaceCompileOptions?: SurfaceCompileOptions3D
}

export class World3D {
  readonly width: number
  readonly length: number
  readonly height: number
  backgroundColor: string
  surfaceCompileOptions: SurfaceCompileOptions3D

  private readonly _objects = new Map<string, Object3D>()
  private _objectList: Object3D[] = []
  private _listDirty = false
  private _staticRevision = 1
  private _compiledSurface: CompiledStaticSurface3D | null = null
  private _compiledRevision = -1

  constructor(options: World3DOptions = {}) {
    this.width = options.width ?? 600
    this.length = options.length ?? 1120
    this.height = options.height ?? 300
    this.backgroundColor = options.backgroundColor ?? '#08111e'
    this.surfaceCompileOptions = options.surfaceCompileOptions ? { ...options.surfaceCompileOptions } : {}
  }

  get staticRevision(): number {
    return this._staticRevision
  }

  notifyStaticChanged(): void {
    this._staticRevision++
  }

  /**
   * Explicitly compiles (or recompiles with updated options) all disjoint static
   * union & subtract surfaces into a single welded, hard-angle-smoothed game surface.
   */
  compileSurface(options?: SurfaceCompileOptions3D): CompiledStaticSurface3D {
    if (options) {
      this.surfaceCompileOptions = { ...this.surfaceCompileOptions, ...options }
    }
    this._compiledSurface = compileStaticSurface3D(
      this.objects(),
      { width: this.width, length: this.length },
      this.surfaceCompileOptions,
    )
    this._compiledRevision = this._staticRevision
    return this._compiledSurface
  }

  /**
   * Returns the up-to-date compiled static 3D surface, compiling lazily whenever
   * static objects were added, removed, or transformed.
   */
  getCompiledSurface(): CompiledStaticSurface3D {
    if (!this._compiledSurface || this._compiledRevision !== this._staticRevision) {
      return this.compileSurface()
    }
    return this._compiledSurface
  }

  add(obj: Object3D): Object3D {
    this.registerSubtree(obj)
    if (obj.mobility === 'static') this._staticRevision++
    return obj
  }

  spawn(init: Object3DInit): Object3D {
    const obj = new Object3D(init)
    return this.add(obj)
  }

  registerSubtree(obj: Object3D): void {
    if (!this._objects.has(obj.id)) {
      this._objects.set(obj.id, obj)
      obj.worldRef = this
      this._listDirty = true
    }
    for (const child of obj.children) {
      this.registerSubtree(child)
    }
  }

  remove(objOrId: Object3D | string): boolean {
    const id = typeof objOrId === 'string' ? objOrId : objOrId.id
    const obj = this._objects.get(id)
    if (!obj) return false
    for (const child of [...obj.children]) {
      this.remove(child)
    }
    if (obj.parent) obj.parent.removeChild(obj)
    obj.worldRef = null
    this._objects.delete(id)
    this._listDirty = true
    if (obj.mobility === 'static') this._staticRevision++
    return true
  }

  get(id: string): Object3D | undefined {
    return this._objects.get(id)
  }

  objects(): readonly Object3D[] {
    if (this._listDirty) {
      this._objectList = Array.from(this._objects.values())
      this._listDirty = false
    }
    return this._objectList
  }

  findByTag(tag: string): Object3D[] {
    return this.objects().filter((o) => o.tags.has(tag))
  }

  /**
   * Exact 3D sphere-march raycast against the compiled static 3D surface (respecting
   * CSG subtractions, fuzzy welds, and filleted creases) plus non-compiled dynamic colliders.
   */
  raycast3D(
    origin: Vec3,
    direction: Vec3,
    maxDistance = 2000,
    filter?: (obj: Object3D) => boolean,
  ): RaycastHit3D | null {
    const dir = norm3(direction)
    const invDir = {
      x: Math.abs(dir.x) > 1e-12 ? 1 / dir.x : 1e12,
      y: Math.abs(dir.y) > 1e-12 ? 1 / dir.y : 1e12,
      z: Math.abs(dir.z) > 1e-12 ? 1 / dir.z : 1e12,
    }

    const compiled = this.getCompiledSurface()
    let bestDist = maxDistance
    let bestHit: RaycastHit3D | null = null

    // 1. March against compiled static surface first
    if (!compiled.isEmpty) {
      let t = 0
      for (let step = 0; step < 128 && t <= bestDist; step++) {
        const p = add3(origin, scale3(dir, t))
        const s = compiled.sample3D(p, 48)
        if (!s) break
        if (s.signedDistance <= 0.05) {
          if (!filter || filter(s.sourceObject)) {
            bestDist = t
            bestHit = {
              object: s.sourceObject,
              distance: t,
              point: s.closest,
              normal: s.normal,
            }
          }
          break
        }
        t += Math.max(0.25, s.signedDistance * 0.9)
      }
    }

    // 2. Test standalone 'distinct' static objects + kinematic/dynamic colliders
    const candidates: { obj: Object3D; tNear: number }[] = []
    for (const obj of this.objects()) {
      if (compiled.compiledSourceObjects.has(obj)) continue
      if (!obj.collidable || !isSolidGeometry3D(obj.geometry)) continue
      if (filter && !filter(obj)) continue
      const tNear = rayIntersectsAABB(origin, invDir, obj.getWorldAABB(), bestDist, 1)
      if (tNear !== null) candidates.push({ obj, tNear })
    }
    candidates.sort((a, b) => a.tNear - b.tNear)

    for (const { obj, tNear } of candidates) {
      if (tNear > bestDist) break
      let t = Math.max(0, tNear - 0.5)
      for (let step = 0; step < 96 && t <= bestDist; step++) {
        const p = add3(origin, scale3(dir, t))
        const s = obj.sampleSurface3D(p)
        if (!s) break
        if (s.signedDistance <= 0.05) {
          if (t < bestDist) {
            bestDist = t
            bestHit = {
              object: obj,
              distance: t,
              point: s.closest,
              normal: s.normal,
            }
          }
          break
        }
        t += Math.max(0.25, s.signedDistance * 0.92)
      }
    }

    return bestHit
  }

  /**
   * Sweeps a 3D sphere of `radius` along `from -> to` against the compiled static
   * 3D surface (including CSG cutouts, fuzzy welds, and filleted transitions)
   * plus standalone/dynamic colliders.
   */
  sweepSphere3D(
    radius: number,
    from: Vec3,
    to: Vec3,
    filter?: (obj: Object3D) => boolean,
  ): { hit: SphereSweepHit3D | null; minClearance: number } {
    const delta = sub3(to, from)
    const totalLen = len3(delta)
    const dir = totalLen > 1e-9 ? scale3(delta, 1 / totalLen) : { x: 0, y: 0, z: 0 }
    const compiled = this.getCompiledSurface()

    let minClearance = Infinity
    let earliest: SphereSweepHit3D | null = null
    const getEarliestT = (): number => (earliest ? earliest.t : Infinity)

    // 1. Sweep against compiled static surface
    if (!compiled.isEmpty) {
      let distAlong = 0
      for (let iter = 0; iter < 140 && distAlong <= totalLen; iter++) {
        const t = totalLen > 1e-9 ? distAlong / totalLen : 0
        if (t > getEarliestT()) break
        const center = add3(from, scale3(dir, distAlong))
        const s = compiled.sample3D(center, radius + 36)
        if (!s) break
        if (!filter || filter(s.sourceObject)) {
          const gap = s.signedDistance - radius
          if (gap < minClearance) minClearance = gap
          if (gap <= 0.02) {
            earliest = {
              object: s.sourceObject,
              t,
              center,
              point: s.closest,
              normal: s.normal,
              clearance: gap,
            }
            break
          }
          if (totalLen <= 1e-9) break
          distAlong += Math.max(0.5, gap * 0.85)
        } else {
          if (totalLen <= 1e-9) break
          distAlong += 2
        }
      }
      if (1 <= getEarliestT()) {
        const sEnd = compiled.sample3D(to, radius + 36)
        if (sEnd && (!filter || filter(sEnd.sourceObject))) {
          const gapEnd = sEnd.signedDistance - radius
          if (gapEnd < minClearance) minClearance = gapEnd
          if (gapEnd <= 0.02 && 1 < getEarliestT()) {
            earliest = {
              object: sEnd.sourceObject,
              t: 1,
              center: { ...to },
              point: sEnd.closest,
              normal: sEnd.normal,
              clearance: gapEnd,
            }
          }
        }
      }
    }

    // 2. Sweep against non-compiled ('distinct' / kinematic / dynamic) colliders
    const clearanceProbeMargin = 32
    const sweepAABB: AABB3D = {
      minX: Math.min(from.x, to.x) - radius - clearanceProbeMargin,
      minY: Math.min(from.y, to.y) - radius - clearanceProbeMargin,
      minZ: Math.min(from.z, to.z) - radius - clearanceProbeMargin,
      maxX: Math.max(from.x, to.x) + radius + clearanceProbeMargin,
      maxY: Math.max(from.y, to.y) + radius + clearanceProbeMargin,
      maxZ: Math.max(from.z, to.z) + radius + clearanceProbeMargin,
    }

    const candidates = this.objects().filter((obj) => {
      if (compiled.compiledSourceObjects.has(obj)) return false
      if (!obj.collidable || !isSolidGeometry3D(obj.geometry)) return false
      if (filter && !filter(obj)) return false
      return aabbIntersects(sweepAABB, obj.getWorldAABB())
    })

    for (const obj of candidates) {
      let distAlong = 0
      for (let iter = 0; iter < 128 && distAlong <= totalLen; iter++) {
        const t = totalLen > 1e-9 ? distAlong / totalLen : 0
        if (t > getEarliestT()) break
        const center = add3(from, scale3(dir, distAlong))
        const s = obj.sampleSurface3D(center)
        if (!s) break
        const gap = s.signedDistance - radius
        if (gap < minClearance) minClearance = gap
        if (gap <= 0.02) {
          earliest = {
            object: obj,
            t,
            center,
            point: s.closest,
            normal: s.normal,
            clearance: gap,
          }
          break
        }
        if (totalLen <= 1e-9) break
        distAlong += Math.max(0.5, gap * 0.85)
      }
      if (1 <= getEarliestT()) {
        const sEnd = obj.sampleSurface3D(to)
        if (sEnd) {
          const gapEnd = sEnd.signedDistance - radius
          if (gapEnd < minClearance) minClearance = gapEnd
          if (gapEnd <= 0.02 && 1 < getEarliestT()) {
            earliest = {
              object: obj,
              t: 1,
              center: { ...to },
              point: sEnd.closest,
              normal: sEnd.normal,
              clearance: gapEnd,
            }
          }
        }
      }
    }

    return { hit: earliest, minClearance }
  }

  /**
   * Finds unintended 3D volume intersections between solid objects in the 3D world.
   * Objects separated in Z (e.g. a ground paddle under an elevated z=48 track) have
   * disjoint 3D bounds/volumes and never false-positive.
   */
  findOverlaps3D(options: OverlapQueryOptions3D = {}): OverlapPair3D[] {
    const tolerance = options.tolerance ?? 0.35
    const includeTriggers = options.includeTriggers ?? false
    const compiled = this.getCompiledSurface()
    const solids = this.objects().filter((o) => {
      if (!isSolidGeometry3D(o.geometry)) return false
      if (o.csg === 'subtract') return false
      if (o.isTrigger && !includeTriggers) return false
      if (!o.collidable && !o.isTrigger) return false
      return true
    })

    const witnessCache = new Map<Object3D, Vec3[]>()
    const getWitnesses = (o: Object3D): Vec3[] => {
      let w = witnessCache.get(o)
      if (!w) {
        w = collectSurfaceWitnessPoints(o)
        witnessCache.set(o, w)
      }
      return w
    }

    const overlaps: OverlapPair3D[] = []
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i]
      const boxA = a.getWorldAABB()
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j]
        // Skip direct parent-child compound assemblies
        if (a.parent === b || b.parent === a || (a.parent !== null && a.parent === b.parent)) {
          continue
        }
        if (options.ignorePair?.(a, b) || options.ignorePair?.(b, a)) continue
        if (!aabbIntersects(boxA, b.getWorldAABB(), -tolerance)) continue

        let deepest = 0
        let deepestPt: Vec3 | null = null
        let deepestNormal: Vec3 = { x: 0, y: 0, z: 1 }

        // Test witnesses of A against SDF of B
        for (const pt of getWitnesses(a)) {
          const sb = b.sampleSurface3D(pt)
          if (sb && -sb.signedDistance > deepest) {
            deepest = -sb.signedDistance
            deepestPt = pt
            deepestNormal = sb.normal
          }
        }
        // Test witnesses of B against SDF of A
        for (const pt of getWitnesses(b)) {
          const sa = a.sampleSurface3D(pt)
          if (sa && -sa.signedDistance > deepest) {
            deepest = -sa.signedDistance
            deepestPt = pt
            deepestNormal = scale3(sa.normal, -1)
          }
        }

        if (compiled.isIntentionalCompiledJoin(a, b, deepest)) {
          continue
        }

        if (deepest > tolerance && deepestPt) {
          overlaps.push({
            objectA: a,
            objectB: b,
            penetration: deepest,
            point: deepestPt,
            normal: deepestNormal,
          })
        }
      }
    }

    return overlaps
  }
}

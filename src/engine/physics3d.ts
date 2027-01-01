// General-purpose 3D rigid-body sphere, collider, revolute/hinge joint,
// prismatic/linear joint, coupled RL solenoid electromechanics, 3D magnetic
// field / anisotropic eddy-current physics, and 3x3 coupled Delassus PGS
// multi-contact frictional impact solver operating directly on World3D objects.
// Zero declarative DSL or hardcoded pinball templates.

import {
  EddyBrakeZone3D,
  type EddyBrakeZoneInit3D,
  MagneticPole3D,
  type MagneticPoleInit3D,
  SolenoidCoil3D,
  type SolenoidCoilInit3D,
  SolenoidStriker3D,
  type SolenoidStrikerInit3D,
  integrateSphereElectromagnetics3D,
} from './em3d'
import {
  type AABB3D,
  CompiledStaticSurface3D,
  type MaterialKind3D,
  Object3D,
  type PairwiseContactMaterial3D,
  PHYSICAL_MATERIAL_PRESETS,
  type Quat,
  type ResolvedPhysicalMaterial3D,
  type SurfaceMaterial3D,
  type Vec3,
  World3D,
  aabbIntersects,
  add3,
  clampScalar,
  combinePairwiseMaterial3D,
  computeContactPatchRadiusMm3D,
  cross3,
  dot3,
  evaluatePairwiseRestitution3D,
  getCompiledRibbon,
  isSolidGeometry3D,
  len3,
  lenSq3,
  lerp3,
  norm3,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  resolvePhysicalMaterial3D,
  scale3,
  sub3,
} from './world3d'

export {
  EddyBrakeZone3D,
  type EddyBrakeZoneInit3D,
  MagneticPole3D,
  type MagneticPoleInit3D,
  SolenoidCoil3D,
  type SolenoidCoilInit3D,
  SolenoidStriker3D,
  type SolenoidStrikerInit3D,
}

export const DEFAULT_SUBSTEP_DT = 0.001
const MAX_SAFE_STEP_DISP_MM = 3.0
const PGS_VELOCITY_ITERATIONS = 4
const DELASSUS_CONE_ITERATIONS = 8
const SAFETY_SPEED_CEILING_MM_PER_S = 250000

/** Helper for standard inclined-plane 3D gravity vector in mm/s² (+y downhill, -z into floor) */
export function pitchedGravity3D(pitchDegrees = 6.5, gMmPerSec2 = 9810): Vec3 {
  const rad = (pitchDegrees * Math.PI) / 180
  return {
    x: 0,
    y: gMmPerSec2 * Math.sin(rad),
    z: -gMmPerSec2 * Math.cos(rad),
  }
}

// ─── Dynamic Rigid Spheres ───────────────────────────────────────────────────

export interface RigidSphereInit3D {
  id?: string
  object?: Object3D
  position?: Vec3
  velocity?: Vec3
  angularVelocity?: Vec3
  radius?: number
  /** Mass in kg; if omitted, derived automatically from sphere volume * physicalMaterial.densityKgPerM3 (0.0805 kg for R=13.5mm steel, 0.0335 kg for R=13.5mm ceramic) */
  massKg?: number
  material?: Object3D['material']
  /** Optional physical material override (defaults to solid hardened 'steel' for metallic/chrome balls, or matches material.kind such as 'ceramic') */
  surface?: SurfaceMaterial3D
}

export interface SphereCaptureState3D {
  anchor: Vec3
  settleRate: number
}

function inferSphereMaterialKind(matKind: MaterialKind3D): MaterialKind3D {
  // Visual chrome/metal spheres are solid AISI 52100 hardened bearing steel unless explicitly ceramic/rubber/wood/etc.
  if (matKind === 'chrome' || matKind === 'metal') return 'steel'
  return matKind
}

export class RigidSphere3D {
  readonly object: Object3D
  readonly radius: number
  readonly massKg: number
  physicalMaterial: ResolvedPhysicalMaterial3D
  /** World-space position in mm (mirrored onto object.localPosition) */
  pos: Vec3
  /** World-space linear velocity in mm/s */
  vel: Vec3
  /** Surface-scaled angular velocity (ω * radius) in mm/s */
  angVel: Vec3
  /** Previous substep position for continuous TOI & plane-crossing sensors */
  prevPos: Vec3
  /** Explicit subterranean state set only when passing below floorZ through a registered aperture or CSG cutout */
  subterranean = false
  /** Optional kinematic capture pocket hold */
  capture: SphereCaptureState3D | null = null
  active = true

  constructor(world: World3D, init: RigidSphereInit3D = {}) {
    const r =
      init.radius ?? (init.object?.geometry.kind === 'sphere' ? init.object.geometry.radius : 13.5)
    this.radius = r
    const startPos = init.position
      ? { ...init.position }
      : init.object
        ? { ...init.object.worldPosition }
        : { x: 0, y: 0, z: r }

    if (init.object) {
      this.object = init.object
      this.object.mobility = 'dynamic'
      this.object.collidable = false // Handled via sphere-vs-sphere solver
      this.object.setPositionVec(startPos)
      if (!world.get(this.object.id)) world.add(this.object)
    } else {
      this.object = world.spawn({
        id: init.id,
        position: startPos,
        mobility: 'dynamic',
        collidable: false,
        geometry: { kind: 'sphere', radius: r },
        material: init.material ?? { kind: 'chrome', color: '#dde7f2', roughness: 0.06 },
      })
    }

    const bulkKind = inferSphereMaterialKind(this.object.material.kind)
    this.physicalMaterial = resolvePhysicalMaterial3D(init.surface, bulkKind)

    if (init.massKg !== undefined) {
      this.massKg = Math.max(1e-4, init.massKg)
    } else if (bulkKind === 'steel' && Math.abs(r - 13.5) < 1e-3) {
      this.massKg = 0.08
    } else {
      const volM3 = (4 / 3) * Math.PI * Math.pow(r * 1e-3, 3)
      this.massKg = Math.max(1e-4, volM3 * this.physicalMaterial.densityKgPerM3)
    }

    this.pos = { ...startPos }
    this.prevPos = { ...startPos }
    this.vel = init.velocity ? { ...init.velocity } : { x: 0, y: 0, z: 0 }
    this.angVel = init.angularVelocity ? { ...init.angularVelocity } : { x: 0, y: 0, z: 0 }
  }

  setPosition(x: number, y: number, z: number): this {
    this.pos.x = x
    this.pos.y = y
    this.pos.z = z
    this.prevPos.x = x
    this.prevPos.y = y
    this.prevPos.z = z
    this.subterranean = false
    this.object.setPosition(x, y, z)
    return this
  }

  holdAt(anchor: Vec3, settleRate = 38): this {
    this.capture = { anchor: { ...anchor }, settleRate }
    this.vel.x = 0
    this.vel.y = 0
    this.vel.z = 0
    this.angVel.x = 0
    this.angVel.y = 0
    this.angVel.z = 0
    return this
  }

  release(ejectVelocity?: Vec3): this {
    if (this.capture) {
      const wasSub = this.subterranean
      this.setPosition(this.capture.anchor.x, this.capture.anchor.y, this.capture.anchor.z)
      this.subterranean = wasSub
      this.capture = null
    }
    if (ejectVelocity) {
      this.vel.x = ejectVelocity.x
      this.vel.y = ejectVelocity.y
      this.vel.z = ejectVelocity.z
    }
    return this
  }

  syncToObject(dt: number): void {
    this.object.setPosition(this.pos.x, this.pos.y, this.pos.z)
    const spinSpeed = len3(this.angVel) / this.radius
    if (spinSpeed > 1e-5) {
      const axis = norm3(this.angVel)
      const dq = quatFromAxisAngle(axis, spinSpeed * dt)
      const nextRot: Quat = quatNormalize(quatMultiply(dq, this.object.localRotation))
      this.object.setRotation(nextRot)
    }
  }
}

// ─── General 3D Revolute / Hinge Joint ───────────────────────────────────────

export interface HingeJointInit3D {
  id?: string
  /** The Object3D (or parent pivot node with child meshes) rotated by this hinge */
  object: Object3D
  /** Local-space rotation axis (normalized automatically; e.g. (0,0,1) vertical, (1,0,0) horizontal) */
  axis?: Vec3
  /** Base orientation before applying joint angle (defaults to object's initial localRotation) */
  baseRotation?: Quat
  /** Minimum angle in radians (omit or -Infinity for continuous free-spinning axle) */
  minAngle?: number
  /** Maximum angle in radians (omit or +Infinity for continuous free-spinning axle) */
  maxAngle?: number
  /** Initial angle in radians (defaults to restAngle ?? 0) */
  initialAngle?: number
  /** Rest angle toward which the return spring pulls */
  restAngle?: number
  /** Active target angle when energized (for solenoid paddles & diverters) */
  activeAngle?: number
  /** Rotational inertia in kg·m² (default 0.000045 kg·m², typical solid bat/paddle) */
  inertiaKgM2?: number
  /** Constant preload return-spring torque in N·m pulling strictly toward restAngle */
  returnTorqueNm?: number
  /** Hookean torsional spring stiffness in N·m/rad pulling toward restAngle */
  springStiffnessNmPerRad?: number
  /** Solenoid peak drive torque in N·m (automatically calibrates a coupled RL + reluctance SolenoidCoil3D when `solenoid` is omitted) */
  driveTorqueNm?: number
  /** Coil initial open-gap L/R inductive rise time in seconds (default 0.005 s) */
  coilRiseSeconds?: number
  /** Crank linkage radius in mm converting solenoid linear force to joint torque (default 19 mm) */
  crankArmMm?: number
  /** Optional explicit coupled RL + reluctance + back-EMF + EOS solenoid model */
  solenoid?: SolenoidCoilInit3D
  /** Viscous rotational damping in 1/s */
  damping?: number
  /** Restitution against angular hard stops (default 0) */
  stopBounce?: number
  /** Optional approximate effective arm radius in mm for CFL anti-tunneling tip-speed bounding */
  tipRadiusMm?: number
  /** Optional callback whenever cumulative spin crosses an angular step (e.g. Math.PI for half-turns) */
  spinStepRadians?: number
  onSpinStep?: (direction: 1 | -1, totalSteps: number, joint: HingeJoint3D) => void
}

export class HingeJoint3D {
  readonly id: string
  readonly object: Object3D
  readonly localAxis: Vec3
  readonly baseRotation: Quat
  minAngle: number
  maxAngle: number
  angle: number
  omega = 0
  restAngle: number
  activeAngle: number
  /** Inertia converted to kg·mm² (`kg·m² * 1e6`) for direct mm-unit impulse math */
  inertiaKgMm2: number
  returnTorqueNm: number
  springStiffnessNmPerRad: number
  driveTorqueNm: number
  coilRiseSeconds: number
  crankArmM: number
  solenoid: SolenoidCoil3D | null
  damping: number
  stopBounce: number
  readonly tipRadiusMm: number
  energized = false
  private _spinAccumulator = 0
  private _totalSpinSteps = 0
  private readonly _spinStepRad: number
  readonly onSpinStep?: (direction: 1 | -1, totalSteps: number, joint: HingeJoint3D) => void

  constructor(init: HingeJointInit3D) {
    this.id = init.id ?? `hinge_${init.object.id}`
    this.object = init.object
    this.enableKinematicSubtree(this.object)
    this.localAxis = norm3(init.axis ?? { x: 0, y: 0, z: 1 })
    this.baseRotation = init.baseRotation
      ? quatNormalize(init.baseRotation)
      : { ...init.object.localRotation }
    this.minAngle = init.minAngle ?? -Infinity
    this.maxAngle = init.maxAngle ?? Infinity
    this.restAngle = init.restAngle ?? (Number.isFinite(this.minAngle) ? this.minAngle : 0)
    this.activeAngle = init.activeAngle ?? (Number.isFinite(this.maxAngle) ? this.maxAngle : 0)
    this.angle = init.initialAngle ?? this.restAngle
    this.inertiaKgMm2 = Math.max(1e-3, (init.inertiaKgM2 ?? 0.000045) * 1e6)
    this.returnTorqueNm = init.returnTorqueNm ?? 0
    this.springStiffnessNmPerRad = init.springStiffnessNmPerRad ?? 0
    this.driveTorqueNm = init.driveTorqueNm ?? 0
    this.coilRiseSeconds = init.coilRiseSeconds ?? 0.005
    const crankArmMm = init.crankArmMm ?? 19
    this.crankArmM = Math.max(3e-3, crankArmMm * 1e-3)
    this.damping = init.damping ?? 3.5
    this.stopBounce = init.stopBounce ?? 0
    this.tipRadiusMm = init.tipRadiusMm ?? estimateSubtreeRadiusMm(this.object)
    this._spinStepRad = init.spinStepRadians ?? Math.PI
    this.onSpinStep = init.onSpinStep

    if (init.solenoid) {
      this.solenoid = new SolenoidCoil3D(init.solenoid)
    } else if (this.driveTorqueNm > 0) {
      const spanRad = Math.max(0.25, Math.abs(this.activeAngle - this.restAngle))
      this.solenoid = SolenoidCoil3D.fromTargetTorque({
        targetTorqueNm: this.driveTorqueNm,
        crankArmMm,
        strokeMm: crankArmMm * spanRad,
        riseTimeSeconds: this.coilRiseSeconds,
      })
    } else {
      this.solenoid = null
    }

    this.applyTransform()
  }

  private enableKinematicSubtree(node: Object3D): void {
    if (node.mobility === 'static') node.mobility = 'kinematic'
    for (const c of node.children) this.enableKinematicSubtree(c)
  }

  get hasLimits(): boolean {
    return Number.isFinite(this.minAngle) || Number.isFinite(this.maxAngle)
  }

  get atMinStop(): boolean {
    return (
      Number.isFinite(this.minAngle) && this.angle <= this.minAngle + 1e-5 && this.omega <= 1e-4
    )
  }

  get atMaxStop(): boolean {
    return (
      Number.isFinite(this.maxAngle) && this.angle >= this.maxAngle - 1e-5 && this.omega >= -1e-4
    )
  }

  get coilCurrentA(): number {
    return this.solenoid?.currentA ?? 0
  }

  get eosOpen(): boolean {
    return this.solenoid?.eosOpen ?? false
  }

  get worldPivot(): Vec3 {
    return { ...this.object.worldPosition }
  }

  get worldAxis(): Vec3 {
    if (this.object.parent) {
      return norm3(this.object.parent.dirToWorld(quatRotateAxis(this.baseRotation, this.localAxis)))
    }
    return norm3(quatRotateAxis(this.baseRotation, this.localAxis))
  }

  get totalSpinSteps(): number {
    return this._totalSpinSteps
  }

  /** Normalized armature stroke s in [0..1] from restAngle (0) to activeAngle (1) */
  get strokeFraction(): number {
    const span = this.activeAngle - this.restAngle
    if (Math.abs(span) < 1e-6) return 0
    return clampScalar((this.angle - this.restAngle) / span, 0, 1)
  }

  setAngle(angleRad: number): this {
    this.angle = clampScalar(angleRad, this.minAngle, this.maxAngle)
    this.applyTransform()
    return this
  }

  step(dt: number): void {
    const prevAngle = this.angle
    let torqueNm = 0

    // 1. Coupled RL + Magnetic Reluctance + Motional Back-EMF + Dynamic EOS Solenoid Drive
    if (this.solenoid) {
      const span = this.activeAngle - this.restAngle
      const dirToActive = Math.sign(span) || 1
      const absSpan = Math.max(0.15, Math.abs(span))
      const s = clampScalar(((this.angle - this.restAngle) * dirToActive) / absSpan, 0, 1)
      // Bellcrank kinematic Jacobian dx/dθ = dirToActive * r_crank * cos(φ(θ)), φ ∈ [-span/2, +span/2]
      const crankPhase = (s - 0.5) * Math.min(absSpan, 1.3)
      const dXdTheta = dirToActive * this.crankArmM * Math.cos(crankPhase)
      const plungerSpeedMps = dXdTheta * this.omega
      const forceCoilN = this.solenoid.step(dt, this.energized, s, plungerSpeedMps)

      // When activeAngle is not bounded by a hard stop (e.g. open-ended servo diverter),
      // stop magnetic forward pull smoothly right as the plunger reaches full core seat (s -> 1)
      const seatWindow =
        this.activeAngle !== this.minAngle &&
        this.activeAngle !== this.maxAngle &&
        (this.angle - this.activeAngle) * dirToActive >= -0.02
          ? clampScalar((this.activeAngle - this.angle) * dirToActive * 50, -0.35, 1)
          : 1
      torqueNm += forceCoilN * dXdTheta * seatWindow
    }

    // 2. Physical Return Preload Torque — ALWAYS pulls strictly toward restAngle
    //    (smooth 0.004 rad preload deadband prevents chattering and never drives center-resting diverters past restAngle!)
    if (this.returnTorqueNm > 0) {
      const diffToRest = this.restAngle - this.angle
      if (Math.abs(diffToRest) > 1e-7) {
        const preloadFrac = clampScalar(diffToRest / 0.004, -1, 1)
        torqueNm += preloadFrac * this.returnTorqueNm
      }
    }

    // 3. Hookean Torsional Return Spring
    if (this.springStiffnessNmPerRad > 0) {
      torqueNm += (this.restAngle - this.angle) * this.springStiffnessNmPerRad
    }

    // 1 N·m = 1e6 kg·mm²/s²
    const alpha = (torqueNm * 1e6) / this.inertiaKgMm2
    this.omega += alpha * dt
    if (this.damping > 0) {
      this.omega *= Math.exp(-this.damping * dt)
    }

    this.angle += this.omega * dt

    if (this.angle <= this.minAngle) {
      this.angle = this.minAngle
      if (this.omega < 0) this.omega = -this.omega * this.stopBounce
    } else if (this.angle >= this.maxAngle) {
      this.angle = this.maxAngle
      if (this.omega > 0) this.omega = -this.omega * this.stopBounce
    }

    const dAngle = this.angle - prevAngle
    if (this.onSpinStep && this._spinStepRad > 0 && Math.abs(dAngle) > 0) {
      this._spinAccumulator += dAngle
      while (Math.abs(this._spinAccumulator) >= this._spinStepRad) {
        const dir: 1 | -1 = this._spinAccumulator > 0 ? 1 : -1
        this._spinAccumulator -= dir * this._spinStepRad
        this._totalSpinSteps++
        this.onSpinStep(dir, this._totalSpinSteps, this)
      }
    }

    if (Math.abs(dAngle) > 1e-8) {
      this.applyTransform()
    }
  }

  private applyTransform(): void {
    const qRot = quatFromAxisAngle(this.localAxis, this.angle)
    this.object.setRotation(quatMultiply(this.baseRotation, qRot))
  }
}

function quatRotateAxis(q: Quat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

function estimateSubtreeRadiusMm(root: Object3D): number {
  const pivot = root.worldPosition
  let maxR = 24
  const visit = (n: Object3D) => {
    const b = n.getWorldAABB()
    const xs = [b.minX, b.maxX]
    const ys = [b.minY, b.maxY]
    const zs = [b.minZ, b.maxZ]
    for (const x of xs) {
      for (const y of ys) {
        for (const z of zs) {
          const d = Math.hypot(x - pivot.x, y - pivot.y, z - pivot.z)
          if (d > maxR) maxR = d
        }
      }
    }
    for (const c of n.children) visit(c)
  }
  visit(root)
  return maxR
}

// ─── General 3D Prismatic / Linear Joint ─────────────────────────────────────

export interface LinearJointInit3D {
  id?: string
  object: Object3D
  /** Local/parent-space unit translation axis (e.g. (0,-1,0) plunger, (0,0,1) Z-drop/post) */
  axis: Vec3
  basePosition?: Vec3
  minOffset: number
  maxOffset: number
  initialOffset?: number
  restOffset?: number
  /** Active target offset when solenoid is energized (defaults to maxOffset) */
  activeOffset?: number
  /** Moving slider mass in kg (default 0.14 kg) */
  massKg?: number
  /** Spring stiffness in N/m (1 N/m = 1 kg/s²; e.g. 650 for shooter spring, 1800 for anvil/servo) */
  stiffnessNPerM?: number
  /** Constant spring preload force in Newtons pulling strictly toward restOffset (default 0) */
  preloadForceN?: number
  /** Coupling factor to world gravity vector along worldAxis (default 1.0) */
  gravityScale?: number
  /** Optional coupled RL + reluctance solenoid actuator */
  solenoid?: SolenoidCoilInit3D
  /** Linear damping in 1/s */
  damping?: number
  stopBounce?: number
}

export class LinearJoint3D {
  readonly id: string
  readonly object: Object3D
  readonly axis: Vec3
  readonly basePosition: Vec3
  minOffset: number
  maxOffset: number
  offset: number
  velocity = 0
  restOffset: number
  activeOffset: number
  massKg: number
  stiffnessNPerM: number
  preloadForceN: number
  gravityScale: number
  solenoid: SolenoidCoil3D | null
  energized = false
  damping: number
  stopBounce: number
  /** When set, holds the joint kinematically at a pulled offset until released */
  private _kinematicHoldOffset: number | null = null

  constructor(init: LinearJointInit3D) {
    this.id = init.id ?? `linear_${init.object.id}`
    this.object = init.object
    this.enableKinematicSubtree(this.object)
    this.axis = norm3(init.axis)
    this.basePosition = init.basePosition
      ? { ...init.basePosition }
      : { ...init.object.localPosition }
    this.minOffset = init.minOffset
    this.maxOffset = init.maxOffset
    this.restOffset = init.restOffset ?? clampScalar(0, init.minOffset, init.maxOffset)
    this.activeOffset = init.activeOffset ?? init.maxOffset
    this.offset = clampScalar(init.initialOffset ?? this.restOffset, init.minOffset, init.maxOffset)
    this.massKg = Math.max(0.01, init.massKg ?? 0.14)
    this.stiffnessNPerM = init.stiffnessNPerM ?? 900
    this.preloadForceN = Math.max(0, init.preloadForceN ?? 0)
    this.gravityScale = init.gravityScale ?? 1.0
    this.damping = init.damping ?? 18
    this.stopBounce = init.stopBounce ?? 0

    if (init.solenoid) {
      const spanMm = Math.max(4, Math.abs(this.activeOffset - this.restOffset))
      this.solenoid = new SolenoidCoil3D({
        strokeMm: spanMm,
        ...init.solenoid,
      })
    } else {
      this.solenoid = null
    }

    this.applyTransform()
  }

  private enableKinematicSubtree(node: Object3D): void {
    if (node.mobility === 'static') node.mobility = 'kinematic'
    for (const c of node.children) this.enableKinematicSubtree(c)
  }

  get worldAxis(): Vec3 {
    return this.object.parent ? norm3(this.object.parent.dirToWorld(this.axis)) : this.axis
  }

  get atMinStop(): boolean {
    return (
      this._kinematicHoldOffset !== null ||
      (this.offset <= this.minOffset + 1e-4 && this.velocity <= 1e-3)
    )
  }

  get atMaxStop(): boolean {
    return (
      this._kinematicHoldOffset !== null ||
      (this.offset >= this.maxOffset - 1e-4 && this.velocity >= -1e-3)
    )
  }

  /** Kinematically pull and hold the slider (e.g. analog plunger draw) */
  holdOffset(offsetMm: number): this {
    this._kinematicHoldOffset = clampScalar(offsetMm, this.minOffset, this.maxOffset)
    this.offset = this._kinematicHoldOffset
    this.velocity = 0
    this.applyTransform()
    return this
  }

  /** Release a held slider so its spring accelerates it back toward restOffset */
  releaseHold(): this {
    this._kinematicHoldOffset = null
    return this
  }

  /** Drive the rest target smoothly via spring-damper (e.g. drop target retracting to z=-30 or rising to z=0) */
  setRestOffset(targetMm: number): this {
    this.restOffset = clampScalar(targetMm, this.minOffset, this.maxOffset)
    this._kinematicHoldOffset = null
    return this
  }

  /** Snap immediately to an offset */
  setOffsetImmediate(offsetMm: number): this {
    this.offset = clampScalar(offsetMm, this.minOffset, this.maxOffset)
    this.velocity = 0
    this.applyTransform()
    return this
  }

  /** Fire an instantaneous velocity stroke along +axis or -axis */
  fireImpulse(deltaVelocityMmPerSec: number): this {
    this._kinematicHoldOffset = null
    this.velocity += deltaVelocityMmPerSec
    return this
  }

  step(dt: number, worldGravityMmPerS2: Vec3 = { x: 0, y: 0, z: 0 }): void {
    if (this._kinematicHoldOffset !== null) {
      this.offset = this._kinematicHoldOffset
      this.velocity = 0
      return
    }
    const prev = this.offset

    // 1. Hookean spring + preload toward restOffset + world gravity projection along worldAxis
    let accelMmPerS2 = -(this.stiffnessNPerM / this.massKg) * (this.offset - this.restOffset)

    if (this.preloadForceN > 0) {
      const diffMm = this.restOffset - this.offset
      if (Math.abs(diffMm) > 1e-6) {
        const preloadFrac = clampScalar(diffMm / 0.25, -1, 1)
        accelMmPerS2 += (preloadFrac * this.preloadForceN * 1000) / this.massKg
      }
    }

    if (this.gravityScale !== 0) {
      accelMmPerS2 += this.gravityScale * dot3(worldGravityMmPerS2, this.worldAxis)
    }

    // 2. Optional coupled RL + reluctance solenoid drive toward activeOffset
    if (this.solenoid) {
      const spanMm = this.activeOffset - this.restOffset
      const dir = Math.sign(spanMm) || 1
      const absSpanMm = Math.max(2, Math.abs(spanMm))
      const s = clampScalar(((this.offset - this.restOffset) * dir) / absSpanMm, 0, 1)
      const forceN = this.solenoid.step(dt, this.energized, s, this.velocity * dir * 1e-3)
      accelMmPerS2 += (dir * forceN * 1000) / this.massKg
    }

    this.velocity += accelMmPerS2 * dt
    if (this.damping > 0) {
      this.velocity *= Math.exp(-this.damping * dt)
    }
    this.offset += this.velocity * dt
    if (this.offset <= this.minOffset) {
      this.offset = this.minOffset
      if (this.velocity < 0) this.velocity = -this.velocity * this.stopBounce
    } else if (this.offset >= this.maxOffset) {
      this.offset = this.maxOffset
      if (this.velocity > 0) this.velocity = -this.velocity * this.stopBounce
    }
    if (Math.abs(this.offset - prev) > 1e-7) {
      this.applyTransform()
    }
  }

  private applyTransform(): void {
    this.object.setPosition(
      this.basePosition.x + this.axis.x * this.offset,
      this.basePosition.y + this.axis.y * this.offset,
      this.basePosition.z + this.axis.z * this.offset,
    )
  }
}

// ─── Collider Contact Behaviors, Triggers, Plane Gates & Eddy Zones ──────────

export interface ContactEvent3D {
  sphere: RigidSphere3D
  collider: Object3D
  point: Vec3
  normal: Vec3
  closingSpeed: number
  time: number
}

export interface ActiveContactImpulse3D {
  mode: 'normal' | 'radial-xy' | 'direction'
  /** Target outward launch speed in mm/s for an 80g steel sphere (calibrates RL SolenoidStriker3D) */
  speed: number
  minClosingSpeed?: number
  direction?: Vec3
  /** Minimum cooldown between active kicks on the same collider in seconds (default 0.025) */
  cooldownSeconds?: number
  /** Moving striker armature mass in kg (default 0.095 kg) */
  strikerMassKg?: number
  /** Physical outward stroke travel in mm (default 11 mm) */
  strokeMm?: number
  enabled?: boolean
}

export interface ColliderBehavior3D {
  /** Configures a switch-triggered RL solenoid + massed striker armature (replaces 0ms velocity overwrite) */
  activeImpulse?: ActiveContactImpulse3D
  /** Full custom RL solenoid striker parameters */
  solenoidStriker?: SolenoidStrikerInit3D
  onContact?: (event: ContactEvent3D) => void
}

export interface TriggerCallbacks3D {
  onEnter?: (sphere: RigidSphere3D, trigger: Object3D, time: number) => void
  onStay?: (sphere: RigidSphere3D, trigger: Object3D, dt: number, time: number) => void
  onExit?: (sphere: RigidSphere3D, trigger: Object3D, time: number) => void
}

export interface PlaneGateInit3D {
  id?: string
  origin: Vec3
  /** Unit normal indicating positive crossing direction */
  normal: Vec3
  /** Half-width perpendicular to normal in XY / local right */
  halfWidth: number
  /** Half-height along Z / local up */
  halfHeight?: number
  /** If true, blocks reverse travel (-normal) like a 1-way mechanical check valve */
  oneWayBlockReverse?: boolean
  onCross?: (
    sphere: RigidSphere3D,
    direction: 1 | -1,
    speedAlongNormal: number,
    time: number,
  ) => void
}

/** Legacy alias mapped onto physical EddyBrakeZone3D (zero step-cutoff, coupled spin + Lenz drag) */
export interface DampingVolume3D {
  volume: Object3D
  dampingPerSecond: number
  fieldAxis?: Vec3
}

// ─── Fast Static Broadphase Grid ─────────────────────────────────────────────

const GRID_CELL_MM = 48

class StaticBroadphaseGrid3D {
  private readonly cols: number
  private readonly rows: number
  private readonly cells: Object3D[][]
  private readonly queryStamp: Int32Array
  private currentQueryId = 1
  private readonly objectIndexMap = new Map<Object3D, number>()

  constructor(width: number, length: number, objects: readonly Object3D[]) {
    this.cols = Math.max(1, Math.ceil(width / GRID_CELL_MM) + 2)
    this.rows = Math.max(1, Math.ceil(length / GRID_CELL_MM) + 2)
    this.cells = Array.from({ length: this.cols * this.rows }, () => [])

    let idx = 0
    for (const obj of objects) {
      this.objectIndexMap.set(obj, idx++)
      if (obj.geometry.kind === 'ribbonSurface') {
        const patches = getCompiledRibbon(obj.geometry).patches
        for (const p of patches) {
          const corners = [
            obj.pointToWorld({ x: p.localAABB.minX, y: p.localAABB.minY, z: p.localAABB.minZ }),
            obj.pointToWorld({ x: p.localAABB.maxX, y: p.localAABB.minY, z: p.localAABB.minZ }),
            obj.pointToWorld({ x: p.localAABB.minX, y: p.localAABB.maxY, z: p.localAABB.maxZ }),
            obj.pointToWorld({ x: p.localAABB.maxX, y: p.localAABB.maxY, z: p.localAABB.maxZ }),
          ]
          let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity
          for (const c of corners) {
            if (c.x < minX) minX = c.x
            if (c.y < minY) minY = c.y
            if (c.x > maxX) maxX = c.x
            if (c.y > maxY) maxY = c.y
          }
          this.insertSpan(obj, minX, minY, maxX, maxY)
        }
      } else {
        const b = obj.getWorldAABB()
        this.insertSpan(obj, b.minX, b.minY, b.maxX, b.maxY)
      }
    }
    this.queryStamp = new Int32Array(idx + 1)
  }

  private toCol(x: number): number {
    return clampScalar(Math.floor(x / GRID_CELL_MM) + 1, 0, this.cols - 1)
  }

  private toRow(y: number): number {
    return clampScalar(Math.floor(y / GRID_CELL_MM) + 1, 0, this.rows - 1)
  }

  private insertSpan(
    obj: Object3D,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): void {
    const c0 = this.toCol(minX),
      c1 = this.toCol(maxX)
    const r0 = this.toRow(minY),
      r1 = this.toRow(maxY)
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = this.cells[r * this.cols + c]
        if (bucket[bucket.length - 1] !== obj) bucket.push(obj)
      }
    }
  }

  querySphere(pos: Vec3, radius: number, out: Object3D[]): void {
    out.length = 0
    const qid = ++this.currentQueryId
    const c0 = this.toCol(pos.x - radius),
      c1 = this.toCol(pos.x + radius)
    const r0 = this.toRow(pos.y - radius),
      r1 = this.toRow(pos.y + radius)
    const minZ = pos.z - radius
    const maxZ = pos.z + radius

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = this.cells[r * this.cols + c]
        for (let i = 0; i < bucket.length; i++) {
          const obj = bucket[i]
          const oIdx = this.objectIndexMap.get(obj)!
          if (this.queryStamp[oIdx] === qid) continue
          this.queryStamp[oIdx] = qid
          const b = obj.getWorldAABB()
          if (b.maxZ >= minZ && b.minZ <= maxZ) {
            out.push(obj)
          }
        }
      }
    }
  }
}

// ─── 3x3 Coupled Contact-Frame Delassus & PGS Constraint State ───────────────

interface SphereContactConstraint3D {
  sphere: RigidSphere3D
  collider: Object3D | null
  normal: Vec3
  t1: Vec3
  t2: Vec3
  contactPoint: Vec3
  depth: number
  pair: PairwiseContactMaterial3D
  hinge?: HingeJoint3D
  linear?: LinearJoint3D
  // Hinge coupling vector c = axis × r in contact basis [n, t1, t2]
  c0: number
  c1: number
  c2: number
  kHinge: number
  // Linear axis u in contact basis [n, t1, t2]
  u0: number
  u1: number
  u2: number
  kLinear: number
  // Symmetric positive-definite 3x3 Delassus matrix K
  K00: number
  K01: number
  K02: number
  K11: number
  K12: number
  K22: number
  // Target post-impact normal relative velocity (>= 0, determined on initial closing speed)
  targetVn: number
  initialClosingSpeed: number
  // Accumulated velocity-scaled impulses (mm/s on sphere) across PGS sweeps
  jN: number
  jT1: number
  jT2: number
}

function buildOrthonormalTangentBasis(n: Vec3): { t1: Vec3; t2: Vec3 } {
  // Frisvad-style branch-minimal orthonormal basis around unit normal n
  const ref: Vec3 = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }
  const t1 = norm3(cross3(ref, n))
  const t2 = cross3(n, t1)
  return { t1, t2 }
}

function estimateLocalCurvatureRadiusMm(col: Object3D | null): number {
  if (!col) return Infinity
  const g = col.geometry
  switch (g.kind) {
    case 'sphere':
      return g.radius
    case 'cylinder':
      return Math.max(1, 0.5 * (g.radiusBottom + (g.radiusTop ?? g.radiusBottom)))
    case 'tubePath':
      return Math.max(1, g.radius)
    default:
      return Infinity
  }
}

// ─── Main PhysicsWorld3D Solver ──────────────────────────────────────────────

export interface PhysicsWorldOptions3D {
  gravity?: Vec3
  /** Optional infinite floor plane at z = floorZ (default 0; pass null to disable global floor) */
  floorZ?: number | null
  floorSurface?: SurfaceMaterial3D
  substepDt?: number
}

export class PhysicsWorld3D {
  readonly world: World3D
  gravity: Vec3
  floorZ: number | null
  floorSurface: ResolvedPhysicalMaterial3D
  readonly substepDt: number
  time = 0

  private readonly _spheres: RigidSphere3D[] = []
  private readonly _hinges: HingeJoint3D[] = []
  private readonly _linears: LinearJoint3D[] = []
  private readonly _hingeByCollider = new Map<Object3D, HingeJoint3D>()
  private readonly _linearByCollider = new Map<Object3D, LinearJoint3D>()
  private readonly _behaviors = new Map<Object3D, ColliderBehavior3D>()
  private readonly _strikers = new Map<Object3D, SolenoidStriker3D>()
  private readonly _strikerList: SolenoidStriker3D[] = []
  private readonly _lastContactCallbackTime = new Map<string, number>()
  private readonly _triggers = new Map<
    Object3D,
    { cb: TriggerCallbacks3D; inside: Set<RigidSphere3D> }
  >()
  private readonly _planeGates: PlaneGateInit3D[] = []
  private readonly _magneticPoles: MagneticPole3D[] = []
  private readonly _eddyZones: EddyBrakeZone3D[] = []
  private readonly _floorApertures: Object3D[] = []

  private _compiledSurface: CompiledStaticSurface3D | null = null
  private _staticGrid: StaticBroadphaseGrid3D | null = null
  private _dynamicColliders: Object3D[] = []
  private _indexedRevision = -1
  private readonly _queryScratch: Object3D[] = []
  private readonly _contactConstraints: SphereContactConstraint3D[] = []

  constructor(world: World3D, options: PhysicsWorldOptions3D = {}) {
    this.world = world
    this.gravity = options.gravity ? { ...options.gravity } : pitchedGravity3D(6.5)
    this.floorZ = options.floorZ === undefined ? 0 : options.floorZ
    // Default cabinet floor is clear-coated hard rock maple wood
    this.floorSurface = resolvePhysicalMaterial3D(options.floorSurface, 'wood')
    this.substepDt = options.substepDt ?? DEFAULT_SUBSTEP_DT
  }

  get spheres(): readonly RigidSphere3D[] {
    return this._spheres
  }

  get hinges(): readonly HingeJoint3D[] {
    return this._hinges
  }

  get linears(): readonly LinearJoint3D[] {
    return this._linears
  }

  get magneticPoles(): readonly MagneticPole3D[] {
    return this._magneticPoles
  }

  get eddyBrakeZones(): readonly EddyBrakeZone3D[] {
    return this._eddyZones
  }

  get strikers(): readonly SolenoidStriker3D[] {
    return this._strikerList
  }

  addSphere(init: RigidSphereInit3D = {}): RigidSphere3D {
    const s = new RigidSphere3D(this.world, init)
    if (this.floorZ !== null && s.pos.z < this.floorZ) {
      s.subterranean = true
    }
    this._spheres.push(s)
    return s
  }

  removeSphere(sphere: RigidSphere3D): void {
    const idx = this._spheres.indexOf(sphere)
    if (idx >= 0) {
      this._spheres.splice(idx, 1)
      this.world.remove(sphere.object)
      for (const t of this._triggers.values()) t.inside.delete(sphere)
    }
  }

  addHingeJoint(init: HingeJointInit3D): HingeJoint3D {
    const joint = new HingeJoint3D(init)
    this._hinges.push(joint)
    this.bindHingeSubtree(joint.object, joint)
    this._indexedRevision = -1
    return joint
  }

  private bindHingeSubtree(node: Object3D, joint: HingeJoint3D): void {
    this._hingeByCollider.set(node, joint)
    for (const c of node.children) this.bindHingeSubtree(c, joint)
  }

  addLinearJoint(init: LinearJointInit3D): LinearJoint3D {
    const joint = new LinearJoint3D(init)
    this._linears.push(joint)
    this.bindLinearSubtree(joint.object, joint)
    this._indexedRevision = -1
    return joint
  }

  private bindLinearSubtree(node: Object3D, joint: LinearJoint3D): void {
    this._linearByCollider.set(node, joint)
    for (const c of node.children) this.bindLinearSubtree(c, joint)
  }

  setColliderBehavior(collider: Object3D, behavior: ColliderBehavior3D): this {
    this._behaviors.set(collider, behavior)

    const existingStriker = this._strikers.get(collider)
    if (existingStriker) {
      const idx = this._strikerList.indexOf(existingStriker)
      if (idx >= 0) this._strikerList.splice(idx, 1)
      this._strikers.delete(collider)
    }

    let strikerInit: SolenoidStrikerInit3D | null = behavior.solenoidStriker ?? null
    if (!strikerInit && behavior.activeImpulse) {
      const imp = behavior.activeImpulse
      strikerInit = {
        mode: imp.mode,
        direction: imp.direction,
        targetSpeedMmPerS: imp.speed,
        triggerClosingSpeedMmPerS: imp.minClosingSpeed ?? 18,
        retriggerCooldownSeconds: Math.max(0.008, imp.cooldownSeconds ?? 0.025),
        strikerMassKg: imp.strikerMassKg ?? 0.065,
        strokeMm: imp.strokeMm ?? 9,
        enabled: imp.enabled ?? true,
      }
    }

    if (strikerInit) {
      const striker = new SolenoidStriker3D(collider, strikerInit)
      this._strikers.set(collider, striker)
      this._strikerList.push(striker)

      // Active mechanical kickers remain distinct physical actuators rather than welded into static terrain
      if (collider.mobility === 'static' && collider.csg === 'union') {
        collider.csg = 'distinct'
        this.world.notifyStaticChanged()
        this._indexedRevision = -1
      }
    }
    return this
  }

  getColliderStriker(collider: Object3D): SolenoidStriker3D | undefined {
    return this._strikers.get(collider)
  }

  addMagneticPole(init: MagneticPoleInit3D): MagneticPole3D {
    const pole = new MagneticPole3D(init)
    this._magneticPoles.push(pole)
    return pole
  }

  removeMagneticPole(pole: MagneticPole3D): boolean {
    const idx = this._magneticPoles.indexOf(pole)
    if (idx < 0) return false
    this._magneticPoles.splice(idx, 1)
    return true
  }

  addEddyBrakeZone(init: EddyBrakeZoneInit3D): EddyBrakeZone3D {
    init.volume.isTrigger = true
    init.volume.collidable = false
    if (!this.world.get(init.volume.id)) this.world.add(init.volume)
    const zone = new EddyBrakeZone3D(init)
    this._eddyZones.push(zone)
    return zone
  }

  /** Backward-compatible helper mapping onto physical EddyBrakeZone3D (no velocity step cutoff!) */
  addDampingVolume(zone: DampingVolume3D): this {
    // Calibrate B_rms for standard 80g R=13.5mm steel sphere across 24mm pole pitch so γ_trans ≈ dampingPerSecond
    const rM = 0.0135
    const sigma = PHYSICAL_MATERIAL_PRESETS.steel.electricalConductivitySPerM
    const kWave = (2 * Math.PI) / 0.024
    const kR = kWave * rM
    const multipoleFactor = 1 / (1 + (kR * kR * kR) / 3)
    const unitRate =
      ((((2 * Math.PI) / 15) * sigma * Math.pow(rM, 5) * kWave * kWave) / 0.08) * multipoleFactor
    const bRms = Math.sqrt(Math.max(0, zone.dampingPerSecond) / Math.max(1e-3, unitRate))
    this.addEddyBrakeZone({
      volume: zone.volume,
      fluxDensityT: bRms,
      fieldAxis: zone.fieldAxis ?? { x: 0, y: 0, z: 1 },
      polePitchMm: 24,
    })
    return this
  }

  addTrigger(triggerObject: Object3D, callbacks: TriggerCallbacks3D): Object3D {
    triggerObject.isTrigger = true
    triggerObject.collidable = false
    if (!this.world.get(triggerObject.id)) this.world.add(triggerObject)
    this._triggers.set(triggerObject, { cb: callbacks, inside: new Set() })
    return triggerObject
  }

  addPlaneGate(gate: PlaneGateInit3D): PlaneGateInit3D {
    const normalized: PlaneGateInit3D = {
      ...gate,
      normal: norm3(gate.normal),
      halfHeight: gate.halfHeight ?? 24,
    }
    this._planeGates.push(normalized)
    return normalized
  }

  /** Register a 3D volume where the z = floorZ plane has an opening so spheres can drop to z < floorZ */
  addFloorAperture(apertureVolume: Object3D): this {
    apertureVolume.isTrigger = true
    apertureVolume.collidable = false
    if (!this.world.get(apertureVolume.id)) this.world.add(apertureVolume)
    this._floorApertures.push(apertureVolume)
    return this
  }

  /** Apply an external linear velocity kick to all free spheres (e.g. cabinet nudge) */
  applyGlobalImpulse(deltaVelocity: Vec3): void {
    for (const s of this._spheres) {
      if (!s.active || s.capture) continue
      s.vel.x += deltaVelocity.x
      s.vel.y += deltaVelocity.y
      s.vel.z += deltaVelocity.z
    }
  }

  private ensureBroadphase(): void {
    if (
      this._staticGrid &&
      this._compiledSurface &&
      this._indexedRevision === this.world.staticRevision
    ) {
      return
    }
    const compiled = this.world.getCompiledSurface()
    this._compiledSurface = compiled

    const distinctStatics: Object3D[] = []
    const dynamics: Object3D[] = []
    for (const obj of this.world.objects()) {
      if (
        obj.isTrigger ||
        obj.csg === 'subtract' ||
        !isSolidGeometry3D(obj.geometry) ||
        !obj.collidable
      ) {
        continue
      }
      if (
        obj.mobility === 'static' &&
        !this._hingeByCollider.has(obj) &&
        !this._linearByCollider.has(obj)
      ) {
        if (!compiled.compiledSourceObjects.has(obj)) {
          distinctStatics.push(obj)
        }
      } else {
        dynamics.push(obj)
      }
    }
    this._staticGrid = new StaticBroadphaseGrid3D(
      this.world.width,
      this.world.length,
      distinctStatics,
    )
    this._dynamicColliders = dynamics
    this._indexedRevision = this.world.staticRevision
  }

  /** Computes adaptive CFL substep dt <= substepDt so relative sphere+joint motion never exceeds 3.0 mm */
  private computeSafeCflStep(remainingDt: number): number {
    let maxSphereSpd = 0
    for (let i = 0; i < this._spheres.length; i++) {
      const s = this._spheres[i]
      if (!s.active || s.capture) continue
      const spd = len3(s.vel)
      if (spd > maxSphereSpd) maxSphereSpd = spd
    }

    let maxJointSpd = 0
    for (let i = 0; i < this._hinges.length; i++) {
      const h = this._hinges[i]
      const tipSpd = Math.abs(h.omega) * h.tipRadiusMm
      if (tipSpd > maxJointSpd) maxJointSpd = tipSpd
    }
    for (let i = 0; i < this._linears.length; i++) {
      const l = this._linears[i]
      const spd = Math.abs(l.velocity)
      if (spd > maxJointSpd) maxJointSpd = spd
    }
    for (let i = 0; i < this._strikerList.length; i++) {
      const st = this._strikerList[i]
      const spd = Math.abs(st.velocityMmPerS)
      if (spd > maxJointSpd) maxJointSpd = spd
    }

    const maxRelSpeed = maxSphereSpd + maxJointSpd
    const targetDt =
      maxRelSpeed > 1e-3
        ? Math.min(this.substepDt, MAX_SAFE_STEP_DISP_MM / maxRelSpeed)
        : this.substepDt
    const clampedDt = Math.max(0.00004, targetDt)
    if (remainingDt <= clampedDt * 1.05) return remainingDt
    return clampedDt
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    this.ensureBroadphase()
    const total = Math.min(dt, 10)
    let remaining = total
    let guard = 0
    while (remaining > 1e-9 && guard++ < 250000) {
      const h = this.computeSafeCflStep(remaining)
      this.substep(h)
      remaining -= h
    }
    for (const s of this._spheres) {
      if (s.active) s.syncToObject(total)
    }
  }

  private isOverFloorOpening(x: number, y: number, fz: number): boolean {
    const floorProbe = { x, y, z: fz }
    for (let a = 0; a < this._floorApertures.length; a++) {
      if (this._floorApertures[a].containsPoint3D(floorProbe, 0)) {
        return true
      }
    }
    if (this._compiledSurface) {
      for (let c = 0; c < this._compiledSurface.subtractCutters.length; c++) {
        if (this._compiledSurface.subtractCutters[c].containsPoint3D(floorProbe, 0)) {
          return true
        }
      }
    }
    return false
  }

  private substep(dt: number): void {
    this.time += dt

    // 1. Step all electromechanical coils, joints, strikers & magnetic poles
    for (let i = 0; i < this._hinges.length; i++) this._hinges[i].step(dt)
    for (let i = 0; i < this._linears.length; i++) this._linears[i].step(dt, this.gravity)
    for (let i = 0; i < this._strikerList.length; i++) this._strikerList[i].step(dt)
    for (let i = 0; i < this._magneticPoles.length; i++) this._magneticPoles[i].step(dt)

    // 2. Integrate spheres under 3D gravity, 3D magnetic Kelvin forces & anisotropic eddy braking
    const hasEm = this._magneticPoles.length > 0 || this._eddyZones.length > 0
    for (let i = 0; i < this._spheres.length; i++) {
      const s = this._spheres[i]
      if (!s.active) continue
      s.prevPos.x = s.pos.x
      s.prevPos.y = s.pos.y
      s.prevPos.z = s.pos.z

      if (s.capture) {
        const alpha = 1 - Math.exp(-s.capture.settleRate * dt)
        s.pos = lerp3(s.pos, s.capture.anchor, alpha)
        s.vel.x = s.vel.y = s.vel.z = 0
        continue
      }

      s.vel.x += this.gravity.x * dt
      s.vel.y += this.gravity.y * dt
      s.vel.z += this.gravity.z * dt

      if (hasEm) {
        integrateSphereElectromagnetics3D(
          dt,
          s.pos,
          s.vel,
          s.angVel,
          s.radius,
          s.massKg,
          s.physicalMaterial,
          this._magneticPoles,
          this._eddyZones,
        )
      }

      // Guard only against non-physical numerical overflow (> 250 m/s) — NO 11 m/s game clamp!
      const spdSq = lenSq3(s.vel)
      if (spdSq > SAFETY_SPEED_CEILING_MM_PER_S * SAFETY_SPEED_CEILING_MM_PER_S) {
        const inv = SAFETY_SPEED_CEILING_MM_PER_S / Math.sqrt(spdSq)
        s.vel.x *= inv
        s.vel.y *= inv
        s.vel.z *= inv
      }

      s.pos.x += s.vel.x * dt
      s.pos.y += s.vel.y * dt
      s.pos.z += s.vel.z * dt
    }

    // 3. Collect all 3D contact manifolds (floor, dynamic/jointed colliders, compiled static surface,
    //    distinct static colliders & active RL solenoid striker extensions) and solve coupled PGS!
    for (let i = 0; i < this._spheres.length; i++) {
      const s = this._spheres[i]
      if (!s.active || s.capture) continue
      this._contactConstraints.length = 0

      // 3a. Floor plane manifold contact (with explicit aperture-gated subterranean state!)
      if (this.floorZ !== null) {
        const fz = this.floorZ
        const minCenterZ = fz + s.radius
        const overHole = this.isOverFloorOpening(s.pos.x, s.pos.y, fz)

        if (s.subterranean) {
          // Return to surface state once sphere climbs back out above floorZ
          if (s.pos.z >= fz + s.radius * 0.45 && (!overHole || s.pos.z >= minCenterZ)) {
            s.subterranean = false
          }
        } else if (overHole && s.pos.z < fz + s.radius * 0.35) {
          s.subterranean = true
        }

        if (!s.subterranean && !overHole && s.pos.z < minCenterZ) {
          this.enqueueContactConstraint(
            s,
            null,
            { x: 0, y: 0, z: 1 },
            minCenterZ - s.pos.z,
            { x: s.pos.x, y: s.pos.y, z: fz },
            this.floorSurface,
            Infinity,
            undefined,
            undefined,
          )
        }
      }

      const sphereMargin = 6
      const sphereBox: AABB3D = {
        minX: Math.min(s.prevPos.x, s.pos.x) - s.radius - sphereMargin,
        minY: Math.min(s.prevPos.y, s.pos.y) - s.radius - sphereMargin,
        minZ: Math.min(s.prevPos.z, s.pos.z) - s.radius - sphereMargin,
        maxX: Math.max(s.prevPos.x, s.pos.x) + s.radius + sphereMargin,
        maxY: Math.max(s.prevPos.y, s.pos.y) + s.radius + sphereMargin,
        maxZ: Math.max(s.prevPos.z, s.pos.z) + s.radius + sphereMargin,
      }

      // 3b. Dynamic / jointed colliders (with continuous midplane anti-tunneling guard)
      for (let j = 0; j < this._dynamicColliders.length; j++) {
        const col = this._dynamicColliders[j]
        if (!col.collidable) continue
        if (!aabbIntersects(sphereBox, col.getWorldAABB(), 0.5)) continue
        this.collectObjectContact(s, col)
      }

      // 3c. Compiled unified static 3D surface (up to 4 distinct manifold normals: acute V-wedges & 3-plane corners)
      if (this._compiledSurface && !this._compiledSurface.isEmpty) {
        const contacts = this._compiledSurface.sampleSphereContacts3D(s.pos, s.radius)
        for (let cIdx = 0; cIdx < contacts.length; cIdx++) {
          const c = contacts[cIdx]
          const depth = s.radius - c.signedDistance
          if (depth <= 0) continue
          const mat = resolvePhysicalMaterial3D(c.surface, c.sourceObject.material.kind)
          this.enqueueContactConstraint(
            s,
            c.sourceObject,
            c.normal,
            depth,
            c.closest,
            mat,
            estimateLocalCurvatureRadiusMm(c.sourceObject),
            undefined,
            undefined,
          )
        }
      }

      // 3d. Standalone 'distinct' static broadphase colliders
      this._staticGrid!.querySphere(s.pos, s.radius + 4, this._queryScratch)
      for (let j = 0; j < this._queryScratch.length; j++) {
        const col = this._queryScratch[j]
        if (!col.collidable) continue
        this.collectObjectContact(s, col)
      }

      if (this._contactConstraints.length > 0) {
        this.solveSphereContactManifoldPGS(s, dt)
      }

      // 3e. Apply mass-coupled two-body momentum & tangential spin transfer from any actively stroking striker
      for (let stIdx = 0; stIdx < this._strikerList.length; stIdx++) {
        const st = this._strikerList[stIdx]
        if (st.velocityMmPerS <= 1e-2) continue
        const reach = s.radius + st.extensionMm + 2.5
        if (!aabbIntersects(sphereBox, st.collider.getWorldAABB(), st.extensionMm + 3)) continue
        const sample = st.collider.sampleSurface3D(s.pos)
        if (!sample || sample.signedDistance >= reach) continue
        const mat = resolvePhysicalMaterial3D(st.collider.surface, st.collider.material.kind)
        st.applyStrokeCouplingToSphere(
          s.pos,
          s.vel,
          s.angVel,
          s.massKg,
          sample.normal,
          mat.kineticFriction,
        )
      }
    }

    // 4. Re-enforce rigid non-subterranean floor support after 3D joint/wedge depenetration
    if (this.floorZ !== null) {
      const fz = this.floorZ
      for (let i = 0; i < this._spheres.length; i++) {
        const s = this._spheres[i]
        if (!s.active || s.capture || s.subterranean) continue
        const minCenterZ = fz + s.radius
        if (s.pos.z < minCenterZ && !this.isOverFloorOpening(s.pos.x, s.pos.y, fz)) {
          s.pos.z = minCenterZ
          if (s.vel.z < 0) s.vel.z = 0
        }
      }
    }

    // 5. Full 3D frictional sphere-vs-sphere collisions (with spin/throw transfer & Thornton restitution)
    for (let i = 0; i < this._spheres.length; i++) {
      const a = this._spheres[i]
      if (!a.active) continue
      for (let j = i + 1; j < this._spheres.length; j++) {
        const b = this._spheres[j]
        if (!b.active) continue
        this.collideSpheres(a, b, dt)
      }
    }

    // 6. Plane gates (including 1-way mechanical check gates) & 3D trigger sensors
    this.evaluatePlaneGates(dt)
    this.evaluateTriggers(dt)
  }

  private collectObjectContact(s: RigidSphere3D, col: Object3D): void {
    const sample = col.sampleSurface3D(s.pos)
    if (!sample) return

    // Fast continuous TOI / thin-plate midplane crossing guard:
    let normal = sample.normal
    let closest = sample.closest
    let signedDist = sample.signedDistance

    const stepDelta = sub3(s.pos, s.prevPos)
    const stepLen2 = lenSq3(stepDelta)
    if (stepLen2 > 0.25 && signedDist < s.radius + 4) {
      const prevSample = col.sampleSurface3D(s.prevPos)
      if (prevSample) {
        if (
          signedDist < s.radius &&
          dot3(prevSample.normal, sample.normal) < -0.2 &&
          dot3(stepDelta, prevSample.normal) < 0
        ) {
          normal = prevSample.normal
          closest = prevSample.closest
          signedDist = dot3(sub3(s.pos, closest), normal)
        } else if (signedDist >= s.radius && prevSample.signedDistance >= s.radius) {
          const midPt = lerp3(s.prevPos, s.pos, 0.5)
          const midSample = col.sampleSurface3D(midPt)
          if (midSample && midSample.signedDistance < s.radius) {
            normal = dot3(stepDelta, prevSample.normal) < 0 ? prevSample.normal : midSample.normal
            closest = midSample.closest
            signedDist = Math.min(midSample.signedDistance, dot3(sub3(s.pos, closest), normal))
          }
        }
      }
    }

    if (signedDist >= s.radius) return

    const depth = s.radius - signedDist
    const hinge = this._hingeByCollider.get(col)
    const linear = hinge ? undefined : this._linearByCollider.get(col)
    const mat = resolvePhysicalMaterial3D(col.surface, col.material.kind)

    this.enqueueContactConstraint(
      s,
      col,
      normal,
      depth,
      closest,
      mat,
      estimateLocalCurvatureRadiusMm(col),
      hinge,
      linear,
    )
  }

  private enqueueContactConstraint(
    s: RigidSphere3D,
    col: Object3D | null,
    rawNormal: Vec3,
    depth: number,
    contactPoint: Vec3,
    colliderMat: ResolvedPhysicalMaterial3D,
    colliderRadiusMm: number,
    hinge?: HingeJoint3D,
    linear?: LinearJoint3D,
  ): void {
    const n = norm3(rawNormal)

    for (let i = 0; i < this._contactConstraints.length; i++) {
      const existing = this._contactConstraints[i]
      if (existing.collider === col && dot3(existing.normal, n) > 0.94) {
        if (depth > existing.depth) {
          existing.depth = depth
          existing.normal = n
          existing.contactPoint = contactPoint
        }
        return
      }
    }

    const { t1, t2 } = buildOrthonormalTangentBasis(n)
    const pair = combinePairwiseMaterial3D(
      s.physicalMaterial,
      s.radius,
      colliderMat,
      colliderRadiusMm,
    )

    let c0 = 0,
      c1 = 0,
      c2 = 0,
      kHinge = 0
    let u0 = 0,
      u1 = 0,
      u2 = 0,
      kLinear = 0
    let vSurf: Vec3 = { x: 0, y: 0, z: 0 }

    if (hinge) {
      const hAxis = hinge.worldAxis
      const hR = sub3(contactPoint, hinge.worldPivot)
      const crossAR = cross3(hAxis, hR)
      vSurf = scale3(crossAR, hinge.omega)
      c0 = dot3(crossAR, n)
      c1 = dot3(crossAR, t1)
      c2 = dot3(crossAR, t2)
      const blocked = (hinge.atMinStop && c0 > 0) || (hinge.atMaxStop && c0 < 0)
      kHinge = blocked ? 0 : s.massKg / hinge.inertiaKgMm2
    } else if (linear) {
      const lAxis = linear.worldAxis
      vSurf = scale3(lAxis, linear.velocity)
      u0 = dot3(lAxis, n)
      u1 = dot3(lAxis, t1)
      u2 = dot3(lAxis, t2)
      const blocked = (linear.atMinStop && u0 > 0) || (linear.atMaxStop && u0 < 0)
      kLinear = blocked ? 0 : s.massKg / linear.massKg
    }

    const K00 = 1 + kHinge * c0 * c0 + kLinear * u0 * u0
    const K01 = kHinge * c0 * c1 + kLinear * u0 * u1
    const K02 = kHinge * c0 * c2 + kLinear * u0 * u2
    const K11 = 3.5 + kHinge * c1 * c1 + kLinear * u1 * u1
    const K12 = kHinge * c1 * c2 + kLinear * u1 * u2
    const K22 = 3.5 + kHinge * c2 * c2 + kLinear * u2 * u2

    const vPatch = add3(s.vel, cross3(n, s.angVel))
    const vRel = sub3(vPatch, vSurf)
    const vn = dot3(vRel, n)
    const closing = Math.max(0, -vn)
    const e = closing > 0 ? evaluatePairwiseRestitution3D(pair, closing) : 0
    const targetVn = e * closing

    this._contactConstraints.push({
      sphere: s,
      collider: col,
      normal: n,
      t1,
      t2,
      contactPoint,
      depth,
      pair,
      hinge,
      linear,
      c0,
      c1,
      c2,
      kHinge,
      u0,
      u1,
      u2,
      kLinear,
      K00,
      K01,
      K02,
      K11,
      K12,
      K22,
      targetVn,
      initialClosingSpeed: closing,
      jN: 0,
      jT1: 0,
      jT2: 0,
    })
  }

  /**
   * Resolves positional depenetration (with exact clamped-stop remainder transfer!),
   * runs 4-iteration Projected Gauss-Seidel (PGS) across the full 3x3 coupled Delassus
   * multi-contact manifold, and applies Hertzian pivoting friction + rolling resistance.
   */
  private solveSphereContactManifoldPGS(s: RigidSphere3D, dt: number): void {
    const constraints = this._contactConstraints
    const count = constraints.length

    // 1. Remainder-preserving positional depenetration (2 Gauss-Seidel passes for acute V-wedges)
    const posPasses = count > 1 ? 2 : 1
    for (let pass = 0; pass < posPasses; pass++) {
      for (let i = 0; i < count; i++) {
        const c = constraints[i]
        // Re-project remaining overlap along c.normal in case earlier contacts already lifted sphere
        const currentShift =
          pass === 0
            ? 0
            : dot3(sub3(s.pos, c.contactPoint), c.normal) - (s.radius - c.depth)
        const activeDepth = pass === 0 ? c.depth : c.depth - currentShift
        if (activeDepth <= 1e-6) continue

        let resolvedByJoint = 0
        if (c.hinge && c.kHinge > 0) {
          const prevAngle = c.hinge.angle
          const desiredDeltaAngle = -(activeDepth * c.c0 * c.kHinge) / c.K00
          c.hinge.setAngle(prevAngle + desiredDeltaAngle)
          const actualDeltaAngle = c.hinge.angle - prevAngle
          resolvedByJoint = -c.c0 * actualDeltaAngle

          // If the joint clamped hard against minAngle/maxAngle during depenetration,
          // mark it rigid (kHinge = 0) in the velocity Delassus matrix so no velocity leaks into the stop!
          if (Math.abs(actualDeltaAngle) < Math.abs(desiredDeltaAngle) * 0.5) {
            c.kHinge = 0
            c.K00 = 1
            c.K01 = 0
            c.K02 = 0
            c.K11 = 3.5
            c.K12 = 0
            c.K22 = 3.5
          }
        } else if (c.linear && c.kLinear > 0) {
          const prevOff = c.linear.offset
          const savedVel = c.linear.velocity
          const desiredDeltaOff = -(activeDepth * c.u0 * c.kLinear) / c.K00
          c.linear.setOffsetImmediate(prevOff + desiredDeltaOff)
          c.linear.velocity = savedVel
          const actualDeltaOff = c.linear.offset - prevOff
          resolvedByJoint = -c.u0 * actualDeltaOff

          if (Math.abs(actualDeltaOff) < Math.abs(desiredDeltaOff) * 0.5) {
            c.kLinear = 0
            c.K00 = 1
            c.K01 = 0
            c.K02 = 0
            c.K11 = 3.5
            c.K12 = 0
            c.K22 = 3.5
          }
        }

        // Exact unclamped remainder transfers 100% onto the sphere (zero unresolved stop penetration!)
        const remainingDepth = Math.max(0, activeDepth - Math.max(0, resolvedByJoint))
        if (remainingDepth > 0) {
          s.pos.x += c.normal.x * remainingDepth
          s.pos.y += c.normal.y * remainingDepth
          s.pos.z += c.normal.z * remainingDepth
        }
      }
    }

    // 2. Multi-Contact Projected Gauss-Seidel (PGS) Velocity Solver over Full 3x3 Coupled Delassus K
    const sweeps = count > 1 ? PGS_VELOCITY_ITERATIONS : 1
    for (let iter = 0; iter < sweeps; iter++) {
      for (let i = 0; i < count; i++) {
        const c = constraints[i]
        this.solveSingleDelassusContactStep(c)
      }
    }

    // 3. Post-impulse Hertzian Pivoting/Drilling Spin Friction (ω·n), Rolling Resistance (C_rr),
    //    Switch-Deflection RL Solenoid Striker Triggering & Contact Event Callbacks
    for (let i = 0; i < count; i++) {
      const c = constraints[i]
      if (c.jN > 1e-7) {
        this.applyHertzianSpinAndRollingDissipation(s, c, dt)
      }
      if (c.collider) {
        const effectiveClosing = Math.max(c.initialClosingSpeed, c.jN)
        this.triggerColliderBehavior(s, c.collider, c.contactPoint, c.normal, effectiveClosing)
      }
    }
  }

  /**
   * Solves one PGS update on contact `c` using the exact 3x3 coupled Delassus matrix K
   * (including off-diagonal normal-tangential joint coupling K01, K02, K12) and the 2D
   * Moreau maximum-dissipation Coulomb friction cone.
   */
  private solveSingleDelassusContactStep(c: SphereContactConstraint3D): void {
    const s = c.sphere
    let vSurf: Vec3 = { x: 0, y: 0, z: 0 }
    if (c.hinge) {
      const crossAR = cross3(c.hinge.worldAxis, sub3(c.contactPoint, c.hinge.worldPivot))
      vSurf = scale3(crossAR, c.hinge.omega)
    } else if (c.linear) {
      vSurf = scale3(c.linear.worldAxis, c.linear.velocity)
    }

    // Current relative contact-patch velocity in [n, t1, t2]
    const vPatch = add3(s.vel, cross3(c.normal, s.angVel))
    const vRel = sub3(vPatch, vSurf)
    const vnCurr = dot3(vRel, c.normal)
    const vt1Curr = dot3(vRel, c.t1)
    const vt2Curr = dot3(vRel, c.t2)

    // Remove previously accumulated impulse c.j to form the un-impulsed baseline velocity vBase
    // (since vCurr = vBase + K * j_old => vBase = vCurr - K * j_old)
    const vBase0 = vnCurr - (c.K00 * c.jN + c.K01 * c.jT1 + c.K02 * c.jT2)
    const vBase1 = vt1Curr - (c.K01 * c.jN + c.K11 * c.jT1 + c.K12 * c.jT2)
    const vBase2 = vt2Curr - (c.K02 * c.jN + c.K12 * c.jT1 + c.K22 * c.jT2)

    const rhs0 = c.targetVn - vBase0
    const rhs1 = -vBase1
    const rhs2 = -vBase2

    // Step A: Exact 3x3 analytical solve for sticking contact K * j_stick = rhs
    const m00 = c.K11 * c.K22 - c.K12 * c.K12
    const m01 = c.K02 * c.K12 - c.K01 * c.K22
    const m02 = c.K01 * c.K12 - c.K02 * c.K11
    const detK = c.K00 * m00 + c.K01 * m01 + c.K02 * m02

    let nextJN = 0
    let nextJT1 = 0
    let nextJT2 = 0
    let solved = false

    if (detK > 1e-8) {
      const invDet = 1 / detK
      const jStick0 = (m00 * rhs0 + m01 * rhs1 + m02 * rhs2) * invDet
      if (jStick0 >= 0) {
        const m11 = c.K00 * c.K22 - c.K02 * c.K02
        const m12 = c.K02 * c.K01 - c.K00 * c.K12
        const m22 = c.K00 * c.K11 - c.K01 * c.K01
        const jStick1 = (m01 * rhs0 + m11 * rhs1 + m12 * rhs2) * invDet
        const jStick2 = (m02 * rhs0 + m12 * rhs1 + m22 * rhs2) * invDet
        const tanMag = Math.hypot(jStick1, jStick2)
        if (tanMag <= c.pair.staticFriction * jStick0 + 1e-9) {
          nextJN = jStick0
          nextJT1 = jStick1
          nextJT2 = jStick2
          solved = true
        }
      } else if (rhs0 <= 0) {
        // Separating without normal push
        nextJN = 0
        nextJT1 = 0
        nextJT2 = 0
        solved = true
      }
    }

    // Step B: 2D Dynamic Coulomb Cone Solver (Moreau maximum-dissipation aligned with post-impulse slip!)
    if (!solved) {
      const muK = c.pair.kineticFriction
      if (muK <= 1e-7) {
        nextJN = Math.max(0, rhs0 / c.K00)
        nextJT1 = 0
        nextJT2 = 0
      } else {
        // Contraction step size 1 / λ_max(K_tt) in Euclidean tangent plane
        const halfTr = 0.5 * (c.K11 + c.K22)
        const halfDiff = 0.5 * (c.K11 - c.K22)
        const invLambdaT = 1 / (halfTr + Math.hypot(halfDiff, c.K12))

        let jn = Math.max(0, rhs0 / c.K00)
        let jt1 = c.jT1
        let jt2 = c.jT2
        // Warm-clamp initial tangential guess inside dynamic cone
        const initMag = Math.hypot(jt1, jt2)
        if (initMag > muK * jn && initMag > 1e-12) {
          const sScale = (muK * jn) / initMag
          jt1 *= sScale
          jt2 *= sScale
        }

        for (let k = 0; k < DELASSUS_CONE_ITERATIONS; k++) {
          jn = Math.max(0, (rhs0 - c.K01 * jt1 - c.K02 * jt2) / c.K00)
          const vt1Plus = vBase1 + c.K01 * jn + c.K11 * jt1 + c.K12 * jt2
          const vt2Plus = vBase2 + c.K02 * jn + c.K12 * jt1 + c.K22 * jt2
          let cand1 = jt1 - invLambdaT * vt1Plus
          let cand2 = jt2 - invLambdaT * vt2Plus
          const coneR = muK * jn
          const candMag = Math.hypot(cand1, cand2)
          if (candMag > coneR) {
            if (candMag > 1e-12) {
              const scale = coneR / candMag
              cand1 *= scale
              cand2 *= scale
            } else {
              cand1 = 0
              cand2 = 0
            }
          }
          jt1 = cand1
          jt2 = cand2
        }
        nextJN = jn
        nextJT1 = jt1
        nextJT2 = jt2
      }
    }

    const dJN = nextJN - c.jN
    const dJT1 = nextJT1 - c.jT1
    const dJT2 = nextJT2 - c.jT2
    if (Math.abs(dJN) < 1e-11 && Math.abs(dJT1) < 1e-11 && Math.abs(dJT2) < 1e-11) {
      return
    }

    c.jN = nextJN
    c.jT1 = nextJT1
    c.jT2 = nextJT2

    // World-space incremental velocity impulse ΔJ = dJN * n + dJT1 * t1 + dJT2 * t2
    const jx = c.normal.x * dJN + c.t1.x * dJT1 + c.t2.x * dJT2
    const jy = c.normal.y * dJN + c.t1.y * dJT1 + c.t2.y * dJT2
    const jz = c.normal.z * dJN + c.t1.z * dJT1 + c.t2.z * dJT2

    s.vel.x += jx
    s.vel.y += jy
    s.vel.z += jz

    // Sphere rotational impulse Δw = (5/2) * (ΔJ × n) = 2.5 * (dJT1 * (t1 × n) + dJT2 * (t2 × n))
    // Recall n × t1 = t2 => t1 × n = -t2 and t2 × n = +t1!
    const dwX = 2.5 * (dJT2 * c.t1.x - dJT1 * c.t2.x)
    const dwY = 2.5 * (dJT2 * c.t1.y - dJT1 * c.t2.y)
    const dwZ = 2.5 * (dJT2 * c.t1.z - dJT1 * c.t2.z)
    s.angVel.x += dwX
    s.angVel.y += dwY
    s.angVel.z += dwZ

    // Equal-and-opposite joint recoil impulse!
    if (c.hinge && c.kHinge > 0) {
      c.hinge.omega -= c.kHinge * (c.c0 * dJN + c.c1 * dJT1 + c.c2 * dJT2)
    } else if (c.linear && c.kLinear > 0) {
      c.linear.velocity -= c.kLinear * (c.u0 * dJN + c.u1 * dJT1 + c.u2 * dJT2)
    }
  }

  /**
   * Applies Hertzian contact-patch pivoting/drilling spin friction (ω·n) and rolling
   * resistance (C_rr) proportional to normal impulse c.jN.
   */
  private applyHertzianSpinAndRollingDissipation(
    s: RigidSphere3D,
    c: SphereContactConstraint3D,
    dt: number,
  ): void {
    const n = c.normal
    const normalForceEstN = dt > 1e-7 ? (s.massKg * (c.jN * 1e-3)) / dt : 0
    const contourRadiusMm = computeContactPatchRadiusMm3D(
      c.pair,
      Math.max(c.initialClosingSpeed, c.jN),
      normalForceEstN,
    )

    // 1. Hertzian Pivoting / Drilling Spin Friction around contact normal n:
    //    |Δw_n|_max = (15π / 32) * μ_k * (a_eff / R) * j_n
    let vSpinRelativeN = dot3(s.angVel, n)
    if (c.hinge) {
      vSpinRelativeN -= s.radius * c.hinge.omega * dot3(c.hinge.worldAxis, n)
    }
    if (Math.abs(vSpinRelativeN) > 1e-7 && c.pair.kineticFriction > 0 && contourRadiusMm > 0) {
      const maxPivotDelta =
        ((15 * Math.PI) / 32) * c.pair.kineticFriction * (contourRadiusMm / s.radius) * c.jN
      const deltaWn = -Math.sign(vSpinRelativeN) * Math.min(Math.abs(vSpinRelativeN), maxPivotDelta)
      s.angVel.x += n.x * deltaWn
      s.angVel.y += n.y * deltaWn
      s.angVel.z += n.z * deltaWn

      // Equal-and-opposite pivoting torque reaction onto HingeJoint3D!
      if (c.hinge && c.kHinge > 0) {
        const axisDotN = dot3(c.hinge.worldAxis, n)
        c.hinge.omega -= 0.4 * s.radius * c.kHinge * deltaWn * axisDotN
      }
    }

    // 2. Rolling Resistance (C_rr): retards rolling tangential translation & transverse spin
    const crr = c.pair.rollingResistance
    if (crr > 0) {
      const maxRollDelta = crr * c.jN
      const vn = dot3(s.vel, n)
      const vTan = sub3(s.vel, scale3(n, vn))
      const vTanSpd = len3(vTan)
      if (vTanSpd > 1e-7) {
        const dv = Math.min(vTanSpd, maxRollDelta)
        const scale = dv / vTanSpd
        s.vel.x -= vTan.x * scale
        s.vel.y -= vTan.y * scale
        s.vel.z -= vTan.z * scale
      }

      const wn = dot3(s.angVel, n)
      const wPerp = sub3(s.angVel, scale3(n, wn))
      const wPerpSpd = len3(wPerp)
      if (wPerpSpd > 1e-7) {
        const dw = Math.min(wPerpSpd, maxRollDelta)
        const scale = dw / wPerpSpd
        s.angVel.x -= wPerp.x * scale
        s.angVel.y -= wPerp.y * scale
        s.angVel.z -= wPerp.z * scale
      }
    }
  }

  private triggerColliderBehavior(
    s: RigidSphere3D,
    col: Object3D,
    contactPoint: Vec3,
    normal: Vec3,
    closingSpeed: number,
  ): void {
    // 1. Physical leaf-switch deflection triggers the RL SolenoidStriker3D coil!
    const striker = this._strikers.get(col)
    if (striker) {
      striker.notifySwitchContact(closingSpeed)
    }

    const behavior = this._behaviors.get(col)
    if (!behavior) return

    if (behavior.onContact && closingSpeed > 12) {
      const key = `${s.object.id}:${col.id}`
      const prevT = this._lastContactCallbackTime.get(key) ?? -Infinity
      if (this.time - prevT >= 0.018) {
        this._lastContactCallbackTime.set(key, this.time)
        behavior.onContact({
          sphere: s,
          collider: col,
          point: contactPoint,
          normal,
          closingSpeed,
          time: this.time,
        })
      }
    }
  }

  /**
   * Full 3D frictional sphere-vs-sphere impact solver:
   * - Pairwise Hertz-Thornton elastoplastic / viscoelastic velocity-dependent restitution e(v_n)
   * - Relative patch slip (v_a - v_b) + n × (w_a + w_b) updating BOTH spheres' 3D angular velocities
   *   (gear/cut-shot throw transfer, eliminating Newton-cradle ghost-follow!)
   * - Exact conservation of total 3D linear momentum and total 3D angular momentum
   * - Pairwise Hertzian pivoting/drilling spin transfer around n
   */
  private collideSpheres(a: RigidSphere3D, b: RigidSphere3D, dt: number): void {
    const minDist = a.radius + b.radius
    const dx = a.pos.x - b.pos.x
    const dy = a.pos.y - b.pos.y
    const dz = a.pos.z - b.pos.z
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 >= minDist * minDist || d2 < 1e-12) return

    const fixedA = a.capture !== null
    const fixedB = b.capture !== null
    if (fixedA && fixedB) return

    const d = Math.sqrt(d2)
    const n: Vec3 = { x: dx / d, y: dy / d, z: dz / d } // Points from B toward A
    const overlap = minDist - d

    if (fixedA || fixedB) {
      const free = fixedA ? b : a
      const held = fixedA ? a : b
      const sign = fixedA ? -1 : 1
      const freeNormal = { x: sign * n.x, y: sign * n.y, z: sign * n.z }
      this._contactConstraints.length = 0
      this.enqueueContactConstraint(
        free,
        held.object,
        freeNormal,
        overlap,
        add3(free.pos, scale3(freeNormal, -free.radius)),
        held.physicalMaterial,
        held.radius,
      )
      this.solveSphereContactManifoldPGS(free, dt)
      return
    }

    const invMa = 1 / a.massKg
    const invMb = 1 / b.massKg
    const invMSum = invMa + invMb
    const shareA = invMa / invMSum
    const shareB = invMb / invMSum

    // 1. Mass-weighted positional depenetration
    a.pos.x += n.x * overlap * shareA
    a.pos.y += n.y * overlap * shareA
    a.pos.z += n.z * overlap * shareA
    b.pos.x -= n.x * overlap * shareB
    b.pos.y -= n.y * overlap * shareB
    b.pos.z -= n.z * overlap * shareB

    // 2. Relative surface velocity at the contact patch: (v_a - v_b) + n × (w_a + w_b)
    const relLin = sub3(a.vel, b.vel)
    const sumW = add3(a.angVel, b.angVel)
    const vRel = add3(relLin, cross3(n, sumW))
    const vn = dot3(vRel, n)
    if (vn >= 0) return

    const closing = -vn
    const pair = combinePairwiseMaterial3D(
      a.physicalMaterial,
      a.radius,
      b.physicalMaterial,
      b.radius,
    )
    const e = evaluatePairwiseRestitution3D(pair, closing)

    // Normal momentum impulse P_n (in kg·mm/s)
    const pNormal = ((1 + e) * closing) / invMSum

    // 3. 2D Coulomb Friction Cone on tangential patch slip
    const vTan = sub3(vRel, scale3(n, vn))
    const tanSpd = len3(vTan)
    let pTan: Vec3 = { x: 0, y: 0, z: 0 }

    if (tanSpd > 1e-9 && (pair.staticFriction > 0 || pair.kineticFriction > 0)) {
      // Δv_rel,t = (7/2) * invMSum * P_t
      const pStickMag = tanSpd / (3.5 * invMSum)
      const pMag =
        pStickMag <= pair.staticFriction * pNormal
          ? pStickMag
          : pair.kineticFriction * pNormal
      pTan = scale3(vTan, -pMag / tanSpd)
    }

    const px = n.x * pNormal + pTan.x
    const py = n.y * pNormal + pTan.y
    const pz = n.z * pNormal + pTan.z
    const P: Vec3 = { x: px, y: py, z: pz }

    // Apply equal-and-opposite linear momentum ±P
    a.vel.x += px * invMa
    a.vel.y += py * invMa
    a.vel.z += pz * invMa
    b.vel.x -= px * invMb
    b.vel.y -= py * invMb
    b.vel.z -= pz * invMb

    // Apply rotational impulse Δw_i = (5 / (2 m_i)) * (P × n) to BOTH spheres (same torque sign!)
    const pCrossN = cross3(P, n)
    const kSpinA = 2.5 * invMa
    const kSpinB = 2.5 * invMb
    a.angVel.x += pCrossN.x * kSpinA
    a.angVel.y += pCrossN.y * kSpinA
    a.angVel.z += pCrossN.z * kSpinA
    b.angVel.x += pCrossN.x * kSpinB
    b.angVel.y += pCrossN.y * kSpinB
    b.angVel.z += pCrossN.z * kSpinB

    // 4. Pairwise Hertzian pivoting/drilling spin transfer around n (conserving L·n!)
    const omegaAn = dot3(a.angVel, n) / a.radius
    const omegaBn = dot3(b.angVel, n) / b.radius
    const relOmegaN = omegaAn - omegaBn
    if (Math.abs(relOmegaN) > 1e-6 && pair.kineticFriction > 0) {
      const normalForceEstN = dt > 1e-7 ? (pNormal * 1e-3) / dt : 0
      const aHMm = computeContactPatchRadiusMm3D(pair, closing, normalForceEstN)
      if (aHMm > 0) {
        // Rotational inertia I_i = 0.4 * m_i * R_i^2 (in kg·mm²)
        const invIa = 1 / (0.4 * a.massKg * a.radius * a.radius)
        const invIb = 1 / (0.4 * b.massKg * b.radius * b.radius)
        const stickTorqueImpKgMm2PerS = Math.abs(relOmegaN) / (invIa + invIb)
        const maxHertzTorqueImpKgMm2PerS =
          ((3 * Math.PI) / 16) * pair.kineticFriction * aHMm * pNormal
        const torqueImp =
          -Math.sign(relOmegaN) * Math.min(stickTorqueImpKgMm2PerS, maxHertzTorqueImpKgMm2PerS)
        const dWa = a.radius * torqueImp * invIa
        const dWb = -b.radius * torqueImp * invIb
        a.angVel.x += n.x * dWa
        a.angVel.y += n.y * dWa
        a.angVel.z += n.z * dWa
        b.angVel.x += n.x * dWb
        b.angVel.y += n.y * dWb
        b.angVel.z += n.z * dWb
      }
    }
  }

  private evaluatePlaneGates(dt: number): void {
    if (this._planeGates.length === 0) return
    const checkMat = PHYSICAL_MATERIAL_PRESETS.metal
    for (let g = 0; g < this._planeGates.length; g++) {
      const gate = this._planeGates[g]
      const n = gate.normal
      const upRef = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 }
      const right = norm3(cross3(n, upRef))
      const up = cross3(right, n)
      const hh = gate.halfHeight ?? 24

      for (let i = 0; i < this._spheres.length; i++) {
        const s = this._spheres[i]
        if (!s.active || s.capture) continue
        const dPrev = dot3(sub3(s.prevPos, gate.origin), n)
        const dCurr = dot3(sub3(s.pos, gate.origin), n)

        if (gate.oneWayBlockReverse) {
          const relCurr = sub3(s.pos, gate.origin)
          if (
            Math.abs(dot3(relCurr, right)) <= gate.halfWidth + s.radius * 0.5 &&
            Math.abs(dot3(relCurr, up)) <= hh + s.radius * 0.5
          ) {
            if (dPrev >= 0 && dCurr < s.radius && dot3(s.vel, n) < 0) {
              this._contactConstraints.length = 0
              this.enqueueContactConstraint(
                s,
                null,
                n,
                Math.max(0, s.radius - dCurr),
                sub3(s.pos, scale3(n, dCurr)),
                checkMat,
                Infinity,
              )
              this.solveSphereContactManifoldPGS(s, dt)
              continue
            }
          }
        }

        if ((dPrev < 0 && dCurr >= 0) || (dPrev >= 0 && dCurr < 0)) {
          const denom = Math.abs(dPrev - dCurr)
          const t = denom > 1e-9 ? Math.abs(dPrev) / denom : 0.5
          const hitPt = lerp3(s.prevPos, s.pos, t)
          const rel = sub3(hitPt, gate.origin)
          if (Math.abs(dot3(rel, right)) <= gate.halfWidth && Math.abs(dot3(rel, up)) <= hh) {
            const dir: 1 | -1 = dCurr >= dPrev ? 1 : -1
            if (dir === -1 && gate.oneWayBlockReverse) continue
            gate.onCross?.(s, dir, Math.abs(dot3(s.vel, n)), this.time)
          }
        }
      }
    }
  }

  private evaluateTriggers(dt: number): void {
    if (this._triggers.size === 0) return
    for (const [vol, entry] of this._triggers.entries()) {
      for (let i = 0; i < this._spheres.length; i++) {
        const s = this._spheres[i]
        const hit = s.active && vol.containsPoint3D(s.pos, s.radius * 0.35)
        const wasInside = entry.inside.has(s)
        if (hit && !wasInside) {
          entry.inside.add(s)
          entry.cb.onEnter?.(s, vol, this.time)
        } else if (hit && wasInside) {
          entry.cb.onStay?.(s, vol, dt, this.time)
        } else if (!hit && wasInside) {
          entry.inside.delete(s)
          entry.cb.onExit?.(s, vol, this.time)
        }
      }
    }
  }

  /**
   * Sweeps all bounded HingeJoint3D and LinearJoint3D actuators across their
   * kinematic ranges [min..max] to detect any 3D moving-body collisions against
   * static or adjacent geometry in World3D, restoring live joint poses afterward.
   */
  auditSweptJointOverlaps3D(samplesPerJoint = 5, tolerance = 0.4) {
    const savedHinge = this._hinges.map((h) => h.angle)
    const savedLinear = this._linears.map((l) => l.offset)
    const seenPairs = new Map<string, ReturnType<World3D['findOverlaps3D']>[number]>()

    const recordCurrent = () => {
      for (const ov of this.world.findOverlaps3D({ tolerance })) {
        const idA = ov.objectA.id < ov.objectB.id ? ov.objectA.id : ov.objectB.id
        const idB = ov.objectA.id < ov.objectB.id ? ov.objectB.id : ov.objectA.id
        const key = `${idA}::${idB}`
        const prev = seenPairs.get(key)
        if (!prev || ov.penetration > prev.penetration) {
          seenPairs.set(key, ov)
        }
      }
    }

    try {
      recordCurrent()
      const n = Math.max(2, samplesPerJoint)

      for (const h of this._hinges) {
        const lo = Number.isFinite(h.minAngle) ? h.minAngle : 0
        const hi = Number.isFinite(h.maxAngle) ? h.maxAngle : Math.PI * 2
        for (let i = 0; i <= n; i++) {
          h.setAngle(lo + ((hi - lo) * i) / n)
          recordCurrent()
        }
      }

      for (const l of this._linears) {
        for (let i = 0; i <= n; i++) {
          const off = l.minOffset + ((l.maxOffset - l.minOffset) * i) / n
          l.object.setPosition(
            l.basePosition.x + l.axis.x * off,
            l.basePosition.y + l.axis.y * off,
            l.basePosition.z + l.axis.z * off,
          )
          recordCurrent()
        }
      }
    } finally {
      this._hinges.forEach((h, idx) => h.setAngle(savedHinge[idx]))
      this._linears.forEach((l, idx) => {
        const off = savedLinear[idx]
        l.offset = off
        l.object.setPosition(
          l.basePosition.x + l.axis.x * off,
          l.basePosition.y + l.axis.y * off,
          l.basePosition.z + l.axis.z * off,
        )
      })
    }

    return Array.from(seenPairs.values())
  }
}

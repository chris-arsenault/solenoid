// General-purpose 3D rigid-body sphere, collider, revolute/hinge joint,
// prismatic/linear joint, sensor, and force/impulse physics solver operating
// directly on World3D objects. Zero declarative DSL or hardcoded pinball templates.

import {
  type AABB3D,
  CompiledStaticSurface3D,
  Object3D,
  type Quat,
  type Vec3,
  World3D,
  aabbIntersects,
  add3,
  clampScalar,
  cross3,
  dot3,
  getCompiledRibbon,
  isSolidGeometry3D,
  len3,
  lenSq3,
  lerp3,
  norm3,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  scale3,
  sub3,
} from './world3d'

export const DEFAULT_SUBSTEP_DT = 0.001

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
  massKg?: number
  material?: Object3D['material']
}

export interface SphereCaptureState3D {
  anchor: Vec3
  settleRate: number
}

export class RigidSphere3D {
  readonly object: Object3D
  readonly radius: number
  readonly massKg: number
  /** World-space position in mm (mirrored onto object.localPosition) */
  pos: Vec3
  /** World-space linear velocity in mm/s */
  vel: Vec3
  /** Surface-scaled angular velocity (ω * radius) in mm/s */
  angVel: Vec3
  /** Previous substep position for continuous plane-crossing sensors */
  prevPos: Vec3
  /** Optional kinematic capture pocket hold */
  capture: SphereCaptureState3D | null = null
  active = true

  constructor(world: World3D, init: RigidSphereInit3D = {}) {
    const r = init.radius ?? (init.object?.geometry.kind === 'sphere' ? init.object.geometry.radius : 13.5)
    this.radius = r
    this.massKg = init.massKg ?? 0.08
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
      this.setPosition(this.capture.anchor.x, this.capture.anchor.y, this.capture.anchor.z)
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
  /** Active target angle when energized (for solenoid/servo paddles & diverters) */
  activeAngle?: number
  /** Rotational inertia in kg·m² (default 0.000045 kg·m², typical solid bat/paddle) */
  inertiaKgM2?: number
  /** Return spring torque in N·m or spring stiffness N·m/rad */
  returnTorqueNm?: number
  springStiffnessNmPerRad?: number
  /** Solenoid/motor peak torque in N·m when energized */
  driveTorqueNm?: number
  /** Coil inductive rise time constant in seconds (0 = instant servo torque) */
  coilRiseSeconds?: number
  /** Viscous rotational damping in 1/s */
  damping?: number
  /** Restitution against angular hard stops (default 0) */
  stopBounce?: number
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
  damping: number
  stopBounce: number
  energized = false
  private _coilCurrent = 0
  private _holding = false
  private _spinAccumulator = 0
  private _totalSpinSteps = 0
  private readonly _spinStepRad: number
  readonly onSpinStep?: (direction: 1 | -1, totalSteps: number, joint: HingeJoint3D) => void

  constructor(init: HingeJointInit3D) {
    this.id = init.id ?? `hinge_${init.object.id}`
    this.object = init.object
    this.enableKinematicSubtree(this.object)
    this.localAxis = norm3(init.axis ?? { x: 0, y: 0, z: 1 })
    this.baseRotation = init.baseRotation ? quatNormalize(init.baseRotation) : { ...init.object.localRotation }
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
    this.damping = init.damping ?? 3.5
    this.stopBounce = init.stopBounce ?? 0
    this._spinStepRad = init.spinStepRadians ?? Math.PI
    this.onSpinStep = init.onSpinStep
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
    return Number.isFinite(this.minAngle) && this.angle <= this.minAngle + 1e-5 && this.omega <= 1e-4
  }

  get atMaxStop(): boolean {
    return Number.isFinite(this.maxAngle) && this.angle >= this.maxAngle - 1e-5 && this.omega >= -1e-4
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

  setAngle(angleRad: number): this {
    this.angle = clampScalar(angleRad, this.minAngle, this.maxAngle)
    this.applyTransform()
    return this
  }

  step(dt: number): void {
    const prevAngle = this.angle
    // 1 N·m = 1e6 kg·mm²/s², so angular acceleration α (rad/s²) = (TorqueNm * 1e6) / inertiaKgMm2
    let torqueNm = 0

    if (this.driveTorqueNm > 0) {
      const targetAngle = this.energized ? this.activeAngle : this.restAngle
      const dirToActive = Math.sign(this.activeAngle - this.restAngle) || 1
      if (!this.energized) this._holding = false
      const targetCurrent = this.energized ? (this._holding ? 0.24 : 1) : 0
      if (this.coilRiseSeconds > 1e-5) {
        const tau = this.energized && !this._holding ? this.coilRiseSeconds : 0.0025
        this._coilCurrent += (targetCurrent - this._coilCurrent) * (1 - Math.exp(-dt / tau))
      } else {
        this._coilCurrent = targetCurrent
      }
      torqueNm += dirToActive * (this.driveTorqueNm * this._coilCurrent - this.returnTorqueNm)
      // Optional proportional servo lock near active target if limits don't already clamp there
      if (
        this.energized &&
        targetAngle !== this.minAngle &&
        targetAngle !== this.maxAngle &&
        Math.abs(targetAngle - this.angle) < 0.08
      ) {
        torqueNm += (targetAngle - this.angle) * this.driveTorqueNm * 8 - this.omega * 0.02
      }
    } else if (this.returnTorqueNm > 0 && Math.abs(this.restAngle - this.angle) > 1e-5) {
      torqueNm += Math.sign(this.restAngle - this.angle) * this.returnTorqueNm
    }

    if (this.springStiffnessNmPerRad > 0) {
      torqueNm += (this.restAngle - this.angle) * this.springStiffnessNmPerRad
    }

    const alpha = (torqueNm * 1e6) / this.inertiaKgMm2
    this.omega += alpha * dt
    if (this.damping > 0) {
      this.omega *= Math.exp(-this.damping * dt)
    }

    this.angle += this.omega * dt

    if (this.angle <= this.minAngle) {
      this.angle = this.minAngle
      if (this.omega < 0) this.omega = -this.omega * this.stopBounce
      if (this.energized && Math.abs(this.activeAngle - this.minAngle) < 1e-4) this._holding = true
    } else if (this.angle >= this.maxAngle) {
      this.angle = this.maxAngle
      if (this.omega > 0) this.omega = -this.omega * this.stopBounce
      if (this.energized && Math.abs(this.activeAngle - this.maxAngle) < 1e-4) this._holding = true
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
  /** Moving slider mass in kg (default 0.14 kg) */
  massKg?: number
  /** Spring stiffness in N/m (1 N/m = 1 kg/s²; e.g. 650 for shooter spring, 1800 for anvil/servo) */
  stiffnessNPerM?: number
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
  massKg: number
  stiffnessNPerM: number
  damping: number
  stopBounce: number
  /** When set, holds the joint kinematically at a pulled offset until released */
  private _kinematicHoldOffset: number | null = null

  constructor(init: LinearJointInit3D) {
    this.id = init.id ?? `linear_${init.object.id}`
    this.object = init.object
    this.enableKinematicSubtree(this.object)
    this.axis = norm3(init.axis)
    this.basePosition = init.basePosition ? { ...init.basePosition } : { ...init.object.localPosition }
    this.minOffset = init.minOffset
    this.maxOffset = init.maxOffset
    this.restOffset = init.restOffset ?? clampScalar(0, init.minOffset, init.maxOffset)
    this.offset = clampScalar(init.initialOffset ?? this.restOffset, init.minOffset, init.maxOffset)
    this.massKg = Math.max(0.01, init.massKg ?? 0.14)
    this.stiffnessNPerM = init.stiffnessNPerM ?? 900
    this.damping = init.damping ?? 18
    this.stopBounce = init.stopBounce ?? 0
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
    return this._kinematicHoldOffset !== null || (this.offset <= this.minOffset + 1e-4 && this.velocity <= 1e-3)
  }

  get atMaxStop(): boolean {
    return this._kinematicHoldOffset !== null || (this.offset >= this.maxOffset - 1e-4 && this.velocity >= -1e-3)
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

  /** Fire an instantaneous velocity stroke along +axis or -axis (e.g. solenoid kicker / striker) */
  fireImpulse(deltaVelocityMmPerSec: number): this {
    this._kinematicHoldOffset = null
    this.velocity += deltaVelocityMmPerSec
    return this
  }

  step(dt: number): void {
    if (this._kinematicHoldOffset !== null) {
      this.offset = this._kinematicHoldOffset
      this.velocity = 0
      return
    }
    const prev = this.offset
    // F = -k * (x_m - rest_m) => acceleration in mm/s² = -(k / m) * (offset_mm - rest_mm)
    const accel = -(this.stiffnessNPerM / this.massKg) * (this.offset - this.restOffset)
    this.velocity += accel * dt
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

// ─── Collider Contact Behaviors, Triggers, Plane Gates & Damping Zones ───────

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
  /** Target outward speed / impulse delta in mm/s */
  speed: number
  minClosingSpeed?: number
  direction?: Vec3
  /** Minimum cooldown between active kicks on the same collider in seconds (default 0.025) */
  cooldownSeconds?: number
  enabled?: boolean
}

export interface ColliderBehavior3D {
  activeImpulse?: ActiveContactImpulse3D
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
  onCross?: (sphere: RigidSphere3D, direction: 1 | -1, speedAlongNormal: number, time: number) => void
}

export interface DampingVolume3D {
  volume: Object3D
  /** Exponential damping rate in 1/s applied while sphere center is inside volume */
  dampingPerSecond: number
  /** Optional speed threshold below which damping stops so spheres never freeze mid-slope */
  minSpeed?: number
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
        // Bin ribbon surfaces strictly by their individual 3D patches so wide
        // curving overpasses never pollute empty playfield cells underneath!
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

  private insertSpan(obj: Object3D, minX: number, minY: number, maxX: number, maxY: number): void {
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

// ─── Main PhysicsWorld3D Solver ──────────────────────────────────────────────

export interface PhysicsWorldOptions3D {
  gravity?: Vec3
  /** Optional infinite floor plane at z = floorZ (default 0; pass null to disable global floor) */
  floorZ?: number | null
  floorSurface?: { bounce: number; grip: number }
  substepDt?: number
}

export class PhysicsWorld3D {
  readonly world: World3D
  gravity: Vec3
  floorZ: number | null
  floorSurface: { bounce: number; grip: number }
  readonly substepDt: number
  time = 0

  private readonly _spheres: RigidSphere3D[] = []
  private readonly _hinges: HingeJoint3D[] = []
  private readonly _linears: LinearJoint3D[] = []
  private readonly _hingeByCollider = new Map<Object3D, HingeJoint3D>()
  private readonly _linearByCollider = new Map<Object3D, LinearJoint3D>()
  private readonly _behaviors = new Map<Object3D, ColliderBehavior3D>()
  private readonly _lastActiveKickTime = new Map<Object3D, number>()
  private readonly _lastContactCallbackTime = new Map<string, number>()
  private readonly _triggers = new Map<Object3D, { cb: TriggerCallbacks3D; inside: Set<RigidSphere3D> }>()
  private readonly _planeGates: PlaneGateInit3D[] = []
  private readonly _dampingVolumes: DampingVolume3D[] = []
  private readonly _floorApertures: Object3D[] = []

  private _compiledSurface: CompiledStaticSurface3D | null = null
  private _staticGrid: StaticBroadphaseGrid3D | null = null
  private _dynamicColliders: Object3D[] = []
  private _indexedRevision = -1
  private readonly _queryScratch: Object3D[] = []

  constructor(world: World3D, options: PhysicsWorldOptions3D = {}) {
    this.world = world
    this.gravity = options.gravity ? { ...options.gravity } : pitchedGravity3D(6.5)
    this.floorZ = options.floorZ === undefined ? 0 : options.floorZ
    this.floorSurface = options.floorSurface ?? { bounce: 0.22, grip: 0.2 }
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

  addSphere(init: RigidSphereInit3D = {}): RigidSphere3D {
    const s = new RigidSphere3D(this.world, init)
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
    // Active mechanical kickers (bumpers, slingshots) remain distinct physical actuators
    // rather than being welded/filleted into adjacent passive static terrain.
    if (behavior.activeImpulse && collider.mobility === 'static' && collider.csg === 'union') {
      collider.csg = 'distinct'
      this.world.notifyStaticChanged()
      this._indexedRevision = -1
    }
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

  addDampingVolume(zone: DampingVolume3D): this {
    zone.volume.isTrigger = true
    zone.volume.collidable = false
    if (!this.world.get(zone.volume.id)) this.world.add(zone.volume)
    this._dampingVolumes.push(zone)
    return this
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
    if (this._staticGrid && this._compiledSurface && this._indexedRevision === this.world.staticRevision) {
      return
    }
    const compiled = this.world.getCompiledSurface()
    this._compiledSurface = compiled

    const distinctStatics: Object3D[] = []
    const dynamics: Object3D[] = []
    for (const obj of this.world.objects()) {
      if (obj.isTrigger || obj.csg === 'subtract' || !isSolidGeometry3D(obj.geometry) || !obj.collidable) {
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

  step(dt: number): void {
    if (!(dt > 0)) return
    this.ensureBroadphase()
    const total = Math.min(dt, 10)
    const steps = Math.max(1, Math.ceil(total / this.substepDt))
    const h = total / steps
    for (let i = 0; i < steps; i++) {
      this.substep(h)
    }
    for (const s of this._spheres) {
      if (s.active) s.syncToObject(total)
    }
  }

  private substep(dt: number): void {
    this.time += dt

    // 1. Advance all mechanical joints first so collider transforms & velocities are current
    for (let i = 0; i < this._hinges.length; i++) this._hinges[i].step(dt)
    for (let i = 0; i < this._linears.length; i++) this._linears[i].step(dt)

    // 2. Integrate spheres under 3D gravity / kinematic hold / damping zones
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

      // Damping volumes (e.g. passive eddy-current brakes)
      for (let d = 0; d < this._dampingVolumes.length; d++) {
        const zone = this._dampingVolumes[d]
        if (zone.volume.containsPoint3D(s.pos, s.radius * 0.5)) {
          const spd = len3(s.vel)
          if (spd > (zone.minSpeed ?? 120)) {
            const factor = Math.exp(-zone.dampingPerSecond * dt)
            s.vel.x *= factor
            s.vel.y *= factor
            s.vel.z *= factor
          }
        }
      }

      // Clamp extreme numerical runaway speeds safely (< 12 m/s so 1ms step <= 12mm < R)
      const spdSq = lenSq3(s.vel)
      if (spdSq > 11000 * 11000) {
        const inv = 11000 / Math.sqrt(spdSq)
        s.vel.x *= inv
        s.vel.y *= inv
        s.vel.z *= inv
      }

      s.pos.x += s.vel.x * dt
      s.pos.y += s.vel.y * dt
      s.pos.z += s.vel.z * dt
    }

    // 3. Sphere vs thin floor sheet (z = floorZ, respecting any 3D floor apertures;
    //    spheres already underground below floorZ are not pulled back above the floor)
    if (this.floorZ !== null) {
      const fz = this.floorZ
      for (let i = 0; i < this._spheres.length; i++) {
        const s = this._spheres[i]
        if (!s.active || s.capture) continue
        const minCenterZ = fz + s.radius
        if (s.pos.z < minCenterZ && s.prevPos.z >= fz) {
          let overHole = false
          const floorProbe = { x: s.pos.x, y: s.pos.y, z: fz }
          for (let a = 0; a < this._floorApertures.length; a++) {
            if (this._floorApertures[a].containsPoint3D(floorProbe, 0)) {
              overHole = true
              break
            }
          }
          if (!overHole && this._compiledSurface) {
            for (let c = 0; c < this._compiledSurface.subtractCutters.length; c++) {
              if (this._compiledSurface.subtractCutters[c].containsPoint3D(floorProbe, 0)) {
                overHole = true
                break
              }
            }
          }
          if (!overHole) {
            this.resolveRigidImpulse(
              s,
              { x: 0, y: 0, z: 1 },
              minCenterZ - s.pos.z,
              floorProbe,
              this.floorSurface.bounce,
              this.floorSurface.grip,
              undefined,
              undefined,
            )
          }
        }
      }
    }

    // 4. Sphere vs static & dynamic World3D colliders
    for (let i = 0; i < this._spheres.length; i++) {
      const s = this._spheres[i]
      if (!s.active || s.capture) continue

      const sphereBox: AABB3D = {
        minX: s.pos.x - s.radius,
        minY: s.pos.y - s.radius,
        minZ: s.pos.z - s.radius,
        maxX: s.pos.x + s.radius,
        maxY: s.pos.y + s.radius,
        maxZ: s.pos.z + s.radius,
      }

      // Dynamic / jointed colliders first
      for (let j = 0; j < this._dynamicColliders.length; j++) {
        const col = this._dynamicColliders[j]
        if (!col.collidable) continue
        if (!aabbIntersects(sphereBox, col.getWorldAABB(), 0.5)) continue
        this.collideSphereWithObject(s, col)
      }

      // Compiled unified static 3D surface (CSG unions, subtractions, fuzzy welds & fillets)
      if (this._compiledSurface && !this._compiledSurface.isEmpty) {
        const contacts = this._compiledSurface.sampleSphereContacts3D(s.pos, s.radius)
        for (let cIdx = 0; cIdx < contacts.length; cIdx++) {
          const c = contacts[cIdx]
          const depth = s.radius - c.signedDistance
          if (depth <= 0) continue
          const closingSpeed = this.resolveRigidImpulse(
            s,
            c.normal,
            depth,
            c.closest,
            c.surface.bounce,
            c.surface.grip,
            undefined,
            undefined,
          )
          this.triggerColliderBehavior(s, c.sourceObject, c.closest, c.normal, closingSpeed)
        }
      }

      // Standalone 'distinct' static broadphase colliders
      this._staticGrid!.querySphere(s.pos, s.radius + 1, this._queryScratch)
      for (let j = 0; j < this._queryScratch.length; j++) {
        const col = this._queryScratch[j]
        if (!col.collidable) continue
        this.collideSphereWithObject(s, col)
      }
    }

    // 4b. Re-enforce rigid floor support after 3D collider/joint resolution so angled
    //     overhead flaps, bevels, or undersides never press a ground ball below floorZ + radius
    if (this.floorZ !== null) {
      const fz = this.floorZ
      for (let i = 0; i < this._spheres.length; i++) {
        const s = this._spheres[i]
        if (!s.active || s.capture) continue
        const minCenterZ = fz + s.radius
        if (s.pos.z < minCenterZ && s.prevPos.z >= fz) {
          let overHole = false
          const floorProbe = { x: s.pos.x, y: s.pos.y, z: fz }
          for (let a = 0; a < this._floorApertures.length; a++) {
            if (this._floorApertures[a].containsPoint3D(floorProbe, 0)) {
              overHole = true
              break
            }
          }
          if (!overHole && this._compiledSurface) {
            for (let c = 0; c < this._compiledSurface.subtractCutters.length; c++) {
              if (this._compiledSurface.subtractCutters[c].containsPoint3D(floorProbe, 0)) {
                overHole = true
                break
              }
            }
          }
          if (!overHole) {
            s.pos.z = minCenterZ
            if (s.vel.z < 0) s.vel.z = 0
          }
        }
      }
    }

    // 5. Sphere vs sphere 3D collisions
    for (let i = 0; i < this._spheres.length; i++) {
      const a = this._spheres[i]
      if (!a.active) continue
      for (let j = i + 1; j < this._spheres.length; j++) {
        const b = this._spheres[j]
        if (!b.active) continue
        this.collideSpheres(a, b)
      }
    }

    // 6. Plane gates (including 1-way mechanical check gates) & 3D trigger sensors
    this.evaluatePlaneGates()
    this.evaluateTriggers(dt)
  }

  private collideSphereWithObject(s: RigidSphere3D, col: Object3D): void {
    const sample = col.sampleSurface3D(s.pos)
    if (!sample || sample.signedDistance >= s.radius) return

    const depth = s.radius - sample.signedDistance
    const hinge = this._hingeByCollider.get(col)
    const linear = hinge ? undefined : this._linearByCollider.get(col)

    const closingSpeed = this.resolveRigidImpulse(
      s,
      sample.normal,
      depth,
      sample.closest,
      col.surface.bounce,
      col.surface.grip,
      hinge,
      linear,
    )
    this.triggerColliderBehavior(s, col, sample.closest, sample.normal, closingSpeed)
  }

  private triggerColliderBehavior(
    s: RigidSphere3D,
    col: Object3D,
    contactPoint: Vec3,
    normal: Vec3,
    closingSpeed: number,
  ): void {
    const behavior = this._behaviors.get(col)
    if (!behavior) return

    if (behavior.activeImpulse && (behavior.activeImpulse.enabled ?? true)) {
      const imp = behavior.activeImpulse
      const minClose = imp.minClosingSpeed ?? 18
      const cooldown = imp.cooldownSeconds ?? 0.025
      const lastKick = this._lastActiveKickTime.get(col) ?? -Infinity
      if (closingSpeed >= minClose && this.time - lastKick >= cooldown) {
        this._lastActiveKickTime.set(col, this.time)
        let kickDir: Vec3
        if (imp.mode === 'radial-xy') {
          const wp = col.worldPosition
          kickDir = norm3({ x: s.pos.x - wp.x, y: s.pos.y - wp.y, z: 0 }, normal)
        } else if (imp.mode === 'direction' && imp.direction) {
          kickDir = norm3(imp.direction, normal)
        } else {
          kickDir = normal
        }
        const currentAlong = dot3(s.vel, kickDir)
        if (currentAlong < imp.speed) {
          const boost = imp.speed - currentAlong
          s.vel.x += kickDir.x * boost
          s.vel.y += kickDir.y * boost
          s.vel.z += kickDir.z * boost
        }
      }
    }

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
   * Full 3D coupled sphere-vs-rigid-body/joint contact impulse with Coulomb
   * friction cone, rolling spin transfer (I = 2/5 m R²), and joint recoil.
   */
  private resolveRigidImpulse(
    s: RigidSphere3D,
    n: Vec3,
    depth: number,
    contactPoint: Vec3,
    bounce: number,
    grip: number,
    hinge?: HingeJoint3D,
    linear?: LinearJoint3D,
  ): number {
    let vSurf: Vec3 = { x: 0, y: 0, z: 0 }
    let hingeAxis: Vec3 | null = null
    let hingeR: Vec3 | null = null
    let armN = 0
    let kHinge = 0

    let linearAxis: Vec3 | null = null
    let axisN = 0
    let kLinear = 0

    if (hinge) {
      hingeAxis = hinge.worldAxis
      hingeR = sub3(contactPoint, hinge.worldPivot)
      const crossAR = cross3(hingeAxis, hingeR)
      vSurf = scale3(crossAR, hinge.omega)
      armN = dot3(crossAR, n)
      const blocked = (hinge.atMinStop && armN > 0) || (hinge.atMaxStop && armN < 0)
      kHinge = blocked ? 0 : s.massKg / hinge.inertiaKgMm2
    } else if (linear) {
      linearAxis = linear.worldAxis
      vSurf = scale3(linearAxis, linear.velocity)
      axisN = dot3(linearAxis, n)
      const blocked = (linear.atMinStop && axisN > 0) || (linear.atMaxStop && axisN < 0)
      kLinear = blocked ? 0 : s.massKg / linear.massKg
    }

    const effNormal = 1 + armN * armN * kHinge + axisN * axisN * kLinear

    if (depth > 0) {
      // Split positional depenetration by inverse effective mass so featherweight
      // wire gates/spinners yield to an 80g steel sphere while blocked stops stay rigid.
      const ballShare = 1 / effNormal
      s.pos.x += n.x * depth * ballShare
      s.pos.y += n.y * depth * ballShare
      s.pos.z += n.z * depth * ballShare
      if (hinge && kHinge > 0) {
        hinge.setAngle(hinge.angle - (depth * armN * kHinge) / effNormal)
      } else if (linear && kLinear > 0) {
        const savedVel = linear.velocity
        linear.setOffsetImmediate(linear.offset - (depth * axisN * kLinear) / effNormal)
        linear.velocity = savedVel
      }
    }

    // Velocity of the sphere's contact patch relative to the collider surface
    const vBallPatch = add3(s.vel, cross3(n, s.angVel))
    const vRel = sub3(vBallPatch, vSurf)
    const vn = dot3(vRel, n)
    if (vn >= 0) return 0

    const closing = -vn
    const eRaw = bounce > 0.7 ? bounce / (1 + 0.00015 * closing) : bounce
    const e = closing < 95 ? 0 : eRaw
    const jNormal = ((1 + e) * closing) / effNormal

    const vTan = sub3(vRel, scale3(n, vn))
    const tanSpeed = len3(vTan)
    let tDir: Vec3 = { x: 0, y: 0, z: 0 }
    let armT = 0
    let axisT = 0
    let jTan = 0

    if (tanSpeed > 1e-9 && grip > 0) {
      tDir = scale3(vTan, 1 / tanSpeed)
      if (hingeAxis && hingeR) armT = dot3(cross3(hingeAxis, hingeR), tDir)
      if (linearAxis) axisT = dot3(linearAxis, tDir)
      const effTan = 3.5 + armT * armT * kHinge + axisT * axisT * kLinear
      jTan = Math.min(grip * jNormal, tanSpeed / effTan)
    }

    const impulseX = n.x * jNormal - tDir.x * jTan
    const impulseY = n.y * jNormal - tDir.y * jTan
    const impulseZ = n.z * jNormal - tDir.z * jTan

    s.vel.x += impulseX
    s.vel.y += impulseY
    s.vel.z += impulseZ

    if (jTan > 0) {
      const spinAxis = cross3(n, tDir)
      s.angVel.x += 2.5 * jTan * spinAxis.x
      s.angVel.y += 2.5 * jTan * spinAxis.y
      s.angVel.z += 2.5 * jTan * spinAxis.z
    }

    if (hinge && kHinge > 0) {
      hinge.omega -= kHinge * (armN * jNormal - armT * jTan)
    } else if (linear && kLinear > 0) {
      linear.velocity -= kLinear * (axisN * jNormal - axisT * jTan)
    }

    return closing
  }

  private collideSpheres(a: RigidSphere3D, b: RigidSphere3D): void {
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
    const nx = dx / d
    const ny = dy / d
    const nz = dz / d
    const overlap = minDist - d

    if (fixedA || fixedB) {
      const free = fixedA ? b : a
      const sign = fixedA ? -1 : 1
      this.resolveRigidImpulse(
        free,
        { x: sign * nx, y: sign * ny, z: sign * nz },
        overlap,
        add3(free.pos, scale3({ x: -sign * nx, y: -sign * ny, z: -sign * nz }, free.radius)),
        0.84,
        0.05,
      )
      return
    }

    const totalMass = a.massKg + b.massKg
    const shareA = b.massKg / totalMass
    const shareB = a.massKg / totalMass
    a.pos.x += nx * overlap * shareA
    a.pos.y += ny * overlap * shareA
    a.pos.z += nz * overlap * shareA
    b.pos.x -= nx * overlap * shareB
    b.pos.y -= ny * overlap * shareB
    b.pos.z -= nz * overlap * shareB

    const rvx = a.vel.x - b.vel.x
    const rvy = a.vel.y - b.vel.y
    const rvz = a.vel.z - b.vel.z
    const vn = rvx * nx + rvy * ny + rvz * nz
    if (vn >= 0) return

    const restitution = 0.92
    const j = -(1 + restitution) * vn
    a.vel.x += nx * j * shareA
    a.vel.y += ny * j * shareA
    a.vel.z += nz * j * shareA
    b.vel.x -= nx * j * shareB
    b.vel.y -= ny * j * shareB
    b.vel.z -= nz * j * shareB
  }

  private evaluatePlaneGates(): void {
    if (this._planeGates.length === 0) return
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

        // Check reverse blocking (1-way gate check valve)
        if (gate.oneWayBlockReverse) {
          const relCurr = sub3(s.pos, gate.origin)
          if (
            Math.abs(dot3(relCurr, right)) <= gate.halfWidth + s.radius * 0.5 &&
            Math.abs(dot3(relCurr, up)) <= hh + s.radius * 0.5
          ) {
            // Sphere approaching from positive side toward negative side
            if (dPrev >= 0 && dCurr < s.radius && dot3(s.vel, n) < 0) {
              this.resolveRigidImpulse(
                s,
                n,
                Math.max(0, s.radius - dCurr),
                sub3(s.pos, scale3(n, dCurr)),
                0.22,
                0.08,
              )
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

// General-purpose 3D Electromagnetism & Solenoid Electromechanics for World3D:
// 1. SolenoidCoil3D: Coupled RL circuit + position-dependent magnetic reluctance L(x)
//    + ferromagnetic core saturation + motional back-EMF + position-based EOS hysteresis
//    for dynamic hinged/linear actuators (flippers, diverters, up-kickers).
// 2. SolenoidStriker3D: Direct, tunable mass-coupled electromechanical kicker
//    (inductive force rise + two-body striker/ball momentum & tangential spin transfer)
//    for static pop bumpers & slingshots — zero microhenry tuning indirection.
// 3. MagneticPole3D: 3D dipole / cylindrical core magnetic field B(r, I) + analytical
//    gradient Jacobian ∇B(r) -> ferromagnetic Kelvin attraction + anisotropic eddy spin
//    braking + linear-in-v gradient Lenz drag.
// 4. EddyBrakeZone3D: Alternating-pole multipole eddy-current brake volume coupling
//    translational Lenz drag and anisotropic rotational eddy torque on conducting bodies.

import {
  Object3D,
  type ResolvedPhysicalMaterial3D,
  type Vec3,
  add3,
  clampScalar,
  cross3,
  dot3,
  len3,
  norm3,
  scale3,
  sub3,
} from './world3d'

const MU_0 = 4 * Math.PI * 1e-7 // H/m (T·m/A)
const REFERENCE_STEEL_BALL_MASS_KG = 0.08

// ─── Coupled RL + Reluctance + Back-EMF + Dynamic EOS Solenoid Actuator ──────

export interface SolenoidCoilInit3D {
  /** Nominal DC supply voltage in Volts (default 48 V) */
  nominalVoltageV?: number
  /** Power-winding DC coil resistance in Ohms (default 4.0 Ω) */
  powerResistanceOhm?: number
  /** Hold-winding / series-EOS DC resistance in Ohms when EOS opens (default 28.8 Ω; set equal to powerResistanceOhm to disable EOS) */
  holdResistanceOhm?: number
  /** Flyback diode + de-energized decay loop extra resistance in Ohms (default 6.5 Ω) */
  flybackResistanceOhm?: number
  /** Open-gap inductance L_min at stroke x = 0 in Henries (default 0.0048 H = 4.8 mH) */
  minInductanceH?: number
  /** Seated-stop inductance L_max at stroke x = strokeM in Henries (default 0.046 H = 46 mH) */
  maxInductanceH?: number
  /** Plunger mechanical full stroke length in millimetres (default 22 mm) */
  strokeMm?: number
  /** Residual pole-stop effective magnetic gap fraction g0 / stroke (default 0.85) */
  residualGapFraction?: number
  /** Ferromagnetic core saturation current I_sat in Amperes (default 15.5 A) */
  saturationCurrentA?: number
  /** Normalized stroke fraction s in [0..1] at which EOS switch opens to hold mode (default 0.92) */
  eosOpenFraction?: number
  /** Normalized stroke fraction s in [0..1] below which EOS switch re-closes full power (default 0.83) */
  eosRecloseFraction?: number
}

export class SolenoidCoil3D {
  nominalVoltageV: number
  powerResistanceOhm: number
  holdResistanceOhm: number
  flybackResistanceOhm: number
  minInductanceH: number
  maxInductanceH: number
  strokeM: number
  residualGapFraction: number
  saturationCurrentA: number
  eosOpenFraction: number
  eosRecloseFraction: number

  currentA = 0
  eosOpen = false
  lastBackEmfV = 0
  lastForceN = 0

  constructor(init: SolenoidCoilInit3D = {}) {
    this.nominalVoltageV = init.nominalVoltageV ?? 48
    this.powerResistanceOhm = Math.max(0.1, init.powerResistanceOhm ?? 4.0)
    this.holdResistanceOhm = Math.max(
      this.powerResistanceOhm,
      init.holdResistanceOhm ?? this.powerResistanceOhm * 3.8,
    )
    this.flybackResistanceOhm = Math.max(0.2, init.flybackResistanceOhm ?? 6.5)
    this.minInductanceH = Math.max(1e-5, init.minInductanceH ?? 0.0048)
    this.maxInductanceH = Math.max(this.minInductanceH + 1e-4, init.maxInductanceH ?? 0.046)
    this.strokeM = Math.max(1e-3, (init.strokeMm ?? 22) * 1e-3)
    this.residualGapFraction = clampScalar(init.residualGapFraction ?? 0.85, 0.08, 2.0)
    this.saturationCurrentA = Math.max(0.5, init.saturationCurrentA ?? 15.5)
    this.eosOpenFraction = clampScalar(init.eosOpenFraction ?? 0.92, 0.5, 1.01)
    this.eosRecloseFraction = clampScalar(
      init.eosRecloseFraction ?? Math.min(0.83, this.eosOpenFraction - 0.07),
      0.1,
      this.eosOpenFraction - 0.01,
    )
  }

  /**
   * Synthesizes a physically calibrated SolenoidCoil3D directly from `targetTorqueNm`
   * and `riseTimeSeconds` (no transformer bus-sag guessing required).
   */
  static fromTargetTorque(options: {
    targetTorqueNm: number
    crankArmMm?: number
    strokeMm?: number
    riseTimeSeconds?: number
  }): SolenoidCoil3D {
    const V = 48
    const R = 4.0
    // Account for ~15% mid-stroke motional back-EMF current dip during active swing
    const iActive = (0.86 * V) / R
    const iSat = 15.5
    const iEff = iSat * Math.tanh(iActive / iSat)
    const crankM = Math.max(4e-3, (options.crankArmMm ?? 19) * 1e-3)
    const strokeMm = options.strokeMm ?? 22
    const strokeM = strokeMm * 1e-3
    const g0Frac = 0.85
    const shapeMid = (g0Frac * (g0Frac + 1)) / Math.pow(g0Frac + 0.5, 2)
    const targetForceN = Math.max(0.1, options.targetTorqueNm) / (crankM * 0.94)
    const deltaL = (2 * targetForceN * strokeM) / Math.max(1e-4, iEff * iEff * shapeMid)
    const tauOpen = Math.min(0.0012, Math.max(3e-4, (options.riseTimeSeconds ?? 0.005) * 0.24))
    const lMin = Math.max(5e-4, R * tauOpen)
    return new SolenoidCoil3D({
      nominalVoltageV: V,
      powerResistanceOhm: R,
      holdResistanceOhm: R * 3.8,
      flybackResistanceOhm: R * 1.8,
      minInductanceH: lMin,
      maxInductanceH: lMin + deltaL,
      strokeMm,
      residualGapFraction: g0Frac,
      saturationCurrentA: iSat,
      eosOpenFraction: 0.93,
      eosRecloseFraction: 0.84,
    })
  }

  /** Position-dependent inductance L(s) in Henries and spatial gradient dL/dx in H/m (N/A²) */
  evaluateInductance(strokeFraction: number): { inductanceH: number; dLdXM: number } {
    const s = clampScalar(strokeFraction, 0, 1)
    const g0 = this.residualGapFraction
    const denom = g0 + (1 - s)
    const deltaL = this.maxInductanceH - this.minInductanceH
    const inductanceH = this.minInductanceH + deltaL * ((g0 * s) / denom)
    const dLdXM = (deltaL * g0 * (g0 + 1)) / (this.strokeM * denom * denom)
    return { inductanceH, dLdXM }
  }

  /** Effective saturating magnetizing current I_eff = I_sat * tanh(I / I_sat) */
  effectiveCurrent(currentA = this.currentA): number {
    return this.saturationCurrentA * Math.tanh(currentA / this.saturationCurrentA)
  }

  /** Instantaneous magnetic reluctance pull force in Newtons (>= 0, pulling toward s -> 1) */
  evaluateForceN(strokeFraction: number, currentA = this.currentA): number {
    const { dLdXM } = this.evaluateInductance(strokeFraction)
    const iEff = this.effectiveCurrent(currentA)
    return 0.5 * iEff * iEff * dLdXM
  }

  /**
   * Advances the coupled RL + motional back-EMF + saturating reluctance ODE by `dt` seconds
   * using unconditionally stable semi-implicit integration, returning pull force in Newtons.
   */
  step(
    dt: number,
    energized: boolean,
    strokeFraction: number,
    plungerSpeedMps: number,
  ): number {
    const s = clampScalar(strokeFraction, 0, 1)

    // Position-based End-Of-Stroke (EOS) switch with hysteresis:
    // Opens to hold power near seated stop, and IMMEDIATELY re-closes full power
    // if an impact knocks the armature back below eosRecloseFraction!
    if (!energized) {
      this.eosOpen = false
    } else if (!this.eosOpen && s >= this.eosOpenFraction) {
      this.eosOpen = true
    } else if (this.eosOpen && s <= this.eosRecloseFraction) {
      this.eosOpen = false
    }

    const { inductanceH, dLdXM } = this.evaluateInductance(s)
    const lLeak = 0.3 * this.minInductanceH
    const lCore = Math.max(0, inductanceH - lLeak)

    const u = this.currentA / this.saturationCurrentA
    const tanhU = Math.tanh(u)
    const sech2U = 1 - tanhU * tanhU
    const sincTanh = Math.abs(u) > 1e-5 ? tanhU / u : 1
    const lDiff = Math.max(1e-5, lLeak + lCore * sincTanh * sech2U)

    const iEff = this.saturationCurrentA * tanhU
    const backEmfCoeff =
      Math.abs(this.currentA) > 1e-5 ? (iEff * iEff) / this.currentA : this.currentA
    const backEmfV = backEmfCoeff * dLdXM * plungerSpeedMps
    this.lastBackEmfV = backEmfV

    const supplyV = energized ? this.nominalVoltageV : 0
    const activeResistance = energized
      ? this.eosOpen
        ? this.holdResistanceOhm
        : this.powerResistanceOhm
      : this.powerResistanceOhm + this.flybackResistanceOhm

    const nextI =
      (this.currentA + (dt / lDiff) * (supplyV - backEmfV)) /
      (1 + (dt * activeResistance) / lDiff)
    this.currentA = Math.max(0, nextI)

    const iEffNext = this.effectiveCurrent(this.currentA)
    const forceN = 0.5 * iEffNext * iEffNext * dLdXM
    this.lastForceN = forceN
    return forceN
  }
}

// ─── Direct Mass-Coupled Electromechanical Striker (Pop Bumpers / Slingshots) ─

export interface SolenoidStrikerInit3D {
  mode: 'normal' | 'radial-xy' | 'direction'
  direction?: Vec3
  /** Target outward ball speed (mm/s) delivered to a standard 80g steel sphere (default 550 mm/s) */
  targetSpeedMmPerS?: number
  /** Physical moving striker ring / kicker arm mass in kg (default 0.065 kg — governs two-body mass scaling) */
  strikerMassKg?: number
  /** Maximum outward mechanical skirt/arm reach in mm (default 9 mm) */
  strokeMm?: number
  /** Coil inductive force rise time constant in seconds (default 0.0022 s — prevents 0ms velocity teleports) */
  coilRiseSeconds?: number
  /** Active powered stroke duration in seconds (default 0.007 s) */
  strokeDurationSeconds?: number
  /** Minimum re-trigger blanking cooldown in seconds (default 0.020 s) */
  retriggerCooldownSeconds?: number
  /** Minimum normal closing speed (mm/s) to deflect the leaf trigger switch (default 18 mm/s) */
  triggerClosingSpeedMmPerS?: number
  enabled?: boolean
}

export class SolenoidStriker3D {
  readonly collider: Object3D
  mode: 'normal' | 'radial-xy' | 'direction'
  direction?: Vec3
  targetSpeedMmPerS: number
  strikerMassKg: number
  strokeMm: number
  coilRiseSeconds: number
  strokeDurationSeconds: number
  retriggerCooldownSeconds: number
  triggerClosingSpeedMmPerS: number
  enabled: boolean

  /** Normalized coil drive [0..1] ramping with coilRiseSeconds during active stroke */
  coilDrive = 0
  /** Current outward armature extension in mm [0 .. strokeMm] */
  extensionMm = 0
  /** Current outward armature velocity in mm/s */
  velocityMmPerS = 0
  private _strokeElapsedS = -1
  private _cooldownRemainingS = 0

  constructor(collider: Object3D, init: SolenoidStrikerInit3D) {
    this.collider = collider
    this.mode = init.mode
    this.direction = init.direction ? norm3(init.direction) : undefined
    this.targetSpeedMmPerS = Math.max(50, init.targetSpeedMmPerS ?? 550)
    this.strikerMassKg = Math.max(0.015, init.strikerMassKg ?? 0.065)
    this.strokeMm = Math.max(2, init.strokeMm ?? 9)
    this.coilRiseSeconds = Math.max(4e-4, init.coilRiseSeconds ?? 0.0022)
    this.strokeDurationSeconds = Math.max(0.002, init.strokeDurationSeconds ?? 0.007)
    this.retriggerCooldownSeconds = Math.max(0.005, init.retriggerCooldownSeconds ?? 0.02)
    this.triggerClosingSpeedMmPerS = init.triggerClosingSpeedMmPerS ?? 18
    this.enabled = init.enabled ?? true
  }

  get isStrokeActive(): boolean {
    return this.enabled && this._strokeElapsedS >= 0
  }

  /** Peak open-loop solenoid thrust in Newtons calibrated so total stroke impulse ∫ u(t) F dt accelerates an 80g reference ball to targetSpeedMmPerS */
  private get peakThrustForceN(): number {
    const T = this.strokeDurationSeconds
    const tau = this.coilRiseSeconds
    const effectiveImpulseTimeS = Math.max(1e-4, T - tau * (1 - Math.exp(-T / tau)))
    const totalMassKg = this.strikerMassKg + REFERENCE_STEEL_BALL_MASS_KG
    return (totalMassKg * (this.targetSpeedMmPerS * 1e-3)) / effectiveImpulseTimeS
  }

  /** Deflects the leaf switch on sufficient mechanical contact, beginning the inductive striker ramp */
  notifySwitchContact(closingSpeedMmPerS: number): boolean {
    if (!this.enabled) return false
    if (closingSpeedMmPerS < this.triggerClosingSpeedMmPerS) return false
    if (this._strokeElapsedS >= 0 || this._cooldownRemainingS > 0) return false
    this._strokeElapsedS = 0
    return true
  }

  /** Advances the inductive striker force ramp, open-loop armature acceleration, and return spring by `dt` seconds */
  step(dt: number): void {
    if (this._strokeElapsedS >= 0) {
      this._strokeElapsedS += dt
      this.coilDrive += (1 - this.coilDrive) * (1 - Math.exp(-dt / this.coilRiseSeconds))
      if (this.extensionMm < this.strokeMm) {
        const accelMmPerS2 = ((this.coilDrive * this.peakThrustForceN) / this.strikerMassKg) * 1000
        this.velocityMmPerS += accelMmPerS2 * dt
      }
      this.extensionMm += this.velocityMmPerS * dt
      if (this.extensionMm >= this.strokeMm) {
        this.extensionMm = this.strokeMm
        if (this.velocityMmPerS > 0) this.velocityMmPerS = 0
      }
      if (this._strokeElapsedS >= this.strokeDurationSeconds) {
        this._strokeElapsedS = -1
        this._cooldownRemainingS = this.retriggerCooldownSeconds
      }
    } else {
      if (this._cooldownRemainingS > 0) {
        this._cooldownRemainingS = Math.max(0, this._cooldownRemainingS - dt)
      }
      this.coilDrive *= Math.exp(-dt / 0.002)
      if (this.coilDrive < 1e-4) this.coilDrive = 0
      if (this.extensionMm > 0 || Math.abs(this.velocityMmPerS) > 1e-2) {
        // Spring return back to home stop (extensionMm = 0)
        const returnAccel = -26000 * this.extensionMm
        this.velocityMmPerS = (this.velocityMmPerS + returnAccel * dt) * Math.exp(-32 * dt)
        this.extensionMm += this.velocityMmPerS * dt
        if (this.extensionMm <= 0) {
          this.extensionMm = 0
          this.velocityMmPerS = 0
        }
      }
    }
  }

  /**
   * Transfers two-body mass-coupled linear momentum and tangential Coulomb friction spin
   * from the advancing striker skirt/armature into a contacting sphere.
   */
  applyStrokeCouplingToSphere(
    spherePos: Vec3,
    sphereVel: Vec3,
    sphereAngVel: Vec3,
    sphereMassKg: number,
    surfaceNormal: Vec3,
    kineticFriction: number,
  ): void {
    if (this.velocityMmPerS <= 1e-2) return
    const sAxis = this.resolveStrikeDirection(spherePos, surfaceNormal)
    if (dot3(sAxis, surfaceNormal) <= 0.05) return

    const vBallAlong = dot3(sphereVel, sAxis)
    const vRel = this.velocityMmPerS - vBallAlong
    if (vRel <= 0) return

    const eSkirt = 0.25
    const reducedMass = (this.strikerMassKg * sphereMassKg) / (this.strikerMassKg + sphereMassKg)
    const deltaMomentum = reducedMass * (1 + eSkirt) * vRel
    const jNormalBall = deltaMomentum / sphereMassKg

    sphereVel.x += sAxis.x * jNormalBall
    sphereVel.y += sAxis.y * jNormalBall
    sphereVel.z += sAxis.z * jNormalBall

    // Equal-and-opposite momentum reaction slows the physical striker armature!
    this.velocityMmPerS = Math.max(0, this.velocityMmPerS - deltaMomentum / this.strikerMassKg)

    // Tangential Coulomb friction spin transfer across the moving skirt/rubber face
    if (kineticFriction > 0) {
      const vPatch = add3(sphereVel, cross3(sAxis, sphereAngVel))
      const vTan = sub3(vPatch, scale3(sAxis, dot3(vPatch, sAxis)))
      const tanSpd = len3(vTan)
      if (tanSpd > 1e-6) {
        const jTan = Math.min(kineticFriction * jNormalBall, tanSpd / 3.5)
        const jTanVec = scale3(vTan, -jTan / tanSpd)
        sphereVel.x += jTanVec.x
        sphereVel.y += jTanVec.y
        sphereVel.z += jTanVec.z
        const dw = scale3(cross3(jTanVec, sAxis), 2.5)
        sphereAngVel.x += dw.x
        sphereAngVel.y += dw.y
        sphereAngVel.z += dw.z
      }
    }
  }

  resolveStrikeDirection(spherePos: Vec3, surfaceNormal: Vec3): Vec3 {
    if (this.mode === 'radial-xy') {
      const wp = this.collider.worldPosition
      return norm3({ x: spherePos.x - wp.x, y: spherePos.y - wp.y, z: 0 }, surfaceNormal)
    }
    if (this.mode === 'direction' && this.direction) {
      return this.direction
    }
    return surfaceNormal
  }
}

// ─── 3D Magnetic Poles (Kelvin Ferromagnetic Force + Anisotropic Eddy Physics)

export interface MagneticPoleInit3D {
  id?: string
  /** World-space position of the pole face center in mm */
  position: Vec3
  /** Unit pole magnetization axis pointing out of the pole face (default +Z: {0, 0, 1}) */
  axis?: Vec3
  /** Physical cylindrical pole-face radius in mm (default 18 mm) */
  poleRadiusMm?: number
  /** Permanent-magnet surface flux density B0 in Tesla (default 0 for pure electromagnet) */
  permanentFluxDensityT?: number
  /** Electromagnet core saturation surface flux density B_sat in Tesla when energized (default 1.25 T) */
  coilSaturationFluxDensityT?: number
  /** Electromagnet coil DC resistance in Ohms (default 4.8 Ω) */
  coilResistanceOhm?: number
  /** Electromagnet coil inductance in Henries (default 0.042 H) */
  coilInductanceH?: number
  /** Current at which core reaches ~76% (tanh(1)) of B_sat in Amperes (default 8.5 A) */
  saturationCurrentA?: number
  /** Nominal DC supply voltage in Volts (default 48 V) */
  nominalVoltageV?: number
  /** Initial energized state (default false for electromagnets) */
  energized?: boolean
}

/** 3x3 spatial magnetic gradient Jacobian G_ij = ∂B_i / ∂x_j in Tesla/metre */
export interface MagneticFieldSample3D {
  /** Flux density B in Tesla */
  B: Vec3
  /** Temporal rate of change ∂B/∂t in Tesla/s (from coil dI/dt) */
  dBdt: Vec3
  /** Symmetric trace-free 3x3 spatial gradient tensor ∂B_i/∂x_j in T/m (row-major 9 elements) */
  gradTPerM: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ]
}

export class MagneticPole3D {
  readonly id: string
  position: Vec3
  axis: Vec3
  poleRadiusMm: number
  permanentFluxDensityT: number
  coilSaturationFluxDensityT: number
  coilResistanceOhm: number
  coilInductanceH: number
  saturationCurrentA: number
  nominalVoltageV: number
  energized: boolean

  currentA = 0
  private _dB0dt = 0

  constructor(init: MagneticPoleInit3D) {
    this.id = init.id ?? `mag_pole_${Math.random().toString(36).slice(2, 8)}`
    this.position = { ...init.position }
    this.axis = norm3(init.axis ?? { x: 0, y: 0, z: 1 })
    this.poleRadiusMm = Math.max(3, init.poleRadiusMm ?? 18)
    this.permanentFluxDensityT = init.permanentFluxDensityT ?? 0
    this.coilSaturationFluxDensityT = init.coilSaturationFluxDensityT ?? 1.25
    this.coilResistanceOhm = Math.max(0.2, init.coilResistanceOhm ?? 4.8)
    this.coilInductanceH = Math.max(1e-4, init.coilInductanceH ?? 0.042)
    this.saturationCurrentA = Math.max(0.5, init.saturationCurrentA ?? 8.5)
    this.nominalVoltageV = init.nominalVoltageV ?? 48
    this.energized = init.energized ?? false
  }

  /** Instantaneous surface flux density B0(I) in Tesla at the pole face center */
  get surfaceFluxDensityT(): number {
    const coilB =
      this.coilSaturationFluxDensityT * Math.tanh(this.currentA / this.saturationCurrentA)
    return this.permanentFluxDensityT + coilB
  }

  step(dt: number): void {
    const V = this.energized ? this.nominalVoltageV : 0
    const R = this.energized ? this.coilResistanceOhm : this.coilResistanceOhm * 2.2
    const u = this.currentA / this.saturationCurrentA
    const sech2 = 1 - Math.pow(Math.tanh(u), 2)
    const lDiff = Math.max(1e-4, this.coilInductanceH * (0.25 + 0.75 * sech2))
    const prevI = this.currentA
    const nextI = Math.max(0, (prevI + (dt / lDiff) * V) / (1 + (dt * R) / lDiff))
    this.currentA = nextI
    const dIdt = dt > 1e-9 ? (nextI - prevI) / dt : 0
    this._dB0dt = (this.coilSaturationFluxDensityT / this.saturationCurrentA) * sech2 * dIdt
  }

  /**
   * Evaluates the exact 3D non-singular shifted-pole magnetic flux density B(r) (in T)
   * and symmetric trace-free spatial gradient Jacobian G = ∇B(r) (in T/m) at `worldPosMm`.
   */
  sampleField3D(worldPosMm: Vec3): MagneticFieldSample3D | null {
    const B0 = this.surfaceFluxDensityT
    if (Math.abs(B0) < 1e-7 && Math.abs(this._dB0dt) < 1e-6) return null

    const aM = this.poleRadiusMm * 1e-3
    const relMm = sub3(worldPosMm, this.position)
    const rhoX = relMm.x * 1e-3 + aM * this.axis.x
    const rhoY = relMm.y * 1e-3 + aM * this.axis.y
    const rhoZ = relMm.z * 1e-3 + aM * this.axis.z
    const rho2 = Math.max(0.25 * aM * aM, rhoX * rhoX + rhoY * rhoY + rhoZ * rhoZ)
    const rho = Math.sqrt(rho2)

    if (rho > aM * 18) return null

    const invRho = 1 / rho
    const invRho2 = invRho * invRho
    const invRho3 = invRho2 * invRho
    const invRho5 = invRho3 * invRho2

    const scaleM = 0.5 * B0 * aM * aM * aM
    const mx = scaleM * this.axis.x
    const my = scaleM * this.axis.y
    const mz = scaleM * this.axis.z
    const mDotRho = mx * rhoX + my * rhoY + mz * rhoZ

    const cDip = 3 * mDotRho * invRho5
    const Bx = cDip * rhoX - mx * invRho3
    const By = cDip * rhoY - my * invRho3
    const Bz = cDip * rhoZ - mz * invRho3

    let dBdt: Vec3 = { x: 0, y: 0, z: 0 }
    if (Math.abs(this._dB0dt) > 1e-6 && Math.abs(B0) > 1e-8) {
      const rateRatio = this._dB0dt / B0
      dBdt = { x: Bx * rateRatio, y: By * rateRatio, z: Bz * rateRatio }
    } else if (Math.abs(this._dB0dt) > 1e-6) {
      const sDot = 0.5 * this._dB0dt * aM * aM * aM
      const dmx = sDot * this.axis.x
      const dmy = sDot * this.axis.y
      const dmz = sDot * this.axis.z
      const dmDotRho = dmx * rhoX + dmy * rhoY + dmz * rhoZ
      const cDot = 3 * dmDotRho * invRho5
      dBdt = {
        x: cDot * rhoX - dmx * invRho3,
        y: cDot * rhoY - dmy * invRho3,
        z: cDot * rhoZ - dmz * invRho3,
      }
    }

    const k3 = 3 * invRho5
    const fiveMDotOverRho2 = 5 * mDotRho * invRho2

    const g00 = k3 * (2 * mx * rhoX + mDotRho - fiveMDotOverRho2 * rhoX * rhoX)
    const g01 = k3 * (my * rhoX + mx * rhoY - fiveMDotOverRho2 * rhoX * rhoY)
    const g02 = k3 * (mz * rhoX + mx * rhoZ - fiveMDotOverRho2 * rhoX * rhoZ)
    const g11 = k3 * (2 * my * rhoY + mDotRho - fiveMDotOverRho2 * rhoY * rhoY)
    const g12 = k3 * (mz * rhoY + my * rhoZ - fiveMDotOverRho2 * rhoY * rhoZ)
    const g22 = k3 * (2 * mz * rhoZ + mDotRho - fiveMDotOverRho2 * rhoZ * rhoZ)

    return {
      B: { x: Bx, y: By, z: Bz },
      dBdt,
      gradTPerM: [g00, g01, g02, g01, g11, g12, g02, g12, g22],
    }
  }
}

// ─── Multipole Eddy-Current Brake Volume ─────────────────────────────────────

export interface EddyBrakeZoneInit3D {
  volume: Object3D
  /** RMS magnetic flux density B_rms across the alternating-pole brake strip in Tesla (default 0.55 T) */
  fluxDensityT?: number
  /** Unit normal direction of the primary magnetic pole flux (default +Z: {0, 0, 1}) */
  fieldAxis?: Vec3
  /** Alternating N-S-N-S magnet pole pitch λ in mm determining gradient |∇B| = (2π/λ) B_rms (default 24 mm) */
  polePitchMm?: number
  enabled?: boolean
}

export class EddyBrakeZone3D {
  readonly volume: Object3D
  fluxDensityT: number
  fieldAxis: Vec3
  polePitchMm: number
  enabled: boolean

  constructor(init: EddyBrakeZoneInit3D) {
    this.volume = init.volume
    this.fluxDensityT = Math.max(0, init.fluxDensityT ?? 0.55)
    this.fieldAxis = norm3(init.fieldAxis ?? { x: 0, y: 0, z: 1 })
    this.polePitchMm = Math.max(4, init.polePitchMm ?? 24)
    this.enabled = init.enabled ?? true
  }
}

// ─── Sphere Electromagnetic Force & Anisotropic Eddy-Current Integrator ──────

export function integrateSphereElectromagnetics3D(
  dt: number,
  posMm: Vec3,
  velMmPerS: Vec3,
  angVelSurfaceMmPerS: Vec3,
  radiusMm: number,
  massKg: number,
  mat: ResolvedPhysicalMaterial3D,
  poles: readonly MagneticPole3D[],
  eddyZones: readonly EddyBrakeZone3D[],
): void {
  const hasFerromagnetism = mat.magneticSusceptibility > 1e-4 && mat.saturationPolarizationT > 1e-4
  const sigma = mat.electricalConductivitySPerM
  const hasConductivity = sigma > 1

  if (!hasFerromagnetism && !hasConductivity) return

  const rM = radiusMm * 1e-3
  const rM3 = rM * rM * rM
  const rM5 = rM3 * rM * rM
  const volumeM3 = (4 / 3) * Math.PI * rM3

  // 1. Superpose total 3D B(r) and spatial Jacobian G = ∇B(r) across all 3D MagneticPole3D sources
  if (poles.length > 0) {
    let Bx = 0,
      By = 0,
      Bz = 0
    let g00 = 0,
      g01 = 0,
      g02 = 0,
      g11 = 0,
      g12 = 0,
      g22 = 0
    let anyField = false

    for (let i = 0; i < poles.length; i++) {
      const sample = poles[i].sampleField3D(posMm)
      if (!sample) continue
      anyField = true
      Bx += sample.B.x
      By += sample.B.y
      Bz += sample.B.z
      const g = sample.gradTPerM
      g00 += g[0]
      g01 += g[1]
      g02 += g[2]
      g11 += g[4]
      g12 += g[5]
      g22 += g[8]
    }

    if (anyField) {
      const B2 = Bx * Bx + By * By + Bz * Bz
      const Bmag = Math.sqrt(B2)

      // 1a. Ferromagnetic sphere magnetization with N_d = 1/3 demagnetization & saturation J_sat
      if (hasFerromagnetism && Bmag > 1e-7) {
        const chiEff = mat.magneticSusceptibility / (1 + mat.magneticSusceptibility / 3)
        const mSat = mat.saturationPolarizationT / MU_0
        const magAmp = mSat * Math.tanh((chiEff * Bmag) / mat.saturationPolarizationT)
        const dipoleMoment = volumeM3 * magAmp
        const invB = 1 / Bmag
        const mx = dipoleMoment * Bx * invB
        const my = dipoleMoment * By * invB
        const mz = dipoleMoment * Bz * invB

        const fxN = g00 * mx + g01 * my + g02 * mz
        const fyN = g01 * mx + g11 * my + g12 * mz
        const fzN = g02 * mx + g12 * my + g22 * mz
        const kAcc = (1000 * dt) / massKg
        velMmPerS.x += fxN * kAcc
        velMmPerS.y += fyN * kAcc
        velMmPerS.z += fzN * kAcc
      }

      // 1b. Conducting-sphere anisotropic eddy-current spin torque & translational Lenz drag
      if (hasConductivity && B2 > 1e-10) {
        const gammaRot = (Math.PI * sigma * rM3 * B2) / (3 * massKg)
        if (gammaRot * dt > 1e-8) {
          const bHat: Vec3 = { x: Bx / Bmag, y: By / Bmag, z: Bz / Bmag }
          const wParScalar = dot3(angVelSurfaceMmPerS, bHat)
          const wPar = scale3(bHat, wParScalar)
          const wPerp = sub3(angVelSurfaceMmPerS, wPar)
          const decay = Math.exp(-gammaRot * dt)
          const nextW = add3(wPar, scale3(wPerp, decay))
          angVelSurfaceMmPerS.x = nextW.x
          angVelSurfaceMmPerS.y = nextW.y
          angVelSurfaceMmPerS.z = nextW.z
        }

        const vxM = velMmPerS.x * 1e-3
        const vyM = velMmPerS.y * 1e-3
        const vzM = velMmPerS.z * 1e-3
        const ux = g00 * vxM + g01 * vyM + g02 * vzM
        const uy = g01 * vxM + g11 * vyM + g12 * vzM
        const uz = g02 * vxM + g12 * vyM + g22 * vzM
        const gtUx = g00 * ux + g01 * uy + g02 * uz
        const gtUy = g01 * ux + g11 * uy + g12 * uz
        const gtUz = g02 * ux + g12 * uy + g22 * uz

        const coeff = ((2 * Math.PI) / 15) * sigma * rM5
        const gFrob2 = g00 * g00 + g11 * g11 + g22 * g22 + 2 * (g01 * g01 + g02 * g02 + g12 * g12)
        const maxRate = (coeff * gFrob2) / massKg
        const stepGain = (1000 * dt * coeff) / (massKg * (1 + maxRate * dt))
        velMmPerS.x -= gtUx * stepGain
        velMmPerS.y -= gtUy * stepGain
        velMmPerS.z -= gtUz * stepGain
      }
    }
  }

  // 2. Multipole alternating-polarity EddyBrakeZone3D strips (conductors only, σ > 0)
  if (hasConductivity && eddyZones.length > 0) {
    for (let i = 0; i < eddyZones.length; i++) {
      const zone = eddyZones[i]
      if (!zone.enabled || zone.fluxDensityT <= 1e-6) continue
      if (!zone.volume.containsPoint3D(posMm, radiusMm * 0.5)) continue

      const B2 = zone.fluxDensityT * zone.fluxDensityT
      const gammaRot = (Math.PI * sigma * rM3 * B2) / (3 * massKg)
      const wParScalar = dot3(angVelSurfaceMmPerS, zone.fieldAxis)
      const wPar = scale3(zone.fieldAxis, wParScalar)
      const wPerp = sub3(angVelSurfaceMmPerS, wPar)
      const rotDecay = Math.exp(-gammaRot * dt)
      const nextW = add3(wPar, scale3(wPerp, rotDecay))
      angVelSurfaceMmPerS.x = nextW.x
      angVelSurfaceMmPerS.y = nextW.y
      angVelSurfaceMmPerS.z = nextW.z

      const kWave = (2 * Math.PI) / (zone.polePitchMm * 1e-3)
      const kR = kWave * rM
      const multipolePenetrationFactor = 1 / (1 + (kR * kR * kR) / 3)
      const gammaTrans =
        ((((2 * Math.PI) / 15) * sigma * rM5 * kWave * kWave * B2) / massKg) *
        multipolePenetrationFactor
      const transDecay = Math.exp(-gammaTrans * dt)
      const vAxis = scale3(zone.fieldAxis, dot3(velMmPerS, zone.fieldAxis))
      const vPlane = sub3(velMmPerS, vAxis)
      const nextVel = add3(
        scale3(vPlane, transDecay),
        scale3(vAxis, Math.exp(-0.5 * gammaTrans * dt)),
      )
      velMmPerS.x = nextVel.x
      velMmPerS.y = nextVel.y
      velMmPerS.z = nextVel.z
    }
  }
}

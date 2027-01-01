// Physical playfield switches and audio/lamp cues for the widebody (660x1240)
// ~50-mechanism, 3-ramp, zero-magnetic-trap Aurora Berg table.
export type Switch =
  | 'pop'        // 0..3: 4 Aurora Crystal Attack Bumpers (top-center); 4..5: 2 Veil-Vent Thermal Bumpers (mid-right)
  | 'resonator'  // 0: isolated Harp Resonator Bumper (upper-left prism alcove)
  | 'obelisk'    // 0..2: 3 solid bash faces of the 3D Omega Obelisk monolith (Aurora, Fire, Pressure)
  | 'captive'    // 0: Forge Anvil impact target struck via the 2-ball Newton's-cradle captive steel forge
  | 'prism'      // 0..2: 3 staged climb sensors on West Aurora Prism 3D Ramp (2 = summit -> Prism Diverter)
  | 'bridge'     // 0..2: 3 staged climb sensors on Center-Diagonal Aurora Sky-Bridge 3D Overpass Ramp
  | 'vein'       // 0..2: 3 staged climb sensors on East Volcanic Fire-Vein 3D Ramp (2 = summit -> Vein Diverter)
  | 'divert'     // 0: West Prism Diverter routed to Mid-Left Shelf Flipper; 1: East Vein Diverter routed to Upper-Right Terrace Flipper
  | 'scoop'      // 0: Promenade Archive Mechanical Kickout Scoop (upper-left); 1: Drowned Ledge Mechanical Kickout Scoop (mid-right)
  | 'chute'      // 0..5: 6 sequential Fire-Core gate rollovers in the right Heat-Vein Chute
  | 'abyssChute' // 0: outer-left 1-way 5-step Abyssal Pressure Orbit completion
  | 'drop'       // 0..2: Snowdrift Multiplier Drops; 3..5: Obelisk Retractable Shield Drops; 6..8: Forge Booster Drops
  | 'bank'       // 0..2: Spire Ward Hazards; 3..5: Accord Mission Select; 6..8: Chronicle Commendations; 9..11: Shelf Collapse Hazards
  | 'lane'       // 0..2: top I-C-E rollovers
  | 'spinner'    // 0: West Aurora-Harp Orbit Spinner; 1: East Veil-Vent Chute Spinner; 2: Center Fissure Spinner
  | 'lock'       // 0..1: physical Lens-Cathedral 2-ball gravity lock cradle sensors
  | 'release'    // 0..1: mechanical gravity lock release
  | 'sling'      // 0: left slingshot; 1: right slingshot
  | 'post'       // 0: deployable Hearth-Seal Center Post physical rebound
  | 'kickback'   // 0: Left Spire Ward coil kickback; 1: Right Shelf Bypass coil kickback
  | 'inlane'     // 0: left inlane; 1: right inlane
  | 'outlane'    // 0: left outlane; 1: right outlane
  | 'rebound'    // live rubber rebound
  | 'wall'       // non-scoring steel/rail click
  | 'flip'       // 0..3: 4 asymmetric flippers
  | 'bat'        // 0..3: steel-on-bat contact
  | 'launch'     // coiled spring plunger strike
  | 'entry'      // ball clears one-way shooter gate
  | 'upper'      // soft plunge drop onto Upper-Right Stack Terrace Flipper
  | 'gate'       // mechanical gate / diverter actuation click
  | 'drain'      // ball drains below y = 1175

export type Hit = (type: Switch, index: number, strength: number, pan: number, ballId: number) => void

export type Cue =
  | Switch
  | 'scoopEject'
  | 'shieldOpen'
  | 'lockBall'
  | 'accord'
  | 'abyss'
  | 'transition'
  | 'victory'
  | 'jackpot'
  | 'super'
  | 'missionStart'
  | 'missionStage'
  | 'missionDone'
  | 'missionAbort'
  | 'rankUp'
  | 'converge'
  | 'multiplier'
  | 'upgrade'
  | 'commendation'
  | 'booster'
  | 'postUp'
  | 'breach'
  | 'bonus'
  | 'gameover'
  | 'tilt'
  | 'save'
  | 'skill'
  | 'extra'
  | 'combo'

export type Play = (cue: Cue, strength?: number, pan?: number, index?: number) => void

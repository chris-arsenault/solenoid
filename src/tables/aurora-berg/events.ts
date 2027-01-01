// Physical playfield switches and audio/lamp cues for the widebody (660x1240)
// zero-magnet Aurora Berg table.
export type Switch =
  | 'pop'        // indices 0..3: 4 Veil Vents Thermal Bumpers (mid-right cavern)
  | 'resonator'  // index 0: isolated Harp Resonator Bumper (upper-left prism alcove)
  | 'obelisk'    // indices 0..2: 3 solid bash faces of the Omega Obelisk monolith (Aurora, Fire, Pressure)
  | 'captive'    // index 0: Forge Core impact target struck by the physical captive steel ball
  | 'bridge'     // indices 0..2: 3 staged climb sensors along the Diagonal Aurora Bridge ramp
  | 'chute'      // indices 0..5: 6 sequential Fire-Core rollovers in the right Heat-Vein Chute
  | 'abyssChute' // index 0: upper-left 1-way Abyssal Pressure Chute completion
  | 'drop'       // indices 0..2: Snowdrift Multiplier Drops (upper-left); 3..5: Forge Booster Drops (mid-right)
  | 'bank'       // 0..2: Spire Ward Hazards; 3..5: Accord Mission Select; 6..8: Chronicle Commendations; 9..11: Shelf Collapse Hazards
  | 'lane'       // indices 0..2: top I-C-E rollovers
  | 'spinner'    // 0: West Harp Spinner; 1: East Ventilation Spinner
  | 'lock'       // indices 0..1: physical gravity lock alley sensors behind Snowdrift Drops
  | 'release'    // indices 0..1: gravity lock release
  | 'sling'      // 0: left sling; 1: right sling
  | 'post'       // index 0: deployable Center Post (Hearth Seal) physical rebound
  | 'kickback'   // 0: Left Spire Ward kickback; 1: Right Shelf Bypass kickback
  | 'inlane'     // 0: left inlane; 1: right inlane
  | 'outlane'    // 0: left outlane; 1: right outlane
  | 'rebound'    // rubber wall rebound (used for Time Warp-style rebound missions)
  | 'wall'       // non-scoring rail click
  | 'flip'       // indices 0..3: 4 flippers
  | 'bat'        // indices 0..3: steel-on-bat contact
  | 'launch'     // plunger strike
  | 'entry'      // ball clears shooter gate
  | 'upper'      // soft plunge drop onto Upper-Right Terrace Flipper
  | 'gate'       // mechanical gate click
  | 'drain'      // ball drains below y = 1175

export type Hit = (type: Switch, index: number, strength: number, pan: number, ballId: number) => void

export type Cue =
  | Switch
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

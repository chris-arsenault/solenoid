export type Power = 'aurora' | 'fire' | 'pressure'
export type TriadZone = Power | 'center'

export interface Triad {
  aurora: number
  fire: number
  pressure: number
}

export function centerTriad(): Triad {
  return { aurora: 1 / 3, fire: 1 / 3, pressure: 1 / 3 }
}

export function normalizeTriad(t: Triad) {
  const sum = Math.max(1e-6, t.aurora + t.fire + t.pressure)
  t.aurora /= sum
  t.fire /= sum
  t.pressure /= sum
}

// Pull the Triad alignment resonator toward one of the three distinct Berg powers.
export function pullTriad(t: Triad, power: Power, amount: number) {
  const k = Math.max(0, Math.min(0.65, amount))
  t[power] += k * (1 - t[power])
  for (const key of ['aurora', 'fire', 'pressure'] as const) {
    if (key !== power) t[key] *= 1 - k
  }
  normalizeTriad(t)
}

export function inZone(t: Triad, zone: TriadZone) {
  if (zone === 'center') return t.aurora >= 0.24 && t.fire >= 0.24 && t.pressure >= 0.24
  return t[zone] >= 0.42
}

export function inTightCenter(t: Triad) {
  return t.aurora >= 0.27 && t.fire >= 0.27 && t.pressure >= 0.27
}

export function triadExcess(t: Triad): Power | null {
  if (t.aurora > 0.72) return 'aurora'
  if (t.fire > 0.72) return 'fire'
  if (t.pressure > 0.72) return 'pressure'
  return null
}

// Convert barycentric Triad weights into 2D playfield coordinates inside an
// equilateral triangle centered at (cx, cy) with circumradius r.
// Top apex = Aurora, Bottom-Right = Fire, Bottom-Left = Pressure.
export function triadVertices(cx: number, cy: number, r: number) {
  return {
    aurora: { x: cx, y: cy - r },
    fire: { x: cx + r * Math.cos(Math.PI / 6), y: cy + r * Math.sin(Math.PI / 6) },
    pressure: { x: cx - r * Math.cos(Math.PI / 6), y: cy + r * Math.sin(Math.PI / 6) },
  }
}

export function triadPoint(t: Triad, cx: number, cy: number, r: number) {
  const v = triadVertices(cx, cy, r)
  return {
    x: t.aurora * v.aurora.x + t.fire * v.fire.x + t.pressure * v.pressure.x,
    y: t.aurora * v.aurora.y + t.fire * v.fire.y + t.pressure * v.pressure.y,
  }
}

export const RANKS = [
  'QUARRY HAND',
  'SPIRE READER',
  'CORE-KEEPER',
  'ACCORD COURIER',
  'LENS AUDITOR',
  'SHADOW-BROKER',
  'DEPTH CARTOGRAPHER',
  'GRAND AUDITOR',
  'KEEPER OF THE BERG',
] as const

export interface MissionDef {
  id: number
  tier: 0 | 1 | 2 | 3 | 4
  slot: 0 | 1 | 2 | 3
  special: boolean
  name: string
  short: string
  zone: TriadZone
  phases: 1 | 2 | 8
  goal: number
  phase2Goal?: number
  reward: number
  pips: number
  hint: string
  phase2Hint?: string
}

export const TRANSITION_STEPS = [
  { index: 0, label: 'DROP 3 TARGETS (ANY BANK)', short: 'DROPS 3X', goal: 3 },
  { index: 1, label: '3 STANDUPS OR ANY SCOOP', short: 'BANKS/SCOOP', goal: 3 },
  { index: 2, label: '5 ROLLOVERS OR SCOOPS', short: 'LANES 5X', goal: 5 },
  { index: 3, label: 'HEAT CHUTE, VEIN OR LEDGE', short: 'HEAT / VEIN', goal: 1 },
  { index: 4, label: 'PRISM, BRIDGE OR ARCHIVE', short: 'PRISM/BRIDGE', goal: 1 },
  { index: 5, label: 'SPIN 3 SPINNERS 10 TURNS', short: 'SPINNER 10X', goal: 10 },
  { index: 6, label: 'NEWTON FORGE + OBELISK', short: 'FORGE+OBELISK', goal: 2 },
  { index: 7, label: 'SHOOT ABYSSAL ORBIT!', short: 'ABYSS ORBIT', goal: 1 },
] as const

export const MISSIONS: readonly MissionDef[] = [
  // Tier 0 (Rank 1 — Training across 3 Ramps, Lanes/Scoops, 7 Bumpers & 7 Banks)
  {
    id: 0,
    tier: 0,
    slot: 0,
    special: false,
    name: 'PRISM & BRIDGE',
    short: 'RAMP TRAIN',
    zone: 'aurora',
    phases: 1,
    goal: 3,
    reward: 180000,
    pips: 1,
    hint: 'CLIMB ANY 3D RAMP 3X',
  },
  {
    id: 1,
    tier: 0,
    slot: 1,
    special: false,
    name: 'SPIRE ENTRY',
    short: 'SPIRE ENTRY',
    zone: 'aurora',
    phases: 1,
    goal: 3,
    reward: 185000,
    pips: 1,
    hint: 'I-C-E LANES OR ARCHIVE SCOOP',
  },
  {
    id: 2,
    tier: 0,
    slot: 2,
    special: false,
    name: 'VENT PRACTICE',
    short: 'VENT PRAC',
    zone: 'fire',
    phases: 1,
    goal: 8,
    reward: 200000,
    pips: 1,
    hint: '7 BUMPERS OR FIRE-VEIN (+2)',
  },
  {
    id: 3,
    tier: 0,
    slot: 3,
    special: true,
    name: 'ARCHIVAL SURVEY',
    short: 'SURVEY ★',
    zone: 'pressure',
    phases: 1,
    goal: 9,
    reward: 330000,
    pips: 2,
    hint: '9 TARGETS OR SCOOPS (+3)',
  },

  // Tier 1 (Ranks 2–3 — Patrol, introducing 2-phase cross-flipper missions)
  {
    id: 4,
    tier: 1,
    slot: 0,
    special: false,
    name: 'NEWTON FORGE',
    short: 'CORE HUNT',
    zone: 'fire',
    phases: 1,
    goal: 12,
    reward: 270000,
    pips: 1,
    hint: 'FORGE (+3), VEIN/LEDGE (+2)',
  },
  {
    id: 5,
    tier: 1,
    slot: 1,
    special: false,
    name: 'THERMAL RESCUE',
    short: 'THERM RESC',
    zone: 'fire',
    phases: 2,
    goal: 3,
    phase2Goal: 1,
    reward: 310000,
    pips: 1,
    hint: 'CLEAR FORGE BOOSTER DROPS',
    phase2Hint: 'LEDGE SCOOP OR ABYSS ORBIT',
  },
  {
    id: 6,
    tier: 1,
    slot: 2,
    special: false,
    name: 'VEIN SURGE',
    short: 'VEIN SURGE',
    zone: 'fire',
    phases: 2,
    goal: 3,
    phase2Goal: 8,
    reward: 320000,
    pips: 1,
    hint: 'I-C-E LANES OR FIRE-VEIN',
    phase2Hint: 'BUMPERS 8X OR LEDGE (+3)',
  },
  {
    id: 7,
    tier: 1,
    slot: 3,
    special: true,
    name: 'OBELISK BREACH',
    short: 'BREACH ★',
    zone: 'center',
    phases: 2,
    goal: 3,
    phase2Goal: 1,
    reward: 460000,
    pips: 2,
    hint: 'SHIELD DROPS OR 3 FACES',
    phase2Hint: 'ABYSS OR ARCHIVE SCOOP',
  },

  // Tier 2 (Ranks 4–5 — Hazard & Shield Breaches)
  {
    id: 8,
    tier: 2,
    slot: 0,
    special: false,
    name: 'SHELF COLLAPSE',
    short: 'SHELF COLL',
    zone: 'fire',
    phases: 2,
    goal: 3,
    phase2Goal: 1,
    reward: 370000,
    pips: 1,
    hint: 'LIGHT ALL 3 RIGHT HAZARDS',
    phase2Hint: 'LEDGE SCOOP OR ABYSS ORBIT',
  },
  {
    id: 9,
    tier: 2,
    slot: 1,
    special: false,
    name: 'SPIRE RADIATION',
    short: 'SPIRE RAD',
    zone: 'aurora',
    phases: 2,
    goal: 3,
    phase2Goal: 1,
    reward: 370000,
    pips: 1,
    hint: 'LIGHT ALL 3 LEFT HAZARDS',
    phase2Hint: 'CLIMB PRISM OR SKY-BRIDGE',
  },
  {
    id: 10,
    tier: 2,
    slot: 2,
    special: false,
    name: 'FORGE CRACKING',
    short: 'FORGE CRACK',
    zone: 'fire',
    phases: 2,
    goal: 3,
    phase2Goal: 2,
    reward: 400000,
    pips: 1,
    hint: 'NEWTON CAPTIVE FORGE 3X',
    phase2Hint: 'STRIKE OMEGA OBELISK 2X',
  },
  {
    id: 11,
    tier: 2,
    slot: 3,
    special: true,
    name: 'HARP PLAGUE',
    short: 'HARP PLAG ★',
    zone: 'aurora',
    phases: 2,
    goal: 35,
    phase2Goal: 6,
    reward: 560000,
    pips: 2,
    hint: 'SPIN 3 SPINNERS 35 TURNS',
    phase2Hint: 'LIGHT ALL 6 HEAT-VEIN GATES',
  },

  // Tier 3 (Ranks 6–7 — Command & Diverter Cross-Feeds)
  {
    id: 12,
    tier: 3,
    slot: 0,
    special: false,
    name: 'ARCHIVE RETRIEVAL',
    short: 'ARCH RETR',
    zone: 'aurora',
    phases: 2,
    goal: 2,
    phase2Goal: 1,
    reward: 480000,
    pips: 1,
    hint: 'RESONATOR OR PRISM RAMP 2X',
    phase2Hint: 'COLLECT AT ARCHIVE SCOOP',
  },
  {
    id: 13,
    tier: 3,
    slot: 1,
    special: false,
    name: 'BERG RECON',
    short: 'BERG RECON',
    zone: 'center',
    phases: 1,
    goal: 15,
    reward: 500000,
    pips: 1,
    hint: 'RAMPS/SCOOPS (+2) OR LANES',
  },
  {
    id: 14,
    tier: 3,
    slot: 2,
    special: false,
    name: 'ABYSSAL ENGINE',
    short: 'ABYSS ENG',
    zone: 'pressure',
    phases: 1,
    goal: 3,
    reward: 520000,
    pips: 1,
    hint: 'ABYSS ORBIT OR SCOOPS 3X',
  },
  {
    id: 15,
    tier: 3,
    slot: 3,
    special: true,
    name: 'TEMPORAL ECHO',
    short: 'TEMP ECHO ★',
    zone: 'pressure',
    phases: 2,
    goal: 20,
    phase2Goal: 2,
    reward: 700000,
    pips: 2,
    hint: '20 BUMPERS / SLINGS / POST',
    phase2Hint: '2 RAMP SUMMITS OR SCOOPS',
  },

  // Tier 4 (Ranks 8–9 — Ultimate 8-Step Maelstrom Wizard Mode)
  {
    id: 16,
    tier: 4,
    slot: 3,
    special: true,
    name: 'THE TRANSITION',
    short: 'TRANSITN ★',
    zone: 'center',
    phases: 8,
    goal: 8,
    reward: 2500000,
    pips: 3,
    hint: '8-STEP MAELSTROM WIZARD MODE',
  },
]

export function tierForRank(rank: number): 0 | 1 | 2 | 3 | 4 {
  if (rank <= 0) return 0
  if (rank <= 2) return 1
  if (rank <= 4) return 2
  if (rank <= 6) return 3
  return 4
}

export function missionFor(rank: number, slot: 0 | 1 | 2 | 3): MissionDef {
  const tier = tierForRank(rank)
  if (tier === 4) return MISSIONS[16]
  return MISSIONS.find((m) => m.tier === tier && m.slot === slot) ?? MISSIONS[tier * 4]
}

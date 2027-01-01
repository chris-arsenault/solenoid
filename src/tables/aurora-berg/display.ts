import { label, type Cabinet } from '../../engine/cabinet'
import type { Cue } from './events'
import type { Game } from './game'
import { TRANSITION_STEPS } from './missions'

const panel = document.querySelector<HTMLCanvasElement>('#matrix')!.getContext('2d')!
let previous = -1
let flashUntil = 0

const celebrateCues = new Set<Cue>([
  'rankUp',
  'missionDone',
  'missionStage',
  'converge',
  'accord',
  'abyss',
  'transition',
  'victory',
  'jackpot',
  'super',
  'skill',
  'lockBall',
  'shieldOpen',
  'scoopEject',
  'breach',
  'commendation',
  'multiplier',
  'booster',
  'upgrade',
  'extra',
  'postUp',
  'combo',
])

export function celebrate(cue: Cue, tick: number) {
  if (celebrateCues.has(cue)) {
    flashUntil = tick + 960
  }
}

// 144x26 dot-matrix aurora spires, Triad pulse bars, and celebration shimmer.
function bergMatrix(game: Game, tick: number) {
  const frame = Math.floor(tick / 90)
  if (frame === previous) return
  previous = frame
  panel.clearRect(0, 0, 144, 26)
  const glow = tick < flashUntil && frame % 4 < 2
  const spireHeights = [5, 11, 16, 13, 8, 6, 4, 4, 6, 9, 14, 17, 12, 7, 5, 4]
  spireHeights.forEach((h, i) => {
    const x = i * 9
    const lit =
      i < 4
        ? game.triad.aurora > 0.3
        : i >= 12
          ? game.triad.fire > 0.3
          : game.triad.pressure > 0.3
    const col = glow
      ? '#a8fce5'
      : lit
        ? i < 4
          ? '#3cf5be'
          : i >= 12
            ? '#ff9838'
            : '#6cbfff'
        : '#224552'
    panel.fillStyle = col
    for (let y = 0; y < h; y++) {
      const w = Math.max(1, Math.round(7 * (1 - y / (h + 2))))
      panel.fillRect(x + Math.floor((8 - w) / 2), 25 - y, w, 1)
    }
  })
  // Curtain shimmer dots at top of DMD margins (or full banner shimmer in multiball/wizard).
  const fullShimmer = game.mode !== 'single' || game.obeliskBreached || glow
  for (let i = 0; i < 16; i++) {
    if (!fullShimmer && i >= 4 && i <= 11) continue
    const y = 1 + ((i * 3 + frame) % 6)
    panel.fillStyle = glow ? '#ffd56a' : i < 4 ? '#55f6c4' : i >= 12 ? '#ff9838' : '#7ac8ff'
    panel.fillRect(i * 9 + 3, y, 2, 1)
  }
}

function readout(g: Game) {
  const p = g.physics
  if (g.gameOver) return 'BOTH FLIPS TO REPLAY'
  if (g.tilted) return 'BONUS FORFEITED'
  if (g.message) return g.message
  if (p.ready) return 'FLIP TO MOVE I-C-E STAR'
  if (g.mode === 'accord') {
    if (g.superLit) {
      return 'SKY-BRIDGE SUPER ' + Math.round((3 * g.pot) / 1000) + 'K'
    }
    return (
      'ACCORD JP ' +
      (3 - g.jackpotsRemaining) +
      '/3 · ' +
      Math.round(g.pot / 1000) +
      'K'
    )
  }
  if (g.mode === 'abyss') {
    if (g.superLit) {
      return 'SKY-BRIDGE SUPER ' + Math.round((3 * g.pot) / 1000) + 'K'
    }
    return (
      'ABYSS JP ' +
      (3 - g.jackpotsRemaining) +
      '/3 · ' +
      Math.round(g.pot / 1000) +
      'K'
    )
  }
  if (g.mode === 'transition') {
    const step = TRANSITION_STEPS[g.transitionNextStep]
    const cur = g.transitionProgress[g.transitionNextStep]
    return (
      'SEAL ' +
      (g.transitionStage + 1) +
      '/8 · ' +
      step.short +
      (step.goal > 1 ? ' ' + cur + '/' + step.goal : '')
    )
  }
  if (g.mode === 'victory') return 'ALL MAJOR SHOTS PAY 250K'
  if (g.activeMission) {
    const phase = g.activeMission.phases === 2 ? 'P' + g.missionPhase + '/2 · ' : ''
    return (
      phase +
      'ALIGN ' +
      g.activeMission.zone.toUpperCase() +
      (g.aligned ? ' OK' : ' DRIFT!') +
      ' ' +
      Math.round(g.stability) +
      '%'
    )
  }
  if (g.obeliskBreached) {
    return 'OBELISK BREACH 2X · PULSE ' + g.obeliskPulse + 'HZ'
  }
  if (g.excess) return 'EXCESS ' + g.excess.toUpperCase() + ' · BALANCE TRIAD'
  if (g.outlaneExtraLit) return 'LIT OUTLANE · EXTRA BALL READY'
  if (g.save > 0) return 'BALL SAVE ' + Math.ceil(g.save) + ' SEC'
  if (p.post.up) return 'HEARTH POST ' + Math.ceil(p.post.timer) + ' SEC'
  if (g.ledgeStokes >= 2) {
    return (
      'LEDGE STASH ' +
      Math.round(g.ledgeStash / 1000) +
      'K · PULSE ' +
      g.obeliskPulse +
      'HZ'
    )
  }
  if (g.abyssStep > 0) {
    return (
      'ABYSS ' +
      g.abyssStep +
      '/5 · COMM ' +
      g.commendationLevel +
      '/3 · ' +
      g.rankName
    )
  }
  if (g.commendationLevel > 0) {
    return 'COMMEND ' + g.commendationLevel + '/3 · ' + g.rankName
  }
  return g.rankName + ' · ' + g.totalMult + 'X FIELD'
}

function cabinetHint(game: Game, { paused, pulling }: Cabinet) {
  if (paused) return 'Play paused'
  if (game.gameOver) return 'Hold both to replay'
  if (game.tilted) return 'Tilt'
  if (pulling) return 'Release to plunge'
  if (game.physics.ready) return 'Hold both to plunge'
  if (game.mode === 'transition') return '4 Flippers · Complete 8 seals'
  if (game.activeMission) return '4 Flippers · Triad ' + game.activeMission.zone
  if (game.obeliskBreached) return '4 Flippers · Obelisk Breach open'
  if (game.excess) return '4 Flippers · Balance Triad'
  return '4 Flippers · 3 Ramps · Triad'
}

const modeNames = {
  single: '',
  accord: 'ACCORD MB',
  abyss: 'ABYSS 3X',
  transition: 'TRANSITION',
  victory: 'VICTORY',
} as const

export function display(game: Game, cabinet: Cabinet) {
  const { paused, pulling, spring, clock, best } = cabinet
  const p = game.physics

  label('#ball', 'BALL ' + game.ball + '/3')
  label(
    '#bonus',
    game.mode === 'single'
      ? 'RANK ' + (game.rank + 1) + '/9 · ' + game.totalMult + 'X'
      : modeNames[game.mode],
  )

  const statusTimer = game.activeMission
    ? 'STAB ' + Math.round(game.stability) + '%'
    : p.post.up
      ? 'POST ' + Math.ceil(p.post.timer) + 'S'
      : game.obeliskBreached
        ? 'PULSE ' + game.obeliskPulse + 'HZ'
        : ''
  label('#best', statusTimer || 'HI ' + String(Math.max(best, game.score)).padStart(6, '0'))

  const plunge = p.balls.find((b) => !b.auto && b.route === 'launch')
  label(
    '#goal',
    paused
      ? 'PAUSED'
      : pulling
        ? 'POWER ' + Math.round(spring * 100) + '%'
        : plunge
          ? plunge.vy > 0
            ? 'HOLD LONGER TO LAUNCH'
            : 'WATCH THE LIT LANE'
          : game.goal,
  )

  const skillTargets = ['I-LANE  88-100%', 'C-LANE  81-87%', 'E-LANE  71-80%']
  label(
    '#readout',
    paused
      ? game.goal
      : pulling && game.skill >= 0
        ? 'STAR  ' + skillTargets[game.skill]
        : readout(game),
  )

  bergMatrix(game, clock)
  label('#hint', cabinetHint(game, cabinet))
}

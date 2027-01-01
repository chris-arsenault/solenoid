import { label, type Cabinet } from '../../engine/cabinet'
import type { Game } from './game'
import { nextSeal } from './objective'
import type { Cue } from './events'

// Dots in the two margins of the score window. Four districts of windows
// light as the power station comes back online.
const panel = document.querySelector<HTMLCanvasElement>('#matrix')!.getContext('2d')!
const amber = '#ff9021'
const buildings = [7, 9, 5, 8, 4, 6, 3, 4, 6, 5, 4, 8, 10, 7, 9, 6]
let previous = -1
let arc = 0

export function celebrate(cue: Cue, tick: number) {
  if (['surge', 'victory', 'jackpot', 'seal', 'super', 'phase', 'skill', 'pair', 'lock'].includes(cue))
    arc = tick + 960
}

function skyline(game: Game, tick: number) {
  const frame = Math.floor(tick / 90)
  if (frame === previous) return
  previous = frame
  panel.clearRect(0, 0, 144, 26)
  const flash = tick < arc && frame % 4 < 2
  buildings.forEach((h, i) => {
    const x = i * 9
    const lit =
      game.mode === 'victory' ||
      (game.mode === 'black' ? game.ground[+(i >= 8)] : game.seals[Math.floor(i / 4)])
    panel.fillStyle = flash ? '#984009' : '#542207'
    panel.fillRect(x, 26 - h, 8, h)
    if (i % 3 === 1) panel.fillRect(x + 4, 22 - h, 1, 4)
    panel.fillStyle = lit ? amber : '#913806'
    for (let j = 2; j < h; j += 2)
      for (let k = 1; k < 8; k += 2)
        if ((j * 3 + k + i * 7) % 5 > (lit ? 0 : 2)) panel.fillRect(x + k, 26 - j, 1, 1)
  })
  for (const dir of [-1, 1]) {
    const x = 72 + dir * 61
    const dot = (dx: number, y: number, w = 1) => panel.fillRect(x + dx, y, w, 1)
    // Transmission towers carry a moving pulse in towards the score.
    panel.fillStyle = flash ? amber : '#be490a'
    for (let y = 0; y < 18; y++) {
      const d = 1 + Math.floor(y / 5)
      dot(-d, y + 4)
      dot(d, y + 4)
      dot((y % (2 * d)) - d, y + 4)
    }
    for (const y of [5, 9, 13]) {
      dot(-6, y, 13)
      for (const a of [-6, 6]) dot(a, y + 1)
    }
    panel.fillStyle = amber
    dot(-1, 2, 3)
    if (frame % 10 < 5) dot(0, 1)
    if (flash) {
      let dx = 0
      for (let y = 1; y <= 20; y++) {
        dx += ((y + frame) % 5 === 0 ? 3 : -1) * dir
        dot(dx, y, 2)
      }
    }
  }
}

function readout(g: Game) {
  const p = g.physics
  if (g.gameOver) return 'BOTH FLIPS TO REPLAY'
  if (g.tilted) return 'BONUS FORFEITED'
  if (g.switchingRoute) return 'HOLD BOTH 0.5S TO SWITCH'
  if (g.left && g.right && g.canSelectRoute) return 'RIGHT RAMP ' + (p.upperRoute ? 'UPPER' : 'LOWER')
  if (p.magnet) return g.calledBank < 0 ? 'FIRE WHEN GREEN' : 'BOTH FLIPS TO FIRE'
  if (g.message) return g.message
  if (p.ready) return 'FLIP TO MOVE STAR'
  if (g.pairTime) return 'OTHER RAMP  ' + (g.pairs === 0 ? '300K' : g.pairs === 1 ? '500K' : '400K')
  if (g.lastChance) return 'JACKPOT  ' + g.pot / 1000 + 'K'
  if (g.mode === 'surge')
    return (
      (g.superSide >= 0 ? 'SUPER  ' : 'JACKPOT  ') + ((g.superSide >= 0 ? 3 : 1) * g.pot) / 1000 + 'K'
    )
  if (g.mode === 'phase') return 'PAIRS  ' + g.pairs
  if (g.mode === 'black') return 'RESTORE CITY POWER'
  if (g.mode === 'victory') return 'VICTORY MULTIBALL'
  if (g.blackReady) return 'ALL FOUR SEALS LIT'
  if (g.peakTime) return 'RIGHT ORBIT  ' + Math.ceil(g.peakValue / 1000) + 'K'
  if (g.phaseReady) return 'DISPATCH FOR 2 BALLS'
  if (p.spillEast) return '2 BALL · RIGHT ORBIT'
  if (g.save > 0) return 'BALL SAVE  ' + Math.ceil(g.save) + ' SEC'
  if (g.comboTime) return 'TRANSFER  ' + g.comboTime.toFixed(1) + ' SEC'
  const total = '   SEALS ' + g.seals.filter(Boolean).length + '/4'
  switch (nextSeal(g)) {
    case 'HYDRO':
      return 'HYDRO ' + g.hydro + '/4' + total
    case 'RELAY':
      return 'RELAY ' + g.relay + '/4' + total
    case 'GRID':
      return 'GRID ' + g.transformers.filter(Boolean).length + '/2' + total
    default:
      return 'LOCKS ' + p.locked + '/2' + total
  }
}

const mode = { phase: 'IN PHASE', surge: 'SURGE', black: 'BLACK START', victory: 'VICTORY' }
function cabinetHint(game: Game, { paused, pulling }: Cabinet) {
  if (paused) return 'Play paused'
  if (game.gameOver) return 'Hold both to replay'
  if (game.tilted) return 'Tilt'
  if (pulling) return 'Release to plunge'
  if (game.physics.ready) return 'Hold both to plunge'
  if (game.physics.magnet) return 'Both flippers fire'
  if (game.mode === 'phase') return 'Pair the ramps'
  const exit = game.physics.upperRoute ? 'Upper' : 'Lower'
  if (!game.canSelectRoute) return 'Right ramp · ' + exit
  if (game.switchingRoute) return 'Switching ramp…'
  if (game.left && game.right) return 'Right ramp · ' + exit
  return exit + ' · Hold both to switch'
}
export function display(game: Game, cabinet: Cabinet) {
  const { paused, pulling, spring, clock, best } = cabinet
  const p = game.physics
  label('#ball', 'BALL ' + game.ball + '/3')
  label('#bonus', game.mode === 'single' ? 'BONUS ' + game.bonusX + 'X' : mode[game.mode])
  const timer = p.magnet
    ? 'FIRE ' + p.coreTime.toFixed(1)
    : game.pairTime
      ? 'PAIR ' + game.pairTime.toFixed(1)
      : game.lastChance
        ? 'LAST ' + game.lastChance.toFixed(1)
        : game.peakTime
          ? 'PEAK ' + game.peakTime.toFixed(1)
          : ''
  label('#best', timer || 'HI ' + String(Math.max(best, game.score)).padStart(6, '0'))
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
  const target = ['LEFT   96-100%', 'MIDDLE   87-89%', 'RIGHT   75-81%']
  label(
    '#readout',
    paused ? game.goal : pulling && game.skill >= 0 ? 'STAR  ' + target[game.skill] : readout(game),
  )
  skyline(game, clock)
  label('#hint', cabinetHint(game, cabinet))
}

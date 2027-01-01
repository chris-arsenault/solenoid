import type { Game } from './game'

export const repairs = ['HYDRO', 'RELAY', 'GRID', 'SURGE']

// This is a suggestion, never a prerequisite. Follow the player's progress
// on another repair instead of always calling the first unlit insert.
export function nextSeal(g: Game) {
  const p = g.physics
  const [hydro, relay, grid, surge] = g.seals
  if (g.tilted || g.gameOver || g.mode === 'black' || g.mode === 'victory') return
  if (g.mode === 'surge' || g.lastChance) return surge ? undefined : 'SURGE'
  if (p.magnet) return grid ? undefined : 'GRID'
  if (g.relayTime) return relay ? undefined : 'RELAY'
  if (g.mode === 'phase') return hydro ? undefined : 'HYDRO'
  if (!surge && (p.rackOpen || p.locked || p.drops.some(Boolean))) return 'SURGE'
  if (!grid && g.transformers.includes(true)) return 'GRID'
  if (!relay && (g.relay || p.divertEast)) return 'RELAY'
  return repairs.find((_, i) => !g.seals[i])
}

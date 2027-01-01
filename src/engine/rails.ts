import { R, clamp, type Sphere } from './contact'

export interface Rail {
  x: number
  y: number
  x2: number
  y2: number
  r: number
}

interface Crossing {
  x: number
  y: number
  z: number
  w: number
}

// Precompute nearby walls once. Lower each clear guard only where a raised
// run crosses it, leaving 3 mm for the bed of the track.
export function railIndex<T extends Rail>(
  walls: readonly T[],
  length: number,
  glass: number,
  overhead: readonly Crossing[],
) {
  const guards = walls.map((w) => {
    const dx = w.x2 - w.x,
      dy = w.y2 - w.y
    const along = (p: { x: number; y: number }) =>
      clamp(((p.x - w.x) * dx + (p.y - w.y) * dy) / (dx * dx + dy * dy))
    const crosses = (s: Crossing, t: number) =>
      Math.hypot(w.x + dx * t - s.x, w.y + dy * t - s.y) < w.r + s.w / 2 + 2
    const cuts = overhead.filter((s) => crosses(s, along(s)))
    const heightAt = (b: Sphere) => {
      const t = along(b)
      let height = glass
      for (const s of cuts) if (crosses(s, t)) height = Math.min(height, s.z - 3)
      return height
    }
    return { ...w, heightAt }
  })
  const rows = Array.from({ length: Math.ceil(length / 50) }, (_, row) =>
    guards.filter(
      (w) => Math.min(w.y, w.y2) < (row + 1) * 50 + R + w.r && Math.max(w.y, w.y2) > row * 50 - R - w.r,
    ),
  )

  return (y: number) => rows[Math.floor(y / 50)] ?? []
}

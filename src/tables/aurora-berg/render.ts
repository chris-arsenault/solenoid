import { R } from '../../engine/contact'
import { drawLength } from '../../engine/plunger'
import type { Section } from '../../engine/ramps'
import { createSteel, drawBallShadow } from '../../engine/steel'
import type { Cue } from './events'
import type { Game } from './game'
import { inZone, triadPoint, triadVertices } from './missions'
import type { Ball, CaptiveBall } from './physics'
import { bridgeRamp } from './ramps'
import {
  abyssGate,
  banks,
  captiveChannel,
  center,
  centerPost,
  chuteRollovers,
  drops,
  inlanes,
  lanes,
  length,
  lockBar,
  lockPockets,
  lockUpperBar,
  obelisk,
  obeliskFaces,
  outlanes,
  pops,
  resonator,
  shooter,
  slingCorners,
  spinners,
  walls,
  width,
} from './table'

const lift = 0.66
const middle = center
const tau = Math.PI * 2

const auroraCol = '#3cf5be'
const iceCyan = '#4be8ff'
const violetCol = '#b57cff'
const fireCol = '#ff8e2b'
const moltenCol = '#ff5b24'
const pressureCol = '#5bb8ff'
const pressureDeep = '#8478ff'
const crimsonCol = '#ff3d5c'
const gold = '#ffd25a'
const paper = '#eef7ff'
const ink = '#050c16'

const bumperTierColors = [iceCyan, auroraCol, violetCol, '#fff7dc'] as const
const bumperTierLabels = ['1.5K', '3K', '5K', '8K'] as const
const spinnerTierLabels = ['1X', '2.5X', '5X'] as const
const abyssLabels = ['15K', '30K', '60K', '100K', 'BREACH'] as const
const fieldMultLabels = ['1X', '2X', '3X', '5X', '10X'] as const

type Paint = string | CanvasGradient
type Point = [number, number]

let clock = 0
const flashes = new Map<string, number>()

export function flash(cue: Cue, index = 0) {
  flashes.set(cue + index, clock)
}

function elapsed(cue: Cue, index = 0) {
  return clock - (flashes.get(cue + index) ?? -10000)
}

let c: CanvasRenderingContext2D

function gradient(x: number, y: number, x2: number, y2: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, x2, y2)
  colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col))
  return g
}

function circle(x: number, y: number, r: number, fill: Paint) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}

function path(p: Point[]) {
  c.beginPath()
  for (const [x, y] of p) c.lineTo(x, y)
}

function line(p: Point[], w: number, color: Paint) {
  path(p)
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke()
}

function segment(x: number, y: number, x2: number, y2: number, w: number, color: Paint) {
  line(
    [
      [x, y],
      [x2, y2],
    ],
    w,
    color,
  )
}

function polygon(p: Point[], color: Paint, w = 0, edge: Paint = ink) {
  path(p)
  c.closePath()
  c.fillStyle = color
  c.fill()
  if (w) {
    c.lineWidth = w
    c.strokeStyle = edge
    c.stroke()
  }
}

function plate(x: number, y: number, w: number, h: number, color: Paint, r = 3) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

function strokePlate(x: number, y: number, w: number, h: number, color: Paint, lw = 2, r = 3) {
  c.strokeStyle = color
  c.lineWidth = lw
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.stroke()
}

function print(
  x: number,
  y: number,
  text: string,
  size: number,
  color: Paint = paper,
  edge = 0,
  wide = false,
) {
  c.fillStyle = color
  c.font = wide ? '900 ' + size + 'px Orbitron' : '700 ' + size + 'px "Barlow Condensed"'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (edge) {
    c.lineWidth = edge
    c.strokeStyle = ink
    c.strokeText(text, x, y)
  }
  c.fillText(text, x, y)
}

function glow(x: number, y: number, r: number, color: string, power = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.36, color + '80')
  g.addColorStop(1, color + '00')
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = power
  circle(x, y, r, g)
  c.restore()
}

function lamp(x: number, y: number, r: number, color: string, lit: boolean, blur = 14) {
  c.save()
  if (lit) {
    c.shadowColor = color
    c.shadowBlur = blur
  }
  circle(x, y, r, lit ? color : '#0a1624')
  c.lineWidth = 1.8
  c.strokeStyle = lit ? paper : '#2f4e66'
  c.stroke()
  if (lit) {
    circle(x - r * 0.22, y - r * 0.26, r * 0.34, '#ffffffcc')
  }
  c.restore()
}

function chevron(x: number, y: number, angle: number, color: string, lit: boolean, size = 13) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  if (lit) {
    c.shadowColor = color
    c.shadowBlur = 14
  }
  polygon(
    [
      [0, -size],
      [size * 0.72, size * 0.58],
      [0, size * 0.18],
      [-size * 0.72, size * 0.58],
    ],
    lit ? color : '#0b1b29',
    1.8,
    lit ? paper : '#34556e',
  )
  c.restore()
}

function star(x: number, y: number, r: number, color: string, lit: boolean) {
  const pts: Point[] = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rad = i % 2 === 0 ? r : r * 0.45
    pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad])
  }
  c.save()
  if (lit) {
    c.shadowColor = color
    c.shadowBlur = 12
  }
  polygon(pts, lit ? color : '#0d1c2b', 1.4, lit ? paper : '#3e5d75')
  c.restore()
}

// ---------------------------------------------------------------------------
// Static Base Layer: Canonical Field Art + Hardware Guides + Shadows
// ---------------------------------------------------------------------------

function drawDeck(art: HTMLImageElement) {
  c.drawImage(art, 0, 0, width, length)
  // Subtle vignette keeping celestial dark core, hardware, and lamps razor-sharp.
  const veil = c.createRadialGradient(middle, 760, 50, middle, 680, 540)
  veil.addColorStop(0, '#040c1882')
  veil.addColorStop(0.55, '#040d1a52')
  veil.addColorStop(1, '#0207109c')
  c.fillStyle = veil
  c.fillRect(0, 0, width, length)
}

function drawStaticHardware() {
  // Recessed corridor tracks for Heat-Vein Chute, Abyssal Chute, and Mechanical Gravity Lock Alley.
  plate(551, 368, 46, 355, '#2b100855', 8)
  plate(17, 232, 48, 152, '#0a163266', 8)
  plate(140, 224, 44, 108, '#081a2888', 6)

  // Captive Steel Ball forged-iron channel bed with subtle molten Forge Core glow.
  const { leftWall, rightWall, topStop } = captiveChannel
  const capBed = gradient(
    captiveChannel.start.x,
    captiveChannel.start.y,
    captiveChannel.end.x,
    captiveChannel.end.y,
    '#140b0acc',
    '#3d160ad9',
    '#85290be6',
  )
  polygon(
    [
      [leftWall.x, leftWall.y],
      [leftWall.x2, leftWall.y2],
      [rightWall.x2, rightWall.y2],
      [rightWall.x, rightWall.y],
    ],
    capBed,
  )
  // Forged iron cage side walls & molten outer rim highlight.
  for (const rail of [leftWall, rightWall]) {
    segment(rail.x, rail.y, rail.x2, rail.y2, 8.5, '#07090e')
    segment(rail.x, rail.y, rail.x2, rail.y2, 5.2, '#6c493c')
    segment(rail.x, rail.y, rail.x2, rail.y2, 2.0, '#ffae66')
  }
  segment(topStop.x, topStop.y, topStop.x2, topStop.y2, 8, '#1a0a06')

  // Low-elevation Diagonal Bridge underside shroud stanchions.
  for (const w of walls) {
    if (w.kind !== 'rampShroud') continue
    segment(w.x, w.y, w.x2, w.y2, w.r * 2.2, '#040d17cc')
    segment(w.x, w.y, w.x2, w.y2, w.r * 1.1, '#266d80bb')
  }

  // Playfield guide rails, rubber walls, and slingshot bands.
  for (const w of walls) {
    if (
      w.kind === 'drop' ||
      w.kind === 'bank' ||
      w.kind === 'obelisk' ||
      w.kind === 'gate' ||
      w.kind === 'lockGate' ||
      w.kind === 'rampShroud' ||
      w.kind === 'captiveWall' ||
      w.kind === 'captiveTarget'
    ) {
      continue
    }
    if (w.kind === 'rubber' || w.kind === 'sling') {
      segment(w.x, w.y, w.x2, w.y2, w.r * 2.2, '#06101b')
      segment(w.x, w.y, w.x2, w.y2, w.r * 1.45, w.kind === 'sling' ? '#4de5c8' : '#7ba7c8')
      segment(w.x, w.y, w.x2, w.y2, w.r * 0.45, '#e8f7ff')
    } else {
      segment(w.x, w.y, w.x2, w.y2, w.r * 2.25, '#040b13')
      segment(w.x, w.y, w.x2, w.y2, w.r * 1.35, '#8db5cf')
      segment(w.x, w.y, w.x2, w.y2, w.r * 0.45, '#e5f4ff')
    }
  }

  // Shooter one-way exit wire gate (gate 0: x=600, y=205..112).
  segment(600, 205, 600, 112, 3.2, '#5a809c88')
  segment(600, 205, 600, 112, 1.2, '#d8f1ffaa')

  // Slingshot decorative translucent caps (mirrored across center = 304).
  for (const i of [0, 1]) {
    const pts = slingCorners.map(([x, y]): Point => [i ? center * 2 - x : x, y])
    polygon(
      pts,
      gradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1], i ? '#6e2d0e' : '#0f4c49', '#091725'),
      2.6,
      i ? fireCol : auroraCol,
    )
    print(i ? 448 : 160, 944, i ? 'SHELF' : 'SPIRE', 11, i ? '#ffc580' : '#a8ffe4', 2.5, true)
  }

  // Top I-C-E rollover lane lettering & tracks.
  for (const [i, l] of lanes.entries()) {
    plate(l.x - 14, l.y - 22, 28, 48, '#04122288', 6)
    print(l.x, l.y - 30, 'ICE'[i], 16, '#b4e4f7', 3, true)
  }

  // Mechanical Gravity Lock Alley socket rings & label.
  print(162, 208, 'LOCK', 11, iceCyan, 3, true)
  for (const pocket of lockPockets) {
    circle(pocket.x, pocket.y, 14, '#030812')
    c.lineWidth = 1.8
    c.strokeStyle = '#3c7a99'
    c.stroke()
  }

  // Captive Fire-Core pinched retainer posts + subtle micro-label.
  for (const post of captiveChannel.posts) {
    circle(post.x, post.y, post.r + 3, '#0a0808')
    circle(post.x, post.y, post.r + 1.2, moltenCol)
    circle(post.x, post.y, post.r - 0.5, '#ffe0b2')
  }
  c.save()
  c.translate(36, 540)
  c.rotate(-0.92)
  print(0, 0, 'FIRE CORE', 10, '#ffb469', 3, true)
  c.restore()

  // Lane silkscreen labels (Inlanes & Heat-Vein header).
  print(inlanes[0].x, inlanes[0].y + 20, 'IN', 10, '#8cc8e0', 2.5, true)
  print(inlanes[1].x, inlanes[1].y + 20, 'IN', 10, '#e8b382', 2.5, true)
  print(574, 362, 'HEAT', 10, '#ffb668', 3, true)

  // Lower cabinet drain apron below drain rails (keeps drain slot 250..358 and shooter 600..652 clear).
  polygon(
    [
      [0, 1055],
      [42, 1055],
      [250, 1172],
      [250, length],
      [0, length],
    ],
    gradient(0, 1055, 0, length, '#102438', '#050c16'),
    2.5,
    '#5c89a8',
  )
  polygon(
    [
      [598, 1055],
      [566, 1055],
      [358, 1172],
      [358, length],
      [598, length],
    ],
    gradient(0, 1055, 0, length, '#102438', '#050c16'),
    2.5,
    '#5c89a8',
  )
  // Dark drain recess between lower aprons.
  plate(250, 1172, 108, length - 1172, '#02060d', 0)
  print(116, 1192, 'AURORA BERG', 17, auroraCol, 3, true)
  print(484, 1192, 'THE ICE REMEMBERS', 13, '#ffb86e', 3, true)
}

// ---------------------------------------------------------------------------
// Diagonal Aurora Bridge 3D Cross-Ramp (Static Raised Layer + Track Shadow)
// ---------------------------------------------------------------------------

function stripCoords(strip: readonly Section[], side: number): Point[] {
  return strip.map((s) => [
    s.x + (side * s.nx * s.w) / 2,
    s.y - lift * s.z + (side * s.ny * s.w) / 2,
  ])
}

function drawTrackShadows() {
  c.save()
  c.globalAlpha = 0.34
  const pts: Point[] = bridgeRamp.all.map((s) => [s.x + s.z * 0.24, s.y + s.z * 0.2])
  line(pts, 40, '#01040a')
  c.restore()
}

function drawElevatedBridge() {
  const strip = bridgeRamp.all
  if (strip.length < 2) return
  const l = stripCoords(strip, -1)
  const r = stripCoords(strip, 1)

  // Translucent crystalline cyan-emerald ramp floor.
  const floorGrad = gradient(
    bridgeRamp.mouth.left,
    bridgeRamp.mouth.y,
    540,
    260,
    '#12646e54',
    '#20a89e4a',
    '#19758558',
  )
  polygon([...l, ...r.slice().reverse()], floorGrad)

  // Subtle crystalline cross-ribs along the elevated span.
  for (let i = 2; i < strip.length - 1; i += 4) {
    segment(l[i][0], l[i][1], r[i][0], r[i][1], 1.5, '#9ff7ec48')
  }

  // Passive speed-brake cooling ribs on the final descent onto Upper-Right Terrace.
  for (let i = strip.length - 10; i < strip.length - 2; i += 2) {
    if (i < 0) continue
    segment(l[i][0], l[i][1], r[i][0], r[i][1], 2.2, '#4be8ff68')
  }

  // Outer steel rail edges + luminous aurora-cyan inner rail tubes.
  line(l, 6, '#05101a')
  line(r, 6, '#05101a')
  line(l, 3, auroraCol)
  line(r, 3, '#6ef7ff')
  line(l, 1, '#e8fffb')
  line(r, 1, '#e8fffb')

  // Brushed stainless entrance apron lip at the bridge mouth.
  segment(l[0][0], l[0][1], r[0][0], r[0][1], 4.5, '#071420')
  segment(l[0][0], l[0][1], r[0][0], r[0][1], 2, '#9bf9e8')
}

function drawBridgeLamps(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const bridgeWanted =
    game.mode === 'accord'
      ? !game.jackpots[0]
      : game.mode === 'abyss'
        ? game.superLit
        : game.mode === 'transition'
          ? !game.transitionSteps[4]
          : game.mode === 'victory' ||
            game.transitionReady ||
            p.locked >= 2 ||
            !game.activeMission ||
            game.activeMission.id === 0 ||
            ((game.activeMission.id === 9 || game.activeMission.id === 15) && game.missionPhase === 2)

  const highestStage = p.balls.reduce((m, b) => Math.max(m, b.bridgeStage), -1)
  const chase = Math.floor(time / 220) % 3

  for (let i = 0; i < bridgeRamp.sensors.length; i++) {
    const s = bridgeRamp.sensors[i]
    const sx = s.x
    const sy = s.y - lift * s.z
    // Forward tangent of sectionAt(pt, tan) where nx = -tan.y, ny = tan.x
    const angle = Math.atan2(-s.nx, s.ny) + Math.PI / 2
    const activeHit = elapsed('bridge', i) < 280 || highestStage > i
    const lit = activeHit || (bridgeWanted && (chase === i || pulse))
    const col = activeHit ? gold : i === 2 ? '#80fff0' : auroraCol
    chevron(sx, sy, angle, col, lit, 11)
  }
}

// ---------------------------------------------------------------------------
// Dynamic Playfield Systems: Triad + 9-Rank Ring, Obelisk, Chutes, Bumpers, Banks
// ---------------------------------------------------------------------------

function drawTriadAndRanks(game: Game, time: number, pulse: boolean) {
  const cx = middle
  const cy = 800
  const triR = 54
  const ringR = 92

  // 1. Outer 9-Rank Star Ring surrounding the Triad Alignment Gauge.
  c.save()
  c.beginPath()
  c.arc(cx, cy, ringR, 0, tau)
  c.lineWidth = 10
  c.strokeStyle = '#071321d4'
  c.stroke()
  c.lineWidth = 1.6
  c.strokeStyle = '#335d7a'
  c.stroke()

  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i * tau) / 9
    const rx = cx + Math.cos(a) * ringR
    const ry = cy + Math.sin(a) * ringR
    const earned = i <= game.rank
    const next = i === game.rank + 1 && pulse
    lamp(rx, ry, earned ? 6.8 : 5.2, i >= 7 ? gold : auroraCol, earned || next, earned ? 12 : 6)
    print(rx, ry + 0.5, String(i + 1), 8.5, earned ? ink : '#7ba3bf')
  }
  c.restore()

  // 2. Mission Stability circular arc wrapping the triangle (radius 61, clear of vertex labels at r=74).
  if (game.activeMission) {
    const frac = Math.max(0, Math.min(1, game.stability / 100))
    const col = game.aligned ? auroraCol : frac > 0.35 ? fireCol : crimsonCol
    c.save()
    c.beginPath()
    c.arc(cx, cy, triR + 7, -Math.PI / 2, -Math.PI / 2 + tau * frac)
    c.lineWidth = 4.5
    c.strokeStyle = col
    c.shadowColor = col
    c.shadowBlur = 12
    c.stroke()
    c.restore()
  }

  // 3. Equilateral Triad Triangle: Top = AURORA, Bottom-Right = FIRE, Bottom-Left = PRESSURE.
  const v = triadVertices(cx, cy, triR)
  polygon(
    [
      [v.aurora.x, v.aurora.y],
      [v.fire.x, v.fire.y],
      [v.pressure.x, v.pressure.y],
    ],
    '#05101ce6',
    2.6,
    '#5e8ead',
  )

  // Highlight active Mission Target Zone (clipped cleanly inside the triangle).
  const targetZone = game.activeMission?.zone ?? 'center'
  const zoneLit = game.activeMission ? pulse || game.aligned : inZone(game.triad, 'center')
  c.save()
  path([
    [v.aurora.x, v.aurora.y],
    [v.fire.x, v.fire.y],
    [v.pressure.x, v.pressure.y],
  ])
  c.closePath()
  c.clip()
  if (targetZone === 'center') {
    c.beginPath()
    c.arc(cx, cy, 20, 0, tau)
    c.fillStyle = zoneLit ? '#ffd25a40' : '#ffd25a18'
    c.fill()
    c.lineWidth = 1.8
    c.strokeStyle = zoneLit ? gold : '#7a683a'
    c.stroke()
  } else {
    const vert = v[targetZone]
    const zCol = targetZone === 'aurora' ? auroraCol : targetZone === 'fire' ? fireCol : pressureCol
    c.beginPath()
    c.arc(vert.x, vert.y, 44, 0, tau)
    c.fillStyle = zCol + (zoneLit ? '4a' : '1f')
    c.fill()
  }
  c.restore()

  // Center equilibrium convergence reticle.
  c.save()
  c.beginPath()
  c.arc(cx, cy, 14, 0, tau)
  c.lineWidth = 1.4
  c.strokeStyle = inZone(game.triad, 'center') ? gold : '#3d637d'
  c.stroke()
  c.restore()

  // Vertex crystal lamps & non-overlapping labels cleanly inside the r=63..85 radial band.
  lamp(v.aurora.x, v.aurora.y, 7.2, auroraCol, game.triad.aurora >= 0.42 || game.excess === 'aurora', 14)
  lamp(v.fire.x, v.fire.y, 7.2, fireCol, game.triad.fire >= 0.42 || game.excess === 'fire', 14)
  lamp(
    v.pressure.x,
    v.pressure.y,
    7.2,
    pressureCol,
    game.triad.pressure >= 0.42 || game.excess === 'pressure',
    14,
  )
  print(cx, cy - 74, 'AURORA', 9.5, auroraCol, 2.5, true)
  print(cx + 48, cy + 56, 'FIRE', 9.5, fireCol, 2.5, true)
  print(cx - 48, cy + 56, 'PRESSURE', 9, pressureCol, 2.5, true)

  // Live moving Resonator Pip inside the Triad.
  const pt = triadPoint(game.triad, cx, cy, triR)
  const pipColor =
    game.excess === 'aurora'
      ? violetCol
      : game.excess === 'fire'
        ? crimsonCol
        : game.excess === 'pressure'
          ? pressureCol
          : inZone(game.triad, 'center')
            ? gold
            : paper
  c.save()
  c.shadowColor = pipColor
  c.shadowBlur = 18
  circle(pt.x, pt.y, 7 + 1.1 * Math.sin(time * 0.01), pipColor)
  circle(pt.x, pt.y, 3, '#ffffff')
  c.restore()

  // 4. Below the ring: 8-Step Maelstrom dots (during Transition) OR 3 Rank Progress pips.
  if (game.mode === 'transition') {
    for (let i = 0; i < 8; i++) {
      const dx = cx - 56 + i * 16
      const dy = cy + ringR + 18
      const done = game.transitionSteps[i]
      const current = !done && i === game.transitionNextStep && pulse
      lamp(dx, dy, done ? 5.2 : 4.2, i === 7 ? crimsonCol : gold, done || current, done ? 12 : 8)
    }
    print(cx, cy + ringR + 36, 'MAELSTROM ' + game.transitionStage + '/8', 11.5, gold, 3, true)
  } else {
    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 20
      const py = cy + ringR + 18
      lamp(px, py, 5, gold, i < game.rankPips, 10)
    }
    print(cx, cy + ringR + 36, game.rankName, 11.5, gold, 3, true)
  }

  // 5. Live Field Multiplier badge cleanly below Rank Name (y = 958, well above raised flippers y = 1001).
  const multY = 958
  const badgeW = 132
  plate(cx - badgeW / 2, multY - 12, badgeW, 24, '#071422eb', 6)
  strokePlate(
    cx - badgeW / 2,
    multY - 12,
    badgeW,
    24,
    game.save > 0 && pulse ? auroraCol : game.fieldMult > 1 ? gold : '#365872',
    1.8,
    6,
  )
  print(
    cx,
    multY,
    'FIELD ' + game.totalMult + 'X' + (game.save > 0 ? ' · SAVE' : ''),
    12.5,
    game.save > 0 && pulse ? auroraCol : game.fieldMult > 1 ? gold : '#a2cbe6',
    2,
    true,
  )
}

function drawObelisk(game: Game, time: number, pulse: boolean, obeliskArt: HTMLImageElement) {
  const p = game.physics

  // Pressure turbulence / Transition ready aura ripples around the solid monolith.
  if (p.pressureTurbulence || game.transitionReady || (game.mode === 'abyss' && !game.jackpots[0])) {
    c.save()
    for (let ring = 0; ring < 3; ring++) {
      const phase = (time * 0.0018 + ring / 3) % 1
      const r = 30 + phase * 26
      c.beginPath()
      c.arc(obelisk.x, obelisk.y, r, 0, tau)
      c.lineWidth = 2
      const col = game.transitionReady ? gold : pressureDeep
      c.strokeStyle =
        col +
        Math.round((1 - phase) * 165)
          .toString(16)
          .padStart(2, '0')
      c.stroke()
    }
    c.restore()
  }

  // Exact 5-sided pentagon matching obeliskFaces geometry.
  const poly: Point[] = [
    [304, 283],
    [332, 300],
    [324, 341],
    [284, 341],
    [276, 300],
  ]

  // Outer drop bevel shadow.
  c.save()
  c.shadowColor = '#000000cc'
  c.shadowBlur = 12
  polygon(poly, '#071322')
  c.restore()

  // Clipped canonical whale-bone Omega Obelisk medallion inside the 5-sided monolith.
  const anyHit =
    elapsed('obelisk', 0) < 220 || elapsed('obelisk', 1) < 220 || elapsed('obelisk', 2) < 220
  c.save()
  path(poly)
  c.closePath()
  c.clip()
  c.drawImage(obeliskArt, obelisk.x - 36, obelisk.y - 36, 72, 72)
  c.fillStyle = anyHit ? '#b8faff55' : '#05122038'
  c.fillRect(obelisk.x - 36, obelisk.y - 36, 72, 72)
  c.restore()

  // 3 Glowing Bash Faces (0: Aurora cyan-emerald left, 1: Fire amber right, 2: Pressure violet-blue bottom).
  const faceColors = [auroraCol, fireCol, pressureDeep] as const
  const obeliskWanted =
    (game.mode === 'abyss' && !game.jackpots[0]) ||
    (game.mode === 'transition' && !game.transitionSteps[6]) ||
    (game.mode === 'single' && p.locked >= 2) ||
    (game.activeMission?.id === 7 && game.missionPhase === 1) ||
    (game.activeMission?.id === 10 && game.missionPhase === 2)

  for (const face of obeliskFaces) {
    const col = faceColors[face.index]
    const hit = elapsed('obelisk', face.index) < 240
    const lit = game.obeliskFaces[face.index] || hit || (obeliskWanted && pulse)
    c.save()
    c.shadowColor = col
    c.shadowBlur = hit ? 24 : lit ? 14 : 7
    for (const [x1, y1, x2, y2] of face.segments) {
      segment(x1, y1, x2, y2, 7.5, '#06101c')
      segment(x1, y1, x2, y2, lit ? 4.6 : 3.4, hit ? paper : lit ? col : col + 'cc')
    }
    c.restore()
  }
  print(obelisk.x, 354, 'OBELISK', 10, '#c8e4ff', 3, true)
}

function drawBumpers(game: Game) {
  // 4 Veil Vents Thermal Bumpers (mid-right cavern) changing color across 4 tiers.
  const tierCol = bumperTierColors[game.bumperTier] ?? iceCyan
  const tierLabel = bumperTierLabels[game.bumperTier] ?? '1.5K'

  for (let i = 0; i < pops.length; i++) {
    const b = pops[i]
    const hit = elapsed('pop', i) < 160
    c.save()
    // Thermal glow ring around each cavern vent bumper.
    glow(b.x, b.y, b.r + (hit ? 18 : 10), hit ? '#ffffff' : tierCol, hit ? 0.85 : 0.36)
    circle(b.x, b.y, b.r + (hit ? 2 : 0.5), '#081320')
    c.lineWidth = 2.4
    c.strokeStyle = hit ? paper : fireCol + 'bb'
    c.stroke()
    circle(b.x, b.y, b.r - 3.2, hit ? paper : tierCol)
    circle(b.x, b.y, b.r * 0.54, '#081524')
    print(b.x, b.y + 0.5, tierLabel, 9.5, hit ? paper : tierCol, 2, true)
    c.restore()
  }

  // 1 Isolated Harp Resonator Bumper (upper-left prism alcove) in radiant gold/emerald.
  const resHit = elapsed('resonator', 0) < 180
  c.save()
  glow(resonator.x, resonator.y, resonator.r + (resHit ? 22 : 13), resHit ? paper : gold, resHit ? 0.9 : 0.42)
  circle(resonator.x, resonator.y, resonator.r + (resHit ? 2 : 0.5), '#081620')
  c.lineWidth = 2.4
  c.strokeStyle = auroraCol
  c.stroke()
  circle(resonator.x, resonator.y, resonator.r - 3.2, resHit ? paper : gold)
  circle(resonator.x, resonator.y, resonator.r * 0.58, '#0b2226')
  // Harp prism strings accent inside center cap.
  segment(resonator.x - 4, resonator.y - 6, resonator.x - 4, resonator.y + 6, 1.2, auroraCol)
  segment(resonator.x, resonator.y - 7, resonator.x, resonator.y + 7, 1.2, gold)
  segment(resonator.x + 4, resonator.y - 6, resonator.x + 4, resonator.y + 6, 1.2, auroraCol)
  print(resonator.x, resonator.y + resonator.r + 11, 'HARP', 9.5, gold, 2.5, true)
  c.restore()
}

function drawAbyssalChute(game: Game, pulse: boolean) {
  // 1-way sloped spring wire gate across upper-left Abyssal Pressure Chute.
  const hitChute = elapsed('abyssChute', 0) < 280
  const chuteWanted =
    (game.mode === 'accord' && game.superLit) ||
    (game.mode === 'transition' && game.transitionSteps.slice(0, 7).every(Boolean)) ||
    game.transitionReady ||
    game.activeMission?.id === 14 ||
    ((game.activeMission?.id === 5 || game.activeMission?.id === 7 || game.activeMission?.id === 8) &&
      game.missionPhase === 2)

  c.save()
  // Sloped 1-way spring wire gate (14, 240) -> (68, 280).
  segment(abyssGate.x1, abyssGate.y1, abyssGate.x2, abyssGate.y2, 4.5, '#07101f')
  segment(
    abyssGate.x1,
    abyssGate.y1,
    abyssGate.x2,
    abyssGate.y2,
    2.2,
    hitChute ? paper : chuteWanted && pulse ? gold : '#9ec6e8',
  )
  // Secondary parallel spring wire slightly above.
  segment(abyssGate.x1 + 3, abyssGate.y1 - 4, abyssGate.x2 - 2, abyssGate.y2 - 4, 1.1, '#cde7ff88')
  circle(abyssGate.x1 + 2, abyssGate.y1, 3.2, '#d5ecff')
  circle(abyssGate.x2 - 1, abyssGate.y2, 3.2, '#d5ecff')
  c.restore()

  // Directional entry chevron inside the chute mouth.
  chevron(41, 354, 0, chuteWanted ? gold : pressureCol, hitChute || (chuteWanted && pulse), 10)

  // Vertical 5-step Depth Ladder (15K / 30K / 60K / 100K / BREACH) cleanly beside the chute (x = 101).
  const lx = 101
  print(lx, 224, 'ABYSS', 9.5, pressureCol, 2.5, true)
  for (let i = 0; i < 5; i++) {
    const y = 344 - i * 25
    const stepNum = i + 1
    const lit = game.abyssStep >= stepNum || game.mode === 'abyss'
    const next = game.abyssStep === i && (pulse || chuteWanted)
    const isBreach = i === 4
    const col = isBreach ? crimsonCol : i >= 2 ? pressureDeep : pressureCol

    plate(lx - 26, y - 9.5, 52, 19, lit ? col + 'cc' : next ? col + '33' : '#081322cc', 4)
    strokePlate(lx - 26, y - 9.5, 52, 19, lit ? paper : next ? col : '#2c4864', lit ? 1.6 : 1.1, 4)
    print(lx, y + 0.5, abyssLabels[i], 9.5, lit ? (isBreach ? paper : ink) : next ? paper : '#7da3c2', lit ? 0 : 1.5, true)
  }
}

function drawHeatVeinChute(game: Game, time: number, pulse: boolean) {
  const chase = Math.floor(time / 160) % 6
  const chuteWanted =
    (game.mode === 'accord' && !game.jackpots[1]) ||
    (game.mode === 'transition' && !game.transitionSteps[3]) ||
    (game.activeMission?.id === 11 && game.missionPhase === 2) ||
    (game.activeMission !== null && game.stability < 55)

  for (let i = 0; i < chuteRollovers.length; i++) {
    const r = chuteRollovers[i]
    const lit = game.chuteLights[i]
    const flashHit = elapsed('chute', i) < 220
    const hintPulse = chuteWanted && (chase === i || (i === 5 && pulse))
    const col = flashHit ? paper : i === 5 ? crimsonCol : i >= 3 ? fireCol : gold
    chevron(574, r.y, 0, col, lit || flashHit || hintPulse, 10)
  }
}

function drawCaptiveTarget(game: Game, pulse: boolean) {
  const { topStop, target } = captiveChannel
  const hit = elapsed('captive', 0) < 240
  const wanted =
    (game.mode === 'abyss' && !game.jackpots[1]) ||
    (game.mode === 'transition' && !game.transitionSteps[6]) ||
    game.activeMission?.id === 4 ||
    (game.activeMission?.id === 10 && game.missionPhase === 1)

  c.save()
  if (hit || wanted) {
    glow(target.x, target.y, hit ? 30 : 20, hit ? paper : moltenCol, hit ? 0.95 : pulse ? 0.7 : 0.35)
  }
  segment(topStop.x, topStop.y, topStop.x2, topStop.y2, 6, '#1a0a06')
  segment(topStop.x, topStop.y, topStop.x2, topStop.y2, 3.2, hit ? paper : wanted && pulse ? gold : moltenCol)
  lamp(target.x + 2, target.y - 2, 5.5, hit ? paper : fireCol, hit || (wanted && pulse), 14)
  c.restore()
}

function drawTargetsAndLamps(game: Game, pulse: boolean) {
  const p = game.physics

  // 1. Top I-C-E Rollovers + Opening Skill Star.
  for (let i = 0; i < lanes.length; i++) {
    const l = lanes[i]
    const skillStar = p.ready && game.skill === i
    if (skillStar) {
      star(l.x, l.y, 11.5, gold, pulse)
    } else {
      lamp(l.x, l.y, 9.5, auroraCol, game.lanes[i], 14)
    }
  }

  // 2. Mechanical Gravity Lock Bars & 2 Lock Pocket Indicators behind Snowdrift Drops.
  const lockOpen = p.acceptLock && p.drops[0] && p.drops[1] && p.drops[2]
  for (const [barIdx, bar] of [lockUpperBar, lockBar].entries()) {
    const open = p.lockGateOpen
    segment(bar.x1, bar.y1, bar.x2, bar.y2, open ? 2.2 : 5, '#07121d')
    segment(
      bar.x1,
      bar.y1,
      bar.x2,
      bar.y2,
      open ? 1.2 : 2.6,
      open ? auroraCol : barIdx === 0 ? '#7ec9e8' : gold,
    )
  }
  for (let i = 0; i < lockPockets.length; i++) {
    const pk = lockPockets[i]
    const occupied = p.balls.some((b) => b.lockedSlot === i)
    lamp(pk.x, pk.y, 7.5, occupied ? gold : iceCyan, occupied || (lockOpen && pulse), 14)
    print(pk.x, pk.y + 0.5, String(i + 1), 8.5, occupied ? ink : '#8ac3db')
  }

  // 3. Snowdrift Multiplier Drops (drops[0..2]) + Forge Booster Drops (drops[3..5]).
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i]
    const down = p.drops[i]
    const isSnowdrift = i < 3
    const hit = elapsed('drop', i) < 180
    const col = isSnowdrift ? iceCyan : gold
    segment(d.x, d.y, d.x2, d.y2, down ? 3 : 8.5, down ? '#122436' : '#08121d')
    segment(d.x, d.y, d.x2, d.y2, down ? 1.4 : 5.2, hit ? paper : down ? '#2b475e' : col)
    if (!down) segment(d.x, d.y, d.x2, d.y2, 1.8, paper)
  }
  // Micro-label below Snowdrift Drops showing multiplier ladder / current multiplier.
  const nextMultIdx = Math.min(fieldMultLabels.length - 1, game.fieldMultIndex + 1)
  print(
    162,
    354,
    game.fieldMultIndex >= 4 ? '10X MAX' : 'MULT ' + fieldMultLabels[nextMultIdx],
    9.5,
    lockOpen && pulse ? gold : iceCyan,
    2.5,
    true,
  )
  // Micro-label behind Forge Booster Drops showing Spinner Tier (1X / 2.5X / 5X).
  print(
    494,
    688,
    'SPIN ' + (spinnerTierLabels[game.spinnerTier] ?? '1X'),
    9.5,
    gold,
    2.5,
    true,
  )

  // 4. All 4 Standup Target Banks (12 targets: banks[0..11]).
  for (let i = 0; i < banks.length; i++) {
    const b = banks[i]
    const flashHit = elapsed('bank', i) < 180
    let lit = false
    let col: string = auroraCol
    if (i < 3) {
      // Spire Ward Hazards (cyan)
      lit = game.leftHazardTargets[i]
      col = iceCyan
    } else if (i < 6) {
      // Accord Mission Select (emerald; selected slot highlights gold)
      const slot = i - 3
      lit = game.accordTargets[slot] || game.selectedSlot === slot || game.selectedSlot === 3
      col = game.selectedSlot === 3 || game.selectedSlot === slot ? gold : auroraCol
    } else if (i < 9) {
      // Chronicle Commendations (violet-gold)
      lit = game.chronicleTargets[i - 6]
      col = violetCol
    } else {
      // Shelf Collapse Hazards (fiery orange)
      lit = game.rightHazardTargets[i - 9]
      col = moltenCol
    }
    c.save()
    if (lit || flashHit) {
      c.shadowColor = col
      c.shadowBlur = flashHit ? 16 : 9
    }
    segment(b.x, b.y, b.x2, b.y2, 8.5, '#07121e')
    segment(b.x, b.y, b.x2, b.y2, 4.8, flashHit ? paper : lit ? col : '#264359')
    c.restore()
  }

  // Bank micro-labels & pips (carefully positioned with zero overlap).
  // Spire Ward Hazards (banks 0..2): (80,445)-(118,515)
  print(122, 466, 'WARD', 9.5, p.kickbacks[0] ? auroraCol : iceCyan, 2.5, true)

  // Accord Mission Select (banks 3..5): (58,776)-(104,838) with M1 / M2 / M3 pips
  for (let s = 0; s < 3; s++) {
    const b = banks[3 + s]
    const mx = (b.x + b.x2) / 2 + 16
    const my = (b.y + b.y2) / 2 - 11
    const sel = game.selectedSlot === s || game.selectedSlot === 3
    print(mx, my, 'M' + (s + 1), 9.5, sel ? gold : '#87e5ca', 2.5, true)
  }

  // Chronicle Commendations (banks 6..8): (192,566)-(162,638) + 3 Commendation Stars
  for (let s = 0; s < 3; s++) {
    const b = banks[6 + s]
    const sx = (b.x + b.x2) / 2 + 18
    const sy = (b.y + b.y2) / 2 + 7
    star(sx, sy, 6.2, gold, s < game.commendationLevel)
  }

  // Shelf Collapse Hazards (banks 9..11): (538,760)-(504,835)
  print(496, 786, 'SHELF', 9.5, p.kickbacks[1] ? gold : '#ff9452', 2.5, true)

  // 5. Dual Spinners (0: West Harp Spinner, 1: East Vent Spinner).
  for (let i = 0; i < spinners.length; i++) {
    const s = spinners[i]
    const scale = Math.abs(Math.cos(p.spinners[i].angle))
    const col = i === 0 ? auroraCol : fireCol
    const hit = elapsed('spinner', i) < 120
    circle(s.x1, s.y1, 3, '#9ec4dc')
    circle(s.x2, s.y2, 3, '#9ec4dc')
    segment(s.x1, s.y1, s.x2, s.y2, 2 + 5.5 * scale, hit ? paper : col)
  }

  // 6. Major Shot Guide Chevrons (Bridge Mouth, Obelisk, Lock Alley).
  const bridgeLit =
    game.mode === 'accord'
      ? !game.jackpots[0]
      : game.mode === 'abyss'
        ? game.superLit
        : game.mode === 'transition'
          ? !game.transitionSteps[4]
          : !game.activeMission ||
            game.transitionReady ||
            p.locked >= 2 ||
            game.activeMission.id === 0 ||
            ((game.activeMission.id === 9 || game.activeMission.id === 15) && game.missionPhase === 2)
  chevron(206, 540, 0.24, auroraCol, bridgeLit && pulse, 12)
  chevron(304, 372, 0, pressureDeep, (game.mode === 'abyss' && !game.jackpots[0] || p.locked >= 2) && pulse, 11)

  // 7. Dual Outlane Kickback Lamps + Lit Outlane Extra Ball Indicator.
  lamp(outlanes[0].x, outlanes[0].y + 30, 7.5, auroraCol, p.kickbacks[0], 14)
  lamp(outlanes[1].x, outlanes[1].y + 30, 7.5, fireCol, p.kickbacks[1], 14)
  print(outlanes[0].x, outlanes[0].y + 46, 'KICK', 8.5, p.kickbacks[0] ? auroraCol : '#557992', 2, true)
  print(outlanes[1].x, outlanes[1].y + 46, 'KICK', 8.5, p.kickbacks[1] ? fireCol : '#7d6352', 2, true)

  for (const lane of outlanes) {
    if (game.outlaneExtraLit) {
      lamp(lane.x, lane.y - 4, 9.5, gold, pulse, 18)
      print(lane.x, lane.y - 21, 'EB', 10, gold, 3, true)
    } else {
      lamp(lane.x, lane.y - 4, 6.5, '#466c85', false, 6)
    }
  }

  // 8. Deployable Center Post (Hearth Seal) between the lower flippers.
  const postBlink = p.post.up && (p.post.timer > 4 || pulse)
  const postHit = elapsed('post', 0) < 160
  if (p.post.up) {
    c.save()
    c.shadowColor = gold
    c.shadowBlur = postHit ? 24 : postBlink ? 18 : 6
    circle(centerPost.x, centerPost.y, centerPost.r + 3, '#0d1d2d')
    circle(centerPost.x, centerPost.y, centerPost.r, postHit ? paper : postBlink ? gold : '#a87220')
    circle(centerPost.x, centerPost.y, centerPost.r * 0.48, paper)
    c.restore()
  } else {
    circle(centerPost.x, centerPost.y, centerPost.r - 0.5, '#07111c')
    c.lineWidth = 1.6
    c.strokeStyle = '#32516b'
    c.stroke()
    circle(centerPost.x, centerPost.y, 3, '#172b3d')
  }
}

function drawFlippers(game: Game) {
  for (let i = 0; i < game.physics.flippers.length; i++) {
    const f = game.physics.flippers[i]
    const upper = i >= 2
    // Left bats (0: Lower Left, 3: Mid-Left Shelf) = Aurora emerald; Right bats (1: Lower Right, 2: Upper-Right Terrace) = Fire amber
    const accent = i === 0 || i === 3 ? auroraCol : fireCol
    c.save()
    c.shadowColor = '#000000b8'
    c.shadowBlur = 10
    c.shadowOffsetY = 6
    segment(f.x, f.y, f.x2, f.y2, f.r * 2.08, '#06111c')
    c.restore()
    segment(f.x, f.y, f.x2, f.y2, f.r * 1.56, upper ? '#dbeffc' : '#f4f9ff')
    segment(f.x, f.y, f.x2, f.y2, f.r * 0.56, accent)
    circle(f.x, f.y, f.r * 0.66, '#0d1d2d')
    circle(f.x, f.y, f.r * 0.32, gold)
  }
}

function drawPlunger(power: number, travel: number) {
  const x = shooter.x
  const tip = shooter.y + R + 2 + travel
  // Plunger rod & coiled spring lines.
  segment(x, tip + 10, x, 1218, 9, '#5e7890')
  for (let sy = tip + 18; sy < 1210; sy += 9) {
    segment(x - 6, sy, x + 6, sy + 2, 2, '#9eb9ce')
  }
  plate(
    x - 14,
    tip,
    28,
    13,
    gradient(x - 14, 0, x + 14, 0, '#124a46', '#5ef5cf', '#27b89c', '#0d3b38'),
    4,
  )
  segment(x - 10, tip + 2, x + 10, tip + 2, 2, paper)

  // I-C-E draw guide inside the shooter lane (x = 606..646, y = 860..1055).
  const travelMark = (fraction: number) =>
    1052 - (fraction <= 0.6 ? 80 * fraction : 48 + 360 * (fraction - 0.6))
  for (let i = 0; i < 24; i++) {
    const y = 1052 - i * 8
    plate(x - 16, y, 13, 5, y > travelMark(power) ? auroraCol : '#05101c', 1.5)
  }
  for (const [i, at] of [0.98, 0.88, 0.78].entries()) {
    print(x + 10, travelMark(at) + 2, 'ICE'[i], 14, paper, 3.5, true)
  }
}

// ---------------------------------------------------------------------------
// Public Renderer Factory
// ---------------------------------------------------------------------------

export async function createView(canvas: HTMLCanvasElement) {
  const [art, obeliskArt] = ['aurora-berg-field', 'aurora-berg-obelisk'].map((name) => {
    const image = new Image()
    image.src = './' + name + '.webp'
    return image
  })
  await Promise.all([
    art.decode(),
    obeliskArt.decode(),
    document.fonts.load('700 22px "Barlow Condensed"'),
    document.fonts.load('900 22px Orbitron'),
  ])

  function surface(sheet: HTMLCanvasElement, alpha = true) {
    c = sheet.getContext('2d', { alpha })!
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.scale(canvas.width / width, canvas.height / length)
    c.lineCap = 'round'
    c.lineJoin = 'round'
  }

  function layer(draw: () => void) {
    const sheet = document.createElement('canvas')
    sheet.width = canvas.width
    sheet.height = canvas.height
    surface(sheet)
    draw()
    return sheet
  }

  const base = layer(() => {
    drawDeck(art)
    drawStaticHardware()
    drawTrackShadows()
  })
  const raised = layer(drawElevatedBridge)
  const steel = createSteel(base, { width, length, lift, lightX: middle, lightY: 560 })

  let verticalScale = 1.2
  const observer = new ResizeObserver(([{ contentRect: size }]) => {
    if (size.height) verticalScale = (length * size.width) / (width * size.height)
  })
  observer.observe(canvas)
  surface(canvas, false)

  return (game: Game, time: number, power: number) => {
    clock = time
    const p = game.physics
    const pulse = Math.sin(time * 0.009) > -0.25

    // Reset transform every frame defensively in case of canvas resize/switch.
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.scale(canvas.width / width, canvas.height / length)
    c.lineCap = 'round'
    c.lineJoin = 'round'

    c.drawImage(base, 0, 0, width, length)
    drawTriadAndRanks(game, time, pulse)
    drawAbyssalChute(game, pulse)
    drawHeatVeinChute(game, time, pulse)
    drawCaptiveTarget(game, pulse)
    drawTargetsAndLamps(game, pulse)
    drawObelisk(game, time, pulse, obeliskArt)
    drawBumpers(game)
    drawFlippers(game)
    drawPlunger(power, p.ready ? drawLength(power) : p.plunger.travel)

    const drawSteelBall = (
      b: Ball | CaptiveBall,
      underBridge: boolean,
      moltenRing = false,
    ) => {
      const y = b.y - lift * b.z
      const aspect = verticalScale * (1 - (0.1 * y) / length)
      if (moltenRing) {
        c.save()
        c.beginPath()
        c.ellipse(b.x, y, R + 3.2, (R + 3.2) * aspect, 0, 0, tau)
        c.lineWidth = 2.4
        c.strokeStyle = '#ff7b29d8'
        c.shadowColor = moltenCol
        c.shadowBlur = 12
        c.stroke()
        c.restore()
      }
      steel(c, b, b.x, y, aspect)
      // Fade only the bridge directly over a ball rolling underneath for clear 3D sightlines.
      if (underBridge && b.y > 195 && b.y < 535 && b.x > 155 && b.x < 570) {
        c.save()
        c.beginPath()
        c.ellipse(b.x, y, R + 2.5, (R + 2.5) * aspect, 0, 0, tau)
        c.clip()
        c.globalAlpha = 0.28
        c.drawImage(raised, 0, 0, width, length)
        c.restore()
      }
    }

    const high = (b: Ball) => b.z >= 32.5 || b.bridgeStage >= 1

    // Ground shadows for both captive steel ball and all live/locked balls.
    drawBallShadow(c, p.captive)
    for (const b of p.balls) drawBallShadow(c, b)

    // Render captive steel ball with fiery molten halo so players immediately recognize it.
    drawSteelBall(p.captive, false, true)

    // Elevated Diagonal Aurora Bridge track + 3 staged prism chevron lamps.
    c.drawImage(raised, 0, 0, width, length)
    drawBridgeLamps(game, time, pulse)

    // Playfield-level balls (with local occlusion fade under bridge).
    for (const b of p.balls) if (!high(b)) drawSteelBall(b, true)

    // Elevated balls climbing/descending the Aurora Bridge.
    for (const b of p.balls) {
      if (!high(b)) continue
      circle(b.x + 4, b.y - lift * b.z + 10, R + 1, '#010311b5')
      drawSteelBall(b, false)
    }
  }
}

import type { Point2D } from '../../engine/cad'
import { R } from '../../engine/contact'
import { drawLength } from '../../engine/plunger'
import type { Section } from '../../engine/ramps'
import {
  DEFAULT_LIFT,
  barrel3D,
  castRibbonShadow3D,
  classifyBallTier,
  composeZOrderedScene,
  extrude3D,
  project3D,
} from '../../engine/scene3d'
import { createSteel, drawBallShadow } from '../../engine/steel'
import type { Cue } from './events'
import type { Game } from './game'
import { inZone, triadPoint, triadVertices } from './missions'
import type { Ball, CaptiveBall } from './physics'
import { bridgeRamp, eastBlade, prismRamp, veinRamp, westBlade } from './ramps'
import {
  abyssGate,
  abyssOrbitEntrance,
  accordBankPart,
  archiveScoopPart,
  auroraBergAssembly,
  banks,
  bridgeRampPart,
  captiveChannel,
  captiveForgePart,
  center,
  centerPost,
  centralRightSpine,
  chronicleBankPart,
  chuteRollovers,
  drops,
  drownedScoopPart,
  forgeBoosterDropsPart,
  iceDivider0,
  iceDivider1,
  iceDivider2,
  icePlungeStopGate,
  inlanes,
  lanes,
  leftInlanePostChain,
  leftSlingIsland,
  leftSpireWing,
  length,
  lockBar,
  lockBayPart,
  lockPockets,
  lockUpperBar,
  midLeftFlipper,
  obeliskMonolith,
  obeliskShieldDropsPart,
  outlanes,
  plungeDeflectorGate,
  popParts,
  prismRampPart,
  resonatorPart,
  rightCavernWing,
  rightHeatChuteEntrance,
  rightInlanePostChain,
  rightSlingIsland,
  scoops,
  shelfCollapseBankPart,
  shooter,
  shooterExitGateChain,
  spireWardBankPart,
  spinners,
  terraceChuteWindowChain,
  terracePeninsula,
  upperRightFlipper,
  veinRampPart,
  walls,
  width,
} from './table'

// Fixed 3D oblique arcade cabinet projection shared by playfield hardware & steel spheres.
const lift = DEFAULT_LIFT
const middle = center
const tau = Math.PI * 2

const auroraCol = '#3cf5be'
const iceCyan = '#29eeff'
const violetCol = '#b678ff'
const fireCol = '#ff8624'
const moltenCol = '#ff431c'
const pressureCol = '#58b4ff'
const pressureDeep = '#7f73ff'
const crimsonCol = '#ff2c4f'
const gold = '#ffb824'
const paper = '#fff8dc'
const coolPaper = '#eefaff'
const ink = '#050b16'

const abyssLabels = ['15K', '30K', '60K', '100K', 'BREACH'] as const
const bumperTierLabels = ['1.5K', '3K', '5K', '8K'] as const
const spinnerTierLabels = ['1K', '2.5K', '5K'] as const
const snowdriftDropLabels = ['2X', '5X', '10X'] as const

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

// ---------------------------------------------------------------------------
// 1. 3D Oblique Hardware & Shader Primitives (CAD-Driven Solenoid Craft)
// ---------------------------------------------------------------------------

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

function path(p: readonly Point2D[]) {
  c.beginPath()
  for (const [x, y] of p) c.lineTo(x, y)
}

function line(p: readonly Point2D[], lw: number, color: Paint) {
  path(p)
  c.lineWidth = lw
  c.strokeStyle = color
  c.stroke()
}

function segment(x: number, y: number, x2: number, y2: number, lw: number, color: Paint) {
  line(
    [
      [x, y],
      [x2, y2],
    ],
    lw,
    color,
  )
}

function polygon(p: readonly Point2D[], color: Paint, lw = 0, edge: Paint = ink) {
  if (!p.length) return
  path(p)
  c.closePath()
  c.fillStyle = color
  c.fill()
  if (lw) {
    c.lineWidth = lw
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

function at(x: number, y: number, angle: number, draw: () => void) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  draw()
  c.restore()
}

function glow(x: number, y: number, r: number, color: string, power = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.34, color + '80')
  g.addColorStop(1, color + '00')
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = power
  circle(x, y, r, g)
  c.restore()
}

function metal(x: number, y: number, size: number) {
  return gradient(
    x - size * 0.5,
    y - size,
    x + size * 0.5,
    y + size,
    '#223140',
    '#e6fbff',
    '#7d94a6',
    '#172432',
    '#b2c8ce',
    '#435566',
  )
}

function brass(x: number, y: number, size: number) {
  return gradient(
    x - size * 0.5,
    y - size,
    x + size * 0.5,
    y + size,
    '#3d2912',
    '#fff1ba',
    '#c4913f',
    '#2c1c0b',
    '#e5b865',
    '#63451d',
  )
}

function chrome(x: number, r: number) {
  return gradient(
    x - r,
    0,
    x + r,
    0,
    '#1c2839',
    '#87a4bf',
    '#f4fcff',
    '#425a77',
    '#162030',
    '#7999b4',
    '#263448',
  )
}

function screw(x: number, y: number, r = 6) {
  circle(x, y + 1, r + 1.5, ink)
  circle(x, y, r, metal(x, y, r))
  segment(x - r * 0.54, y + r * 0.5, x + r * 0.54, y - r * 0.5, Math.max(1.2, r * 0.27), ink)
}

function lamp(x: number, y: number, r: number, color: string, on = true) {
  circle(x, y, r + 2, '#020810')
  circle(x, y, r + 1, metal(x, y, r))
  circle(x, y, r - 1, on ? color : ink)
  if (on) {
    glow(x, y, r * 3.1, color, 0.48)
    circle(x, y, r * 0.56, '#fff9dc')
  } else {
    circle(x, y, r - 1, color + '45')
  }
  circle(x - r * 0.32, y - r * 0.42, Math.max(1, r * 0.18), '#ffffffa8')
}

function bolt(x: number, y: number, s: number, color: Paint) {
  at(x, y, 0, () => {
    c.scale(s, s)
    polygon(
      [
        [-2, -14],
        [9, -14],
        [1, -3],
        [9, -3],
        [-9, 15],
        [-3, 2],
        [-10, 2],
      ],
      color,
      1.4,
    )
  })
}

function shard(x: number, y: number, s: number, color: Paint) {
  at(x, y, 0, () => {
    c.scale(s, s)
    polygon(
      [
        [0, -15],
        [9, -3],
        [4, 14],
        [0, 10],
        [-4, 14],
        [-9, -3],
      ],
      color,
      1.4,
    )
  })
}

function chevron(x: number, y: number, a: number, r: number, color: Paint) {
  at(x, y, a, () =>
    line(
      [
        [-r, r * 0.38],
        [0, -r * 0.38],
        [r, r * 0.38],
      ],
      r / 2.6,
      color,
    ),
  )
}

function star(x: number, y: number, r: number, fill: string = gold, lit = true) {
  polygon(
    Array.from({ length: 10 }, (_, i): Point => [
      x + r * (i % 2 ? 0.52 : 1) * Math.sin((tau * i) / 10),
      y - r * (i % 2 ? 0.52 : 1) * Math.cos((tau * i) / 10),
    ]),
    lit ? fill : '#142334',
    2.4,
    lit ? ink : '#46647d',
  )
  if (lit) glow(x, y, 2.2 * r, fill, 0.72)
}

function coil(x: number, y: number, w: number, h: number) {
  plate(x - 3, y - 4, w + 6, h + 8, metal(x, y, w))
  plate(x - 1, y - 1, w + 2, h + 2, ink)
  const winding = gradient(
    x,
    y,
    x + w,
    y,
    '#661608',
    '#c6480b',
    '#ffae42',
    '#ffe4b6',
    '#bc420e',
    '#471107',
  )
  for (let i = 0; i < h; i += 3.5) plate(x, y + i, w, 2.9, winding, 1.2)
}

function barrel(
  x: number,
  y: number,
  r: number,
  zBase: number,
  zTop: number,
  skin: Paint,
  cap?: Paint,
) {
  const [, topY] = project3D(x, y, zTop, lift)
  barrel3D(c, x, y, r, zBase, zTop, skin, cap ?? metal(x, topY, r), lift)
}

function wire(p: Section, f: number, h = 0): Point {
  return project3D(p.x + p.nx * p.w * f, p.y + p.ny * p.w * f, p.z + h, lift)
}

function strip(sections: readonly Section[], f: number, h = 0): Point[] {
  return sections.map((p) => wire(p, f, h))
}

function ribbon(sections: readonly Section[], h = 0): Point[] {
  return [...strip(sections, -0.5, h), ...strip(sections, 0.5, h).reverse()]
}

function riser(p: Section, color: string) {
  const a = wire(p, -0.5)
  const b = wire(p, 0.5)
  line([a, b], 6, ink)
  line([a, b], 3, '#a5aeb8')
  for (const [x, y] of [a, b]) {
    segment(x, y, x, y - lift * 22, 6, ink)
    segment(x, y, x, y - lift * 22, 4, color)
    segment(x - 1, y, x - 1, y - lift * 22, 1.4, coolPaper)
  }
}

function laneSlot(x: number, y: number, h: number) {
  for (const f of [-1, 1]) {
    segment(x + f * 12.5, y - h, x + f * 12.5, y + h, 3.8, ink)
    segment(x + f * 12.5, y - h, x + f * 12.5, y + h, 1.2, coolPaper)
  }
  plate(x - 11.5, y - h, 23, 2 * h, '#001326bd', 4)
  plate(x - 3, y + 6, 6, 17, ink, 2)
  segment(x, y + 8, x, y + 20, 2.2, metal(x, y + 14, 6))
}

function socketCup(x: number, y: number, r = 20, rimTone: 'gold' | 'cyan' = 'gold') {
  circle(x, y, r + 1.5, ink)
  circle(x, y - 1.5, r, metal(x, y, r))
  circle(x, y - 1.5, r - 3, '#1f1010')
  circle(x, y - 1.5, r - 4, rimTone === 'gold' ? gold : iceCyan)
  circle(x, y - 1.5, r - 6.2, '#010711')
  for (let i = 0; i < 8; i++) {
    circle(
      x + (r - 10.5) * Math.cos((i * tau) / 8),
      y - 1 + (r - 10.5) * Math.sin((i * tau) / 8),
      1.5,
      rimTone === 'gold' ? '#7a5844' : '#4a7a96',
    )
  }
}

function polygonBounds(pts: readonly Point2D[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY }
}

// Render a dark recessed machined bay housing strictly clipped to a sealed ramp bayPolygon.
function drawSealedRampBay(
  bayPoly: readonly Point2D[] | undefined,
  fillGrad: CanvasGradient,
  rimCol: string,
  ribCol: string,
) {
  if (!bayPoly || bayPoly.length < 3) return
  const b = polygonBounds(bayPoly)
  polygon(bayPoly, ink, 5, ink)
  polygon(bayPoly, fillGrad, 2, rimCol)

  c.save()
  path(bayPoly)
  c.closePath()
  c.clip()
  for (let y = Math.ceil(b.minY / 18) * 18; y <= b.maxY; y += 18) {
    segment(b.minX - 6, y, b.maxX + 6, y, 4.5, '#01050c96')
    segment(b.minX - 6, y - 1.6, b.maxX + 6, y - 1.6, 1.1, ribCol)
  }
  // Inner shadow collar around bay walls so the bay reads as recessed below the deck
  c.lineWidth = 9
  c.strokeStyle = '#00040bb8'
  path(bayPoly)
  c.closePath()
  c.stroke()
  c.restore()
}

// ---------------------------------------------------------------------------
// 2. Wood Playfield Deck, Sealed Ramp Bays, Orbit Stencils & Sculpted CAD Islands
// ---------------------------------------------------------------------------

function drawBaseDeckAndIslands(fieldArt: HTMLImageElement) {
  // Verify CAD assembly reference so renderer & physics share one source of truth
  void auroraBergAssembly

  plate(0, 0, width, length, ink)
  c.drawImage(fieldArt, 0, 0, width, length)
  plate(0, 0, width, length, '#030d1ca8')
  plate(
    0,
    0,
    width,
    length,
    gradient(0, 0, 0, length, '#00102438', '#020d1a8c', '#03081a3c', '#0009176e'),
  )

  // --- 3 Recessed Machined Sealed Mountain Ramp Bays (100% CAD bayPolygons) ---
  drawSealedRampBay(
    prismRampPart.bayPolygon ?? prismRamp.bayPolygon,
    gradient(62, 80, 148, 474, '#051224', '#09223b', '#040c1a'),
    '#32688c',
    '#3dc5f026',
  )
  drawSealedRampBay(
    bridgeRampPart.bayPolygon ?? bridgeRamp.bayPolygon,
    gradient(352, 70, 550, 460, '#041418', '#08262b', '#040d14'),
    '#2c6e68',
    '#3cf5be22',
  )
  drawSealedRampBay(
    veinRampPart.bayPolygon ?? veinRamp.bayPolygon,
    gradient(412, 70, 550, 460, '#16070a', '#2b100d', '#0b060c'),
    '#7a3f28',
    '#ff862424',
  )

  // Flush metallic threshold sills across the 3 ramp entrance mouths
  for (const mouth of [prismRamp.mouth, bridgeRamp.mouth, veinRamp.mouth]) {
    plate(
      mouth.left + 2,
      mouth.y - 3.5,
      mouth.right - mouth.left - 4,
      7,
      metal(mouth.left, mouth.y, 24),
      2,
    )
    strokePlate(
      mouth.left + 2,
      mouth.y - 3.5,
      mouth.right - mouth.left - 4,
      7,
      '#050c18',
      1.2,
      2,
    )
  }

  // Subtle brushed-brass Terrace Feed Pocket guide stencil (x = 491..547, y = 376..490)
  polygon(
    [
      [492, 390],
      [546, 360],
      [546, 482],
      [533, 492],
      [492, 478],
    ],
    '#05101c88',
    1.4,
    '#4d738a55',
  )
  for (let i = 0; i < 3; i++) {
    chevron(520, 394 + i * 24, Math.PI + 0.16, 7.5, '#9ce8ff42')
  }

  // --- Outer-Left 5-Step Abyssal Pressure Orbit Raceway Stencil (x = 14..62) ---
  const abyssMouthX =
    0.5 * (abyssOrbitEntrance.mouthLeft[0] + abyssOrbitEntrance.mouthRight[0])
  const abyssRun: Point[] = [
    [abyssMouthX, 484],
    [38, 450],
    [38, 140],
    [45, 84],
    [76, 42],
    [132, 26],
    [194, 26],
  ]
  line(abyssRun, 38, '#0007157a')
  for (const [idx, off] of [-12, 12].entries()) {
    segment(38 + off, 462, 38 + off, 96, 2, idx === 0 ? '#4be8ffb0' : '#7b74ff98')
  }
  for (let i = 0; i < 3; i++) {
    chevron(38, 462 - i * 16, 0, 8, '#9ce8ff66')
  }

  // Bolted Upper-Left Abyssal Depth Progression Plate (x = 153..199, y = 22..96 — 100% clear!)
  plate(153, 22, 46, 74, gradient(153, 22, 199, 96, '#0b182e', '#102c46', '#081526'), 4.5)
  strokePlate(153, 22, 46, 74, '#4f7ea0', 1.8, 4.5)
  for (const [sx, sy] of [
    [157.5, 26.5],
    [194.5, 26.5],
    [157.5, 91.5],
    [194.5, 91.5],
  ] as const) {
    screw(sx, sy, 2.4)
  }

  // --- 6-Gate Right Heat-Vein Chute Raceway Stencil (x = 550..600, center x = 575) ---
  const chuteCenterX =
    0.5 * (rightHeatChuteEntrance.mouthLeft[0] + rightHeatChuteEntrance.mouthRight[0])
  const heatRun: Point[] = [
    [chuteCenterX, 562],
    [chuteCenterX, 98],
    [552, 54],
    [492, 34],
    [388, 34],
  ]
  line(heatRun, 38, '#1a07047e')
  for (const [idx, off] of [-15, 15].entries()) {
    segment(
      chuteCenterX + off,
      556,
      chuteCenterX + off,
      195,
      2,
      idx === 0 ? '#ff9838a8' : '#ff3d2896',
    )
  }
  for (const r of chuteRollovers) {
    plate(r.x - 14, r.y - 14, 28, 28, '#0b0504b8', 5)
    plate(r.x - 2.5, r.y + 4, 5, 11, ink, 2)
    segment(r.x, r.y + 5, r.x, r.y + 13, 1.8, brass(r.x, r.y + 9, 5))
  }

  // --- Authoritative 3D Extruded CAD Islands (`part.footprint`, `part.zBase`, `part.zTop`) ---

  // 1) Left Spire Wing (leftSpireWing) + midLeftFlipper machined pivot boss
  polygon(
    leftSpireWing.footprint.map(([x, y]): Point => [x + 7, y + 6]),
    '#00040cb8',
  )
  const leftWingTop = extrude3D(
    c,
    leftSpireWing.footprint,
    leftSpireWing.zBase,
    leftSpireWing.zTop,
    gradient(14, 560, 104, 820, '#0c1c38', '#0e4460', '#0c2645', '#091a30'),
    ['#051121', '#0a2b42', '#17678a', '#29a5cc'],
    { lift, topStroke: '#6aa4c2', topLineWidth: 2 },
  )
  c.save()
  path(leftWingTop)
  c.closePath()
  c.clip()
  for (let j = 0; j < 4; j++) {
    line(
      [
        [14, 718 + j * 8],
        [34, 718 + j * 8],
        [54 + j * 3, 738 + j * 8],
      ],
      3.6,
      j < 2 ? iceCyan : auroraCol,
    )
  }
  shard(27, 650, 0.72, coolPaper)
  c.restore()
  for (const idx of [0, 3, 6, 7] as const) {
    const [ux, uy] = leftWingTop[idx]
    screw(ux + (idx === 0 ? 5 : 0), uy + (idx === 0 ? 6 : -2), 3.4)
  }
  // Solid machined mounting boss under midLeftFlipper (58, 718) welded to leftSpireWing
  barrel(midLeftFlipper.x, midLeftFlipper.y, 13.5, 0, leftSpireWing.zTop - 2, chrome(midLeftFlipper.x, 14))

  // 2) Captive Steel Forge Forged-Iron Bed (captiveForgePart, recessed into leftSpireWing)
  polygon(
    captiveForgePart.footprint,
    gradient(
      captiveForgePart.start.x,
      captiveForgePart.start.y,
      captiveForgePart.end.x,
      captiveForgePart.end.y,
      '#0b1018',
      '#2c140c',
      '#78270d',
    ),
    2.2,
    '#7c5642',
  )
  for (const off of [-5.5, 5.5]) {
    segment(
      captiveChannel.start.x + off * captiveChannel.nx,
      captiveChannel.start.y + off * captiveChannel.ny,
      captiveChannel.end.x + off * captiveChannel.nx,
      captiveChannel.end.y + off * captiveChannel.ny,
      2.2,
      '#04070d',
    )
  }

  // 3) Central Right Spine (centralRightSpine — mounts chronicleBankPart / MEDAL)
  polygon(
    centralRightSpine.footprint.map(([x, y]): Point => [x + 6, y + 5]),
    '#00040cb8',
  )
  const spineTop = extrude3D(
    c,
    centralRightSpine.footprint,
    centralRightSpine.zBase,
    centralRightSpine.zTop,
    gradient(464, 372, 488, 470, '#29143d', '#57277a', '#241236'),
    ['#140822', '#351754', '#7a3eb8'],
    { lift, topStroke: '#b98eff', topLineWidth: 1.8 },
  )
  screw(spineTop[1][0] + 4.5, spineTop[1][1] + 4.5, 2.8)
  screw(spineTop[2][0] - 4.5, spineTop[2][1] + 4.5, 2.8)

  // 4) Terrace Peninsula (terracePeninsula — mounts upperRightFlipper at (539, 496))
  polygon(
    terracePeninsula.footprint.map(([x, y]): Point => [x + 6, y + 5]),
    '#00040cb8',
  )
  const peninsulaTop = extrude3D(
    c,
    terracePeninsula.footprint,
    terracePeninsula.zBase,
    terracePeninsula.zTop,
    gradient(539, 382, 550, 500, '#4a1814', '#9e3818', '#381214'),
    ['#26090c', '#6e1e14', '#d95824'],
    { lift, topStroke: '#e3965e', topLineWidth: 1.6 },
  )
  screw(peninsulaTop[0][0] - 3.5, peninsulaTop[0][1] + 6, 2.6)
  barrel(
    upperRightFlipper.x,
    upperRightFlipper.y,
    13.5,
    0,
    terracePeninsula.zTop - 2,
    chrome(upperRightFlipper.x, 14),
  )

  // 5) Right Cavern Wing (rightCavernWing — strictly x <= 558, clear of East Wireform [568..600]!)
  polygon(
    rightCavernWing.footprint.map(([x, y]): Point => [x + 7, y + 6]),
    '#00040cb8',
  )
  const rightWingTop = extrude3D(
    c,
    rightCavernWing.footprint,
    rightCavernWing.zBase,
    rightCavernWing.zTop,
    gradient(499, 610, 558, 830, '#3a1120', '#7d1e12', '#2b121e', '#1a0d18'),
    ['#1f0710', '#5e1414', '#b8351c', '#f06a2b'],
    { lift, topStroke: '#b87654', topLineWidth: 2 },
  )
  c.save()
  path(rightWingTop)
  c.closePath()
  c.clip()
  for (let j = 0; j < 3; j++) {
    line(
      [
        [556, 686 + j * 8],
        [538, 686 + j * 8],
        [522, 702 + j * 8],
      ],
      3.4,
      j < 2 ? gold : moltenCol,
    )
  }
  bolt(544, 726, 0.68, paper)
  c.restore()
  for (const idx of [1, 2, 5] as const) {
    const [ux, uy] = rightWingTop[idx]
    screw(ux + (idx === 1 ? -4 : 4), uy + (idx === 1 ? -5 : 0), 3.3)
  }

  // 6) Lens-Cathedral 2-Ball Mechanical Gravity Lock Bay (lockBayPart)
  polygon(
    lockBayPart.footprint.map(([x, y]): Point => [x + 6, y + 5]),
    '#00040cc0',
  )
  const lockTop = extrude3D(
    c,
    lockBayPart.footprint,
    lockBayPart.zBase,
    lockBayPart.zTop,
    gradient(155, 340, 210, 470, '#5c412c', '#26384d', '#6b4d34'),
    ['#1c140e', '#3d2c1e', '#78583c'],
    { lift, topStroke: '#ad8b63', topLineWidth: 1.8 },
  )
  screw(lockTop[2][0] + 4.5, lockTop[2][1] + 5, 2.8)
  screw(lockTop[3][0] - 4.5, lockTop[3][1] + 5, 2.8)
  // Parallel sloped recessed cradle interior matching lockBayPart's 14 mm roof drop
  const lockInner: Point[] = [
    [lockTop[1][0] + 4.5, lockBayPart.mouthY - 4],
    [lockTop[2][0] + 4.5, lockTop[2][1] + 8],
    [lockTop[3][0] - 4.5, lockTop[3][1] + 8],
    [lockTop[4][0] - 4.5, lockBayPart.mouthY - 4],
  ]
  polygon(
    lockInner,
    gradient(
      lockBayPart.centerX - 19,
      0,
      lockBayPart.centerX + 19,
      0,
      '#030811',
      '#0b1b2e',
      '#030811',
    ),
    1.4,
    '#5c829e',
  )
  // Cyan rebound bumper pad along sloped upper interior roof of lock bay
  segment(
    lockInner[1][0] + 1.5,
    lockInner[1][1] + 2,
    lockInner[2][0] - 1.5,
    lockInner[2][1] + 2,
    4.2,
    iceCyan,
  )
  for (const pk of lockPockets) {
    socketCup(pk.x, pk.y, 16.5, 'gold')
  }

  // --- 2 Recessed Mechanical Solenoid Scoop Cups (Archive & Drowned Ledge) ---
  socketCup(archiveScoopPart.x, archiveScoopPart.y, 17.5, 'cyan')
  socketCup(drownedScoopPart.x, drownedScoopPart.y, 17.5, 'gold')

  // --- Outer Lower Drain Gutter Louvers & Rim Accent Lamps ---
  for (let i = 0; i < 6; i++) {
    segment(8, 882 + i * 13, 28, 882 + i * 13, 5.5, '#020913')
    segment(574, 882 + i * 13, 592, 882 + i * 13, 5.5, '#050811')
  }
  for (const y of [858, 940, 1012]) {
    lamp(20, y, 4.5, iceCyan)
    lamp(583, y, 4.5, gold)
  }

  // --- Full-Length Bolted Brushed-Steel Shooter Trough (x = 600..660) ---
  plate(
    600,
    190,
    51,
    1000,
    gradient(600, 0, 651, 0, '#040a15', '#273b4d', '#111826', '#2b4254', '#030c12'),
    0,
  )
  for (let j = 0; j < 6; j++) {
    const y = 432 + j * 64
    chevron(shooter.x, y, 0, 10, j < 2 ? coolPaper : '#7eafd0')
    chevron(shooter.x, y + 13, 0, 10, j < 2 ? auroraCol : '#4d6b86')
  }
  plate(651, 0, 9, length, metal(654, 0, 18), 0)
  for (let i = 0; i < 12; i++) {
    screw(655.5, 28 + i * 106, 3.8)
  }

  // --- Top I-C-E Rollover Slots & Dual Inlane / Outlane Metal Rollover Slots ---
  for (const { x, y } of [...inlanes, ...outlanes]) {
    laneSlot(x, y, 46)
  }
  for (const { x, y } of lanes) {
    laneSlot(x, y - 4, 23)
  }

  // --- Glacial Cathedral Stenciling (x = 228..336) & Base Skirts for All 7 Pop Bumpers ---
  for (let i = 0; i < 4; i++) {
    const x = 236 + i * 31
    line(
      [
        [x, 146],
        [x + (i % 2 ? -6 : 6), 212],
        [x, 280],
      ],
      4,
      '#7ae8ff2a',
    )
  }
  for (const [idx, b] of [...popParts, resonatorPart].entries()) {
    const hot = idx >= 4 && idx < 6
    circle(b.x + 3, b.y + 6, b.r + 9.5, '#00081d8c')
    circle(b.x, b.y, b.r + 5.5, metal(b.x, b.y, b.r))
    circle(b.x, b.y, b.r + 3.8, hot ? '#7b1520' : '#0b3854')
    circle(b.x, b.y, b.r + 1.5, hot ? '#e6482e' : '#35c9eb')
    circle(b.x, b.y, b.r - 1, '#091322')
  }
}

// ---------------------------------------------------------------------------
// 3. 3D Extruded Steel Guides, Rubbers, Chrome Posts, Coils, Scoops & Slings
// ---------------------------------------------------------------------------

function drawGuidesScoopsAndSlings() {
  // Exclude rampShroud (mouth sills), lockBay housing walls, and scoop walls (rendered by 3D CAD housings)
  const customHousingIds = new Set<string>([
    archiveScoopPart.id,
    drownedScoopPart.id,
    lockBayPart.id,
  ])
  void walls
  const fixed = auroraBergAssembly.walls.filter(
    (w) =>
      ['wall', 'rubber', 'sling', 'captiveWall'].includes(w.kind) &&
      !(w.partId && customHousingIds.has(w.partId)),
  )

  // Two-pass cast drop shadows onto the wood deck
  for (const { x, y, x2, y2, r } of fixed) {
    segment(x + 6, y + 6, x2 + 6, y2 + 6, r * 2 + 5, '#00030970')
    segment(x + 3, y + 2, x2 + 3, y2 + 2, r * 2 + 4, '#00030bc8')
  }

  // 4-course vertical extrusion across the CAD wall graph
  const steelSide = gradient(0, 0, width, 0, '#1c2e45', '#6f839b', '#2b3b54', '#63768c', '#152030')
  const steelRim = gradient(0, 0, width, 460, '#6d829e', '#efffff', '#6687a8', '#b8cce2', '#6588a4')

  for (let pass = 0; pass < 4; pass++) {
    for (const { x, y, x2, y2, r, kind } of fixed) {
      const isRubber = kind === 'rubber' || kind === 'sling'
      const isForge = kind === 'captiveWall'
      const east = (x + x2) * 0.5 >= middle
      const h = (!isRubber ? 23 : 19) * lift

      if (pass === 0) {
        const bodyCol = !isRubber ? (isForge ? '#472a1e' : steelSide) : east ? '#70120c' : '#0a4859'
        for (let z = 0; z < h; z += 3) {
          segment(x, y - z, x2, y2 - z, r * 2 + 1, bodyCol)
        }
      } else if (pass === 1) {
        segment(x, y - h, x2, y2 - h, r * 2 + 1, ink)
      } else if (pass === 2) {
        const topCol = !isRubber
          ? isForge
            ? brass((x + x2) * 0.5, (y + y2) * 0.5 - h, 18)
            : steelRim
          : east
            ? '#ff5a24'
            : '#24e2f5'
        segment(x, y - h, x2, y2 - h, Math.max(1.8, r * 2 - 1), topCol)
      } else {
        const specCol = !isRubber ? '#ffffff' : east ? '#ffd7a8' : '#d8ffff'
        segment(x - 0.6, y - h - r * 0.42, x2 - 0.6, y2 - h - r * 0.42, 1.3, specCol)
      }
    }
  }

  // 3D Chrome Posts + Top Screws derived directly from CAD rubber walls, I-C-E dividers, inlane posts & Forge
  for (const w of fixed) {
    if (w.kind !== 'rubber') continue
    if (Math.hypot(w.x2 - w.x, w.y2 - w.y) < 22) continue
    for (const [px, py] of [
      [w.x, w.y],
      [w.x2, w.y2],
    ]) {
      barrel(px, py, 6, 11, 25, chrome(px, 6))
      const [sx, sy] = project3D(px, py, 25, lift)
      screw(sx, sy, 4.3)
    }
  }

  for (const div of [iceDivider0, iceDivider1, iceDivider2]) {
    for (const [px, py] of [div.points[0], div.points[div.points.length - 1]]) {
      barrel(px, py, 4.6, 0, div.zTop, chrome(px, 4.6))
      const [sx, sy] = project3D(px, py, div.zTop, lift)
      screw(sx, sy, 3.4)
    }
  }

  for (const chain of [leftInlanePostChain, rightInlanePostChain]) {
    const [topX, topY] = chain.points[0]
    const [botX, botY] = chain.points[chain.points.length - 1]
    barrel(topX, topY, 5.8, 10, chain.zTop, chrome(topX, 5.8))
    const [tsx, tsy] = project3D(topX, topY, chain.zTop, lift)
    const [bsx, bsy] = project3D(botX, botY, chain.zTop - 3, lift)
    screw(tsx, tsy, 4.2)
    screw(bsx, bsy, 4.2)
  }

  for (const post of captiveForgePart.posts) {
    barrel(post.x, post.y, 5.6, 0, captiveForgePart.zTop - 2, chrome(post.x, 5.6))
    const [sx, sy] = project3D(post.x, post.y, captiveForgePart.zTop - 2, lift)
    screw(sx, sy, 4)
  }

  // --- Dual Copper-Wound Outlane Kickback Solenoid Coils ---
  coil(outlanes[0].x - 11, 980, 22, 26)
  coil(outlanes[1].x - 11, 980, 22, 26)

  // --- 2 3D Hooded Mechanical Solenoid Scoops (CAD sc.hood U-cowling + vaulted arch + rear coil) ---
  for (const sc of [archiveScoopPart, drownedScoopPart]) {
    const mouthAngle = Math.atan2(sc.ny, sc.nx)
    at(sc.x - sc.nx * 24, sc.y - sc.ny * 24 - 8, mouthAngle + Math.PI / 2, () => {
      coil(-7.5, -10, 15, 20)
      plate(-3.5, -17, 7, 7, chrome(0, 4), 2)
    })

    // Build U-shaped horse-shoe footprint from sc.hood[0..5] (trimmed cleanly at mouth tips)
    const tipL: Point = [
      sc.hood[1][0] + (sc.hood[0][0] - sc.hood[1][0]) * 0.48,
      sc.hood[1][1] + (sc.hood[0][1] - sc.hood[1][1]) * 0.48,
    ]
    const tipR: Point = [
      sc.hood[4][0] + (sc.hood[5][0] - sc.hood[4][0]) * 0.48,
      sc.hood[4][1] + (sc.hood[5][1] - sc.hood[4][1]) * 0.48,
    ]
    const outerArc: Point2D[] = [tipL, sc.hood[1], sc.hood[2], sc.hood[3], sc.hood[4], tipR]
    const innerPts: Point[] = outerArc
      .map(([hx, hy]): Point => [sc.x + (hx - sc.x) * 0.64, sc.y + (hy - sc.y) * 0.64])
      .reverse()
    const horseshoeFoot: Point2D[] = [...outerArc, ...innerPts]
    const hoodBaseZ = sc.index === 1 ? 10 : sc.zBase + 3
    const hoodTop = extrude3D(
      c,
      horseshoeFoot,
      hoodBaseZ,
      sc.zTop - 4,
      sc.index === 0
        ? gradient(sc.x - 20, sc.y - 30, sc.x + 20, sc.y + 10, '#1e354a', '#b5ecff', '#2c5470')
        : gradient(sc.x - 20, sc.y - 30, sc.x + 20, sc.y + 10, '#472a18', '#ffe3ad', '#784824'),
      sc.index === 0 ? ['#0c1c2c', '#234c6b', '#69b4d6'] : ['#241108', '#5e2e16', '#c78146'],
      { lift, topStroke: coolPaper, topLineWidth: 1.5 },
    )
    // Vaulted chrome crown arch spanning the back of the hood
    for (let i = 0; i < 4; i++) {
      c.beginPath()
      c.arc(
        sc.x,
        sc.y - (sc.zTop - 5 + i * 1.4) * lift,
        18.5 - i * 0.7,
        mouthAngle + 1.05,
        mouthAngle + tau - 1.05,
      )
      c.lineWidth = i === 3 ? 2 : 4.2
      c.strokeStyle = i === 3 ? coolPaper : chrome(sc.x, 19)
      c.stroke()
    }
    screw(hoodTop[1][0], hoodTop[1][1], 3.1)
    screw(hoodTop[4][0], hoodTop[4][1], 3.1)
  }

  // --- Left (SPIRE) & Right (SHELF) 3D Extruded Slingshot Islands (CAD part.footprint, zBase, zTop) ---
  for (const [side, island] of [leftSlingIsland, rightSlingIsland].entries()) {
    const sign = side === 0 ? 1 : -1
    const anchorX = side === 0 ? 138 : 470
    const rim = extrude3D(
      c,
      island.footprint,
      island.zBase,
      island.zTop,
      side === 0
        ? gradient(anchorX, 860, anchorX + 58, 975, '#0b526e', '#1cc7e8', '#8effea', '#0e698a')
        : gradient(anchorX, 860, anchorX - 58, 975, '#c91a20', '#ff7b17', '#ffd65c', '#bd1c12'),
      side === 0 ? ['#062436', '#0e526e', '#22b4d4'] : ['#4a0714', '#961e18', '#ed3e20'],
      { lift, topStroke: coolPaper, topLineWidth: 2 },
    )
    const cx = (rim[0][0] + rim[1][0] + rim[2][0] + rim[3][0]) * 0.25
    const cy = (rim[0][1] + rim[1][1] + rim[2][1] + rim[3][1]) * 0.25
    const inset: Point[] = rim.map(([u, v]) => [cx + (u - cx) * 0.62, cy + (v - cy) * 0.62])
    polygon(inset, ink, 1.4, side === 0 ? iceCyan : gold)
    if (side === 0) {
      shard(cx - 2 * sign, cy + 1, 0.68, auroraCol)
    } else {
      bolt(cx - 2 * sign, cy + 1, 0.68, gold)
    }
    for (const [u, v] of rim) {
      screw(u, v, 4.6)
    }
  }
}

// ---------------------------------------------------------------------------
// 4. 3D Sculpted Brushed-Steel Cabinet Apron (y = 1038..1240)
// ---------------------------------------------------------------------------

function drawApron() {
  polygon(
    [
      [0, 1038],
      [42, 1038],
      [250, 1165],
      [250, 1179],
      [358, 1179],
      [358, 1165],
      [566, 1038],
      [599, 1038],
      [599, length],
      [0, length],
    ],
    gradient(0, 1040, 0, length, '#283d57', '#08111f', '#1f3548', '#050d1a'),
    4,
    '#9fb4c2',
  )
  plate(252, 1164, 104, 16, '#02060d', 2)

  for (const side of [0, 1]) {
    at(side ? 608 : 0, 0, 0, () => {
      if (side) c.scale(-1, 1)
      for (let i = 0; i < 4; i++) {
        line(
          [
            [20, 1064 + i * 13],
            [48, 1064 + i * 13],
            [156, 1146 + i * 13],
          ],
          6.8,
          i === 0 ? coolPaper : i === 1 ? (side ? gold : iceCyan) : side ? moltenCol : auroraCol,
        )
      }
      for (let i = 0; i < 7; i++) {
        segment(18, 1146 + i * 8, 78, 1146 + i * 8, 4, ink)
      }
      screw(18, 1220, 5.5)
      screw(176, 1220, 4.8)
    })
  }

  at(middle, 1200, 0, () => {
    c.transform(1, 0, -0.22, 1, 0, 0)
    print(0, 4, 'AURORA BERG', 28, '#0b4460', 6, true)
    print(
      0,
      0,
      'AURORA BERG',
      28,
      gradient(0, -14, 0, 14, '#ffffff', '#94f8ff', '#ffd166'),
      0,
      true,
    )
  })
  print(middle, 1226, 'T H E   I C E   R E M E M B E R S', 12.5, '#a8d4e8')
}

// ---------------------------------------------------------------------------
// 5. All Three Elevated 3D Ramps, Open Wireforms, Support Columns & Overpass
// ---------------------------------------------------------------------------

function drawTrackShadows() {
  castRibbonShadow3D(c, [...prismRamp.lift, ...prismRamp.fork.slice(1)], { solidFloor: true })
  castRibbonShadow3D(c, prismRamp.shelfBranch, { solidFloor: false })
  castRibbonShadow3D(c, prismRamp.returnBranch, { solidFloor: false })

  castRibbonShadow3D(c, [...veinRamp.lift, ...veinRamp.fork.slice(1)], { solidFloor: true })
  castRibbonShadow3D(c, veinRamp.terraceBranch, { solidFloor: false })
  castRibbonShadow3D(c, veinRamp.returnBranch, { solidFloor: false })

  castRibbonShadow3D(c, bridgeRamp.all, { solidFloor: true })
}

function drawSupportColumn(p: Section, f: number, zBase = 0) {
  if (p.z - zBase < 14) return
  const wx = p.x + p.nx * p.w * f
  const wy = p.y + p.ny * p.w * f
  const [bx, by] = project3D(wx, wy, zBase, lift)
  circle(bx, by, 7.5, ink)
  screw(bx, by, 5.8)
  barrel(wx, wy, 4.4, zBase, p.z, chrome(wx, 4.4))
  barrel(wx, wy, 6.2, Math.max(zBase, p.z - 8), p.z, chrome(wx, 6.2))
}

function drawAcrylicTrack(
  liftTrack: readonly Section[],
  palette: readonly [string, string, string],
  accent: string,
  chevronTilt: number,
  lampStep = 11,
) {
  const refX = liftTrack[Math.min(12, liftTrack.length - 1)].x
  polygon(
    ribbon(liftTrack),
    gradient(
      refX - 34,
      0,
      refX + 34,
      0,
      palette[0] + 'c6',
      palette[1] + '88',
      palette[2] + '94',
      palette[1] + '96',
      palette[0] + 'c8',
    ),
    1.2,
    accent,
  )
  for (const f of [-0.5, 0.5]) {
    polygon([...strip(liftTrack, f), ...strip(liftTrack, f, 21).reverse()], palette[1] + '5e')
  }
  const bendSlice = liftTrack.slice(
    Math.min(18, liftTrack.length - 2),
    Math.min(52, liftTrack.length),
  )
  if (bendSlice.length > 2) {
    line(
      strip(bendSlice, 0, 1),
      26,
      gradient(0, 60, 0, 320, '#fff2cf36', '#d8faff16', '#06092055'),
    )
  }
  for (let i = 4; i < Math.min(26, liftTrack.length - 4); i += 7) {
    const [cx, cy] = wire(liftTrack[i], 0)
    chevron(cx, cy, chevronTilt, 10.5, '#ffffff94')
  }
  for (const f of [-0.24, 0.24]) {
    line(strip(liftTrack, f), 3.6, '#040814cf')
    line(strip(liftTrack, f, 3), 2.4, '#66849e')
    line(strip(liftTrack, f, 5), 0.9, '#b5d2e4')
  }
  for (let i = 3; i < liftTrack.length - 1; i += 6) {
    riser(liftTrack[i], accent)
  }
  for (const f of [-0.5, 0.5]) {
    line(strip(liftTrack, f), 7.2, ink)
    line(strip(liftTrack, f, 4), 5.2, palette[1])
    line(strip(liftTrack, f, 18), 7.2, ink)
    line(strip(liftTrack, f, 21), 6.2, palette[1])
    line(strip(liftTrack, f, 25), 1.6, palette[2])
  }

  // Bolted brushed-steel entrance brackets & mouth threshold plate
  const lip = liftTrack[0]
  const shoulderSec = liftTrack[Math.min(4, liftTrack.length - 1)]
  for (const f of [-0.5, 0.5]) {
    const foot = wire(lip, f)
    const shoulder = wire(shoulderSec, f, 5)
    const d = Math.sign(f)
    const bracket: Point[] = [
      [shoulder[0] - d * 5.5, shoulder[1] - 7],
      [shoulder[0] + d * 5.5, shoulder[1] - 1],
      [foot[0] + d * 5.5, foot[1] - 5],
      [foot[0] - d, foot[1] + 4],
      [foot[0] - d * 5.5, foot[1] - 16],
    ]
    polygon(bracket, metal(shoulder[0], shoulder[1] + 18, 22), 2.5, ink)
    segment(shoulder[0], shoulder[1], foot[0], foot[1] - 16, 4.2, accent)
    screw(shoulder[0], shoulder[1], 3.5)
    screw(foot[0], foot[1] - 7.5, 5.4)
    for (let k = 7; k < liftTrack.length - 4; k += lampStep) {
      const [lx, ly] = wire(liftTrack[k], f, 23)
      lamp(lx, ly, 4.1, accent)
    }
  }
  line([wire(lip, -0.5), wire(lip, 0.5)], 5.6, ink)
  line([wire(lip, -0.5, 2), wire(lip, 0.5, 2)], 2.8, '#f7ecc4')
}

function drawWireformRun(run: readonly Section[], warmCopper = false) {
  if (run.length < 2) return
  for (const f of [-0.24, 0.24]) {
    line(strip(run, f), 3.8, '#040713dd')
    line(strip(run, f, 3), 2.4, warmCopper ? '#b87648' : '#6c8aa4')
    line(strip(run, f, 5), 1, warmCopper ? '#ffe0bd' : '#bed8ea')
  }
  for (let i = 2; i < run.length; i += 8) {
    riser(run[i], warmCopper ? '#d88b52' : '#b2bec8')
  }
  const railSheen = warmCopper
    ? gradient(0, 60, 6, 860, '#ffd8b0', '#fff4dc', '#9c562c', '#ffcf96', '#7d3e1c', '#ffe7c4')
    : gradient(0, 60, 6, 860, '#bdd9ef', '#fff3dc', '#6687ab', '#c7ecff', '#637ea4', '#e4fbff')
  for (const f of [-0.5, 0.5]) {
    line(strip(run, f), 5.6, ink)
    line(strip(run, f, 4), 2.8, warmCopper ? '#e2985c' : '#adcced')
    line(strip(run, f, 18), 5.6, ink)
    line(strip(run, f, 21), 4.2, railSheen)
    line(strip(run, f, 25), 1.4, '#f2fdff')
  }
  // Passive eddy-current copper brake coils mounted near wireform exit
  const brakeSec = run[Math.max(0, run.length - 5)]
  for (const f of [-0.5, 0.5]) {
    const [bx, by] = wire(brakeSec, f, 9)
    coil(bx - 4, by - 8, 8, 15)
  }
}

// Mid-tier static 3D layer (z ~ 0..84 mm): West Prism Ramp + East Fire-Vein Ramp + Wireforms
function drawMidRaisedLayer() {
  // Chrome support columns anchored strictly on sealed bay walls, island outer rim, or x = 600 divider
  drawSupportColumn(prismRamp.lift[22], 0.5, 0)
  drawSupportColumn(prismRamp.turn[20], 0.5, 0)
  drawSupportColumn(prismRamp.returnBranch[20], 0.08, leftSpireWing.zTop)
  drawSupportColumn(prismRamp.returnBranch[29], 0.08, leftSpireWing.zTop)

  drawSupportColumn(veinRamp.highRise[10], -0.5, 0)
  drawSupportColumn(veinRamp.turn[18], 0.5, 0)
  drawSupportColumn(veinRamp.returnBranch[12], -0.5, 28)
  drawSupportColumn(veinRamp.returnBranch[26], -0.5, 28)

  const prismLift = [...prismRamp.lift, ...prismRamp.fork.slice(1)]
  drawAcrylicTrack(prismLift, ['#093058', '#1992f4', '#5efbff'], iceCyan, -0.06, 12)
  drawWireformRun(prismRamp.shelfBranch, false)
  drawWireformRun(prismRamp.returnBranch, false)

  const veinLift = [...veinRamp.lift, ...veinRamp.fork.slice(1)]
  drawAcrylicTrack(veinLift, ['#7c1418', '#f56e1e', '#ffd15c'], gold, 0.06, 12)
  drawWireformRun(veinRamp.terraceBranch, true)
  drawWireformRun(veinRamp.returnBranch, true)
}

// High-tier static 3D overpass layer (z ~ 0..110 mm): Aurora Sky-Bridge Overpass
function drawHighBridgeLayer() {
  drawSupportColumn(bridgeRamp.rise[14], -0.5, 0)
  drawSupportColumn(bridgeRamp.rise[28], -0.5, 0)
  drawSupportColumn(bridgeRamp.turn[8], 0.5, 0)

  drawAcrylicTrack(bridgeRamp.all, ['#063e42', '#17c2a4', '#82ffee'], auroraCol, 0.14, 10)

  const dropBrake = bridgeRamp.drop[Math.max(0, bridgeRamp.drop.length - 4)]
  for (const f of [-0.5, 0.5]) {
    const [bx, by] = wire(dropBrake, f, 9)
    coil(bx - 4, by - 8, 8, 15)
  }
}

function drawHoopsFor(track: readonly Section[], start: number, step: number, maxY = 1240) {
  for (let i = start; i < track.length; i += step) {
    const p = track[i]
    if (p.y > maxY) continue
    const arch: Point[] = [wire(p, -0.5, 22), wire(p, -0.41, 38), wire(p, 0.41, 38), wire(p, 0.5, 22)]
    line(arch, 4.4, '#080d18')
    line(arch, 2.1, '#dcf0ff')
  }
}

function drawMidHoops() {
  drawHoopsFor(prismRamp.lift, 14, 10)
  drawHoopsFor(prismRamp.shelfBranch, 5, 9)
  drawHoopsFor(prismRamp.returnBranch, 6, 14, 830)

  drawHoopsFor(veinRamp.lift, 14, 11)
  drawHoopsFor(veinRamp.terraceBranch, 4, 7)
  drawHoopsFor(veinRamp.returnBranch, 6, 14, 830)
}

function drawHighHoops() {
  drawHoopsFor(bridgeRamp.all, 10, 9)
}

function midTrackLights(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const chase = Math.floor(time / 200) % 3

  // Chasing rail glow & staged climb chevrons along West Prism Ramp
  const prismActive =
    elapsed('prism', 0) < 900 ||
    elapsed('prism', 1) < 900 ||
    elapsed('prism', 2) < 1100 ||
    game.shotCalled('prism') ||
    p.balls.some((b) => b.prismStage >= 0)
  for (let k = 2; k < prismRamp.lift.length; k += 4) {
    if (prismActive && (k + Math.floor(time / 20)) % 20 < 5) {
      const [gx, gy] = wire(prismRamp.lift[k], -0.46, 20)
      glow(gx, gy, 20, iceCyan, 0.84)
    }
  }
  const maxPrismStage = p.balls.reduce((m, b) => Math.max(m, b.prismStage), -1)
  for (let i = 0; i < prismRamp.sensors.length; i++) {
    const s = prismRamp.sensors[i]
    const [sx, sy] = wire(s, 0, 4)
    const angle = Math.atan2(-s.nx, s.ny) + Math.PI / 2
    const hit = elapsed('prism', i) < 300 || maxPrismStage > i
    const lit = hit || (prismActive && (chase === i || pulse))
    if (lit) glow(sx, sy, 22, hit ? gold : iceCyan, 0.52)
    chevron(sx, sy, angle, 9.5, hit ? gold : lit ? coolPaper : '#14384c')
  }

  // Chasing rail glow & staged climb chevrons along East Fire-Vein Ramp
  const veinActive =
    elapsed('vein', 0) < 900 ||
    elapsed('vein', 1) < 900 ||
    elapsed('vein', 2) < 1100 ||
    game.shotCalled('vein') ||
    p.balls.some((b) => b.veinStage >= 0)
  for (let k = 2; k < veinRamp.lift.length; k += 4) {
    if (veinActive && (k + Math.floor(time / 20)) % 20 < 5) {
      const [gx, gy] = wire(veinRamp.lift[k], 0.46, 20)
      glow(gx, gy, 20, gold, 0.84)
    }
  }
  const maxVeinStage = p.balls.reduce((m, b) => Math.max(m, b.veinStage), -1)
  for (let i = 0; i < veinRamp.sensors.length; i++) {
    const s = veinRamp.sensors[i]
    const [sx, sy] = wire(s, 0, 4)
    const angle = Math.atan2(-s.nx, s.ny) + Math.PI / 2
    const hit = elapsed('vein', i) < 300 || maxVeinStage > i
    const lit = hit || (veinActive && (chase === i || pulse))
    if (lit) glow(sx, sy, 22, hit ? paper : fireCol, 0.52)
    chevron(sx, sy, angle, 9.5, hit ? paper : lit ? gold : '#472114')
  }

  // --- West Motorized Prism Diverter Blade & Live Route Trace ---
  const westShelf = p.westShelfRoute
  const westCol = westShelf ? auroraCol : iceCyan
  const westRoute = westShelf ? prismRamp.shelfBranch : prismRamp.returnBranch
  const westPts = strip(westRoute, 0, 7)
  line(westPts, 14, '#030c1ed6')
  line(westPts, 7.5, westCol + '75')
  for (let i = 2; i + 1 < westPts.length; i += westShelf ? 5 : 8) {
    const [x, y] = westPts[i]
    const [x2, y2] = westPts[i + 1]
    chevron(x, y, Math.PI - Math.atan2(x2 - x, y2 - y), 7, westCol)
  }
  const wGate = westBlade(westShelf).map((t): Point => project3D(t.x, t.y, t.z + 16, lift))
  line(wGate, 13, ink)
  line(wGate, 8.2, westCol)
  line(wGate, 1.8, coolPaper)
  screw(wGate[0][0], wGate[0][1], 6.4)
  plate(8, 243, 56, 19, '#040b16eb', 5)
  strokePlate(8, 243, 56, 19, westCol, 1.3, 5)
  print(36, 252.5, westShelf ? 'SHELF' : 'INLANE', 13, westCol)
  const wEnd = westPts[westPts.length - 1]
  glow(wEnd[0], wEnd[1], 28, westCol, 0.58)

  // --- East Motorized Fire-Vein Diverter Blade & Live Route Trace ---
  const eastTerrace = p.eastTerraceRoute
  const eastCol = eastTerrace ? gold : fireCol
  const eastRoute = eastTerrace ? veinRamp.terraceBranch : veinRamp.returnBranch
  const eastPts = strip(eastRoute, 0, 7)
  line(eastPts, 14, '#120705d6')
  line(eastPts, 7.5, eastCol + '75')
  for (let i = 2; i + 1 < eastPts.length; i += eastTerrace ? 4 : 8) {
    const [x, y] = eastPts[i]
    const [x2, y2] = eastPts[i + 1]
    chevron(x, y, Math.PI - Math.atan2(x2 - x, y2 - y), 7, eastCol)
  }
  const eGate = eastBlade(eastTerrace).map((t): Point => project3D(t.x, t.y, t.z + 16, lift))
  line(eGate, 13, ink)
  line(eGate, 8.2, eastCol)
  line(eGate, 1.8, paper)
  screw(eGate[0][0], eGate[0][1], 6.4)
  plate(530, 214, 62, 19, '#0d0706eb', 5)
  strokePlate(530, 214, 62, 19, eastCol, 1.3, 5)
  print(561, 223.5, eastTerrace ? 'TERRACE' : 'INLANE', 13, eastCol)
  const eEnd = eastPts[eastPts.length - 1]
  glow(eEnd[0], eEnd[1], 28, eastCol, 0.58)
}

function highBridgeLights(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const bridgeActive =
    elapsed('bridge', 0) < 900 ||
    elapsed('bridge', 1) < 900 ||
    elapsed('bridge', 2) < 1100 ||
    game.shotCalled('bridge') ||
    p.balls.some((b) => b.bridgeStage >= 0)

  for (let k = 2; k < bridgeRamp.all.length; k += 4) {
    if (bridgeActive && (k + Math.floor(time / 18)) % 18 < 5) {
      const [gx, gy] = wire(bridgeRamp.all[k], -0.46, 20)
      glow(gx, gy, 22, auroraCol, 0.88)
    }
  }

  const maxStage = p.balls.reduce((m, b) => Math.max(m, b.bridgeStage), -1)
  const chase = Math.floor(time / 200) % 3
  for (let i = 0; i < bridgeRamp.sensors.length; i++) {
    const s = bridgeRamp.sensors[i]
    const [sx, sy] = wire(s, 0, 4)
    const angle = Math.atan2(-s.nx, s.ny) + Math.PI / 2
    const hit = elapsed('bridge', i) < 300 || maxStage > i
    const lit = hit || (bridgeActive && (chase === i || pulse))
    if (lit) glow(sx, sy, 26, hit ? gold : auroraCol, 0.58)
    chevron(sx, sy, angle, 10, hit ? gold : lit ? coolPaper : '#143844')
  }
}

// ---------------------------------------------------------------------------
// 6. All 7 3D Cylindrical Pop-Bumper Towers (CAD popParts & resonatorPart)
// ---------------------------------------------------------------------------

interface DomePalette {
  col: readonly [string, string, string, string]
  dome: readonly [string, string, string, string]
  rib: string
  glowCol: string
}

const crystalTierPalettes: readonly DomePalette[] = [
  {
    col: ['#07375c', '#74eeff', '#1089cc', '#041d36'],
    dome: ['#e8ffff', '#47ebff', '#0b7ec4', '#052748'],
    rib: '#9cf6ff',
    glowCol: iceCyan,
  },
  {
    col: ['#064d3e', '#7dffda', '#12b58b', '#042620'],
    dome: ['#ebfff7', '#3cf5be', '#0a8f6c', '#042d25'],
    rib: '#9effdf',
    glowCol: auroraCol,
  },
  {
    col: ['#331063', '#dbaeff', '#8434e8', '#180636'],
    dome: ['#f7e8ff', '#be78ff', '#6c1fd9', '#24084f'],
    rib: '#e3bdff',
    glowCol: violetCol,
  },
  {
    col: ['#5c4714', '#ffffff', '#7deeff', '#233b5c'],
    dome: ['#ffffff', '#fff0a8', '#6eeeff', '#294a73'],
    rib: '#fff8d6',
    glowCol: '#fff4c2',
  },
]

const thermalPalette: DomePalette = {
  col: ['#7d091b', '#ffad66', '#d9161f', '#3d0412'],
  dome: ['#fffcb8', '#ff8a28', '#ec1626', '#5e0718'],
  rib: '#ffb969',
  glowCol: moltenCol,
}

const resonatorPalette: DomePalette = {
  col: ['#281259', '#75ffd8', '#8d4eff', '#180838'],
  dome: ['#fffce0', '#4df7c5', '#8847ff', '#22094f'],
  rib: '#ffe28a',
  glowCol: gold,
}

function drawBumperTower(
  x: number,
  y: number,
  r: number,
  zBase: number,
  zTopSpec: number,
  pal: DomePalette,
  hit: boolean,
  emblem: 'shard' | 'bolt' | 'harp',
  badge?: string,
) {
  const topH = hit ? zTopSpec - 3 : zTopSpec
  circle(x + 9, y + 7, r + 5.5, '#02030ad2')
  barrel3D(c, x, y, r + 3.2, zBase, zBase + 7, chrome(x, r + 3.2), metal(x, y - 4, r), lift)
  circle(x, y - 5, r, ink)
  barrel3D(
    c,
    x,
    y,
    r - 3.2,
    zBase + 6,
    topH - 2,
    gradient(x - r, 0, x + r, 0, pal.col[0], pal.col[1], pal.col[2], pal.col[3]),
    undefined,
    lift,
  )

  const innerR = Math.max(6, r - 3.2)
  for (let i = -2; i <= 2; i++) {
    const dx = i * (r * 0.29)
    if (Math.abs(dx) >= innerR) continue
    const bottom = y + Math.sqrt(innerR ** 2 - dx ** 2)
    segment(x + dx, bottom - 6, x + dx, bottom - 20, 2, '#140614b8')
    segment(x + dx - 0.8, bottom - 8, x + dx - 0.8, bottom - 19, 0.95, pal.rib)
  }

  const [, topY] = barrel3D(
    c,
    x,
    y,
    r + 3.2,
    topH - 7,
    topH,
    chrome(x, r + 3.2),
    metal(x, y - topH * lift, r),
    lift,
  )
  circle(x, topY, r + 2.4, ink)
  circle(x, topY, r + 0.7, hit ? '#ffffff' : coolPaper)

  const dome = c.createRadialGradient(x - r * 0.36, topY - r * 0.42, 1, x, topY, r)
  dome.addColorStop(0, hit ? '#ffffff' : pal.dome[0])
  dome.addColorStop(0.3, hit ? '#fff6c4' : pal.dome[1])
  dome.addColorStop(0.7, pal.dome[2])
  dome.addColorStop(1, pal.dome[3])
  circle(x, topY, r - 1, dome)

  if (emblem === 'shard') {
    shard(x, topY - (badge ? 2 : 0), r / 23, coolPaper)
  } else if (emblem === 'bolt') {
    bolt(x, topY, r / 21, paper)
  } else {
    for (const dx of [-4.2, 0, 4.2]) {
      segment(x + dx, topY - 6.5, x + dx, topY + 6.5, 1.5, dx === 0 ? paper : gold)
    }
    circle(x, topY, r - 5, '#ffffff18')
  }

  if (badge) {
    print(x, topY + 5.5, badge, 10, paper, 2.6)
  }

  for (const sgn of [-1, 1]) {
    screw(x + sgn * (r - 4.2), topY, 2.4)
  }
  c.beginPath()
  c.arc(x, topY, Math.max(7, r - 4), 3.5, 4.9)
  c.strokeStyle = '#fffce4bd'
  c.lineWidth = 2
  c.stroke()

  glow(x, topY, hit ? r * 3.4 : r * 2.1, hit ? '#ffffff' : pal.glowCol, hit ? 0.92 : 0.2)
}

function drawBumperCaps(game: Game) {
  const tierPal = crystalTierPalettes[game.bumperTier] ?? crystalTierPalettes[0]
  const tierText = bumperTierLabels[game.bumperTier] ?? '1.5K'

  for (let i = 0; i < popParts.length; i++) {
    const b = popParts[i]
    const hit = elapsed('pop', i) < 150
    if (i < 4) {
      drawBumperTower(b.x, b.y, b.r, b.zBase, b.zTop, tierPal, hit, 'shard', tierText)
    } else {
      drawBumperTower(b.x, b.y, b.r, b.zBase, b.zTop, thermalPalette, hit, 'bolt')
    }
  }

  const resHit = elapsed('resonator', 0) < 170
  drawBumperTower(
    resonatorPart.x,
    resonatorPart.y,
    resonatorPart.r,
    resonatorPart.zBase,
    resonatorPart.zTop,
    resonatorPalette,
    resHit,
    'harp',
    '12K',
  )
}

// ---------------------------------------------------------------------------
// 7. 2-Ball Captive Forge Anvil Solenoid, Captive Steel & Scoop Actuators
// ---------------------------------------------------------------------------

function drawForgeAndScoopActuators(
  game: Game,
  pulse: boolean,
  renderCaptiveSphere: (cb: CaptiveBall) => void,
) {
  const p = game.physics
  const { topStop, tx, ty, nx, ny } = captiveForgePart
  const midX = (topStop.x + topStop.x2) * 0.5
  const midY = (topStop.y + topStop.y2) * 0.5
  const recoil = p.anvilRecoil * 7
  const hit = elapsed('captive', 0) < 260 || p.anvilRecoil > 0.08
  const called = game.shotCalled('captive')
  const angle = Math.atan2(ty, tx) - Math.PI / 2

  // 3D Copper-Wound Forge Anvil Solenoid Housing behind topStop
  const [hx, hy] = project3D(midX + tx * 16, midY + ty * 16, 10, lift)
  at(hx, hy, angle, () => {
    plate(-16, -13, 32, 26, metal(0, 0, 20), 4)
    strokePlate(-16, -13, 32, 26, ink, 1.8, 4)
    coil(-10.5, -9.5, 21, 18)
    screw(-12, -9.5, 2.8)
    screw(12, -9.5, 2.8)
  })

  // Recoiling 3D Brass/Chrome Anvil Striker Plate at topStop
  const sx = midX + tx * recoil
  const sy = midY + ty * recoil
  const hw = 14.5
  const hd = 4.2
  const strikerFoot: Point2D[] = [
    [sx - nx * hw - tx * hd, sy - ny * hw - ty * hd],
    [sx + nx * hw - tx * hd, sy + ny * hw - ty * hd],
    [sx + nx * hw + tx * hd, sy + ny * hw + ty * hd],
    [sx - nx * hw + tx * hd, sy - ny * hw + ty * hd],
  ]
  const strikerRim = extrude3D(
    c,
    strikerFoot,
    2,
    23,
    hit ? paper : called && pulse ? gold : brass(sx, sy - 14, 18),
    ['#471908', '#a83c10', '#ff8c2e'],
    { lift, topStroke: paper, topLineWidth: 1.2 },
  )
  line([strikerRim[0], strikerRim[1]], 1.8, paper)
  if (hit || called) {
    const [gx, gy] = project3D(sx, sy, 14, lift)
    glow(gx, gy, hit ? 44 : 26, hit ? '#fff6d6' : moltenCol, hit ? 0.92 : pulse ? 0.62 : 0.28)
  }

  // Both 27 mm Captive Forge Steel Balls (drawn back-to-front along y inside deck hardware pass)
  for (const cb of p.captiveBalls) {
    drawBallShadow(c, cb)
  }
  const sortedCaptive =
    p.captiveBalls[0].y <= p.captiveBalls[1].y
      ? [p.captiveBalls[0], p.captiveBalls[1]]
      : [p.captiveBalls[1], p.captiveBalls[0]]
  for (const cb of sortedCaptive) {
    renderCaptiveSphere(cb)
  }

  // Active Scoop Solenoid Plunger Stroke & Flash
  for (const sc of scoops) {
    const active =
      p.scoopTimers[sc.index] > 0 ||
      elapsed('scoop', sc.index) < 260 ||
      elapsed('scoopEject', sc.index) < 240
    const scCalled = game.shotCalled(sc.index === 0 ? 'scoop0' : 'scoop1')
    const col = sc.index === 0 ? auroraCol : gold
    if (active) {
      const stroke = p.scoopTimers[sc.index] > 0 ? 4 : 11
      const kx = sc.x - sc.nx * (16 - stroke)
      const ky = sc.y - sc.ny * (16 - stroke) - 6
      at(kx, ky, Math.atan2(sc.ny, sc.nx), () => {
        plate(-3, -8, 9, 16, paper, 2)
      })
      glow(sc.x, sc.y - 8, 42, col, 0.85)
    } else if (scCalled && pulse) {
      glow(sc.x, sc.y - 4, 28, col, 0.45)
    }
  }
}

// ---------------------------------------------------------------------------
// 8. Tall 3D Extruded Omega Obelisk Monolith (CAD obeliskMonolith at (280, 412))
// ---------------------------------------------------------------------------

function drawObelisk(game: Game, time: number, pulse: boolean, obeliskArt: HTMLImageElement) {
  const p = game.physics
  const obFoot = obeliskMonolith.footprint

  // Cast monolith shadow onto cathedral courtyard
  polygon(
    obFoot.map(([x, y]): Point => [x + 11, y + 9]),
    '#00040cc4',
  )

  // Pulsing Breach / Pressure Turbulence aura rings around monolith base
  if (game.obeliskBreached || p.pressureTurbulence || game.shotCalled('obelisk')) {
    const auraCol = game.obeliskBreached ? gold : pressureDeep
    for (let ring = 0; ring < 2; ring++) {
      const phase = (time * 0.0019 + ring * 0.5) % 1
      const r = obeliskMonolith.r + 4 + phase * 20
      c.beginPath()
      c.arc(obeliskMonolith.x, obeliskMonolith.y, r, 0, tau)
      c.lineWidth = 2.2
      c.strokeStyle =
        auraCol +
        Math.round((1 - phase) * 180)
          .toString(16)
          .padStart(2, '0')
      c.stroke()
    }
  }

  // Twin side copper coils bolted onto the Obelisk flanks
  coil(obeliskMonolith.x - obeliskMonolith.r - 8, obeliskMonolith.y - 12, 7.5, 22)
  coil(obeliskMonolith.x + obeliskMonolith.r + 0.5, obeliskMonolith.y - 12, 7.5, 22)

  // 3 Glowing Directional Bash-Face Bumper Collars at base (0: Aurora, 1: Fire, 2: Pressure)
  const faceCols = [auroraCol, fireCol, pressureCol] as const
  const obCalled = game.shotCalled('obelisk')
  for (const face of obeliskMonolith.faces) {
    const fCol = faceCols[face.index]
    const hit = elapsed('obelisk', face.index) < 250
    const lit = game.obeliskFaces[face.index] || game.obeliskBreached || hit || (obCalled && pulse)
    for (const [x1, y1, x2, y2] of face.segments) {
      segment(x1, y1 - 3, x2, y2 - 3, 8, ink)
      segment(x1, y1 - 3, x2, y2 - 3, 4.8, hit ? '#ffffff' : lit ? fCol : fCol + '66')
      if (hit) glow((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 6, 36, fCol, 0.92)
    }
  }

  // 3D Extruded Whale-Bone & Obsidian Monolith Tower from CAD footprint, zBase & zTop
  const b = polygonBounds(obFoot)
  extrude3D(
    c,
    obFoot,
    obeliskMonolith.zBase + 3,
    obeliskMonolith.zTop,
    gradient(b.minX, b.minY - 28, b.maxX, b.maxY - 28, '#1b2738', '#4f6478', '#15202e', '#6f583b'),
    ['#0b121e', '#1e2c3d', '#6e5638', '#2a3b4e'],
    {
      lift,
      topStroke: game.obeliskBreached ? gold : '#b9d4e8',
      topLineWidth: 2,
    },
  )

  // Brushed-brass & chrome circular crown bezel clipping `aurora-berg-obelisk.webp`
  const [cx, cyRaw] = project3D(obeliskMonolith.x, obeliskMonolith.y, obeliskMonolith.zTop, lift)
  const cy = cyRaw - 1.5
  circle(cx, cy, 19.5, brass(cx, cy, 19.5))
  circle(cx, cy, 17, ink)
  c.save()
  c.beginPath()
  c.arc(cx, cy, 15.8, 0, tau)
  c.clip()
  c.drawImage(obeliskArt, cx - 20, cy - 20, 40, 40)
  if (
    elapsed('obelisk', 0) < 220 ||
    elapsed('obelisk', 1) < 220 ||
    elapsed('obelisk', 2) < 220
  ) {
    plate(cx - 20, cy - 20, 40, 40, '#ffffff55', 0)
  }
  c.restore()
  for (const a of [0.78, 2.35, 3.92, 5.5]) {
    screw(cx + Math.cos(a) * 17.2, cy + Math.sin(a) * 17.2, 2.3)
  }
  if (game.obeliskBreached) {
    glow(cx, cy, 44, gold, 0.48)
  }

  // Crisp 12..7 HZ Foundation Pulse Badge mounted on the Obelisk crown brow (clear of spinner[2])
  const hzHot = game.obeliskBreached || game.obeliskPulse <= 9
  plate(cx - 20, cy - 28, 40, 14, ink, 4.5)
  strokePlate(cx - 20, cy - 28, 40, 14, hzHot ? gold : '#5c7f99', 1.4, 4.5)
  print(cx, cy - 21, game.obeliskPulse + 'HZ', 11.5, hzHot && pulse ? paper : hzHot ? gold : coolPaper)
}

// ---------------------------------------------------------------------------
// 9. Mechanical Gates (0..4), 3D Spinners, 21 CAD Targets & Calibrated Shot Fan
// ---------------------------------------------------------------------------

function drawWireGate(
  p1: Point2D,
  p2: Point2D,
  zH: number,
  color: string,
  open = false,
) {
  const a = project3D(p1[0], p1[1], zH, lift)
  const b = project3D(p2[0], p2[1], zH, lift)
  if (open) {
    segment(a[0], a[1], b[0], b[1], 2.2, '#20384d77')
    screw(a[0], a[1], 2.8)
    return
  }
  const gPath: Point[] = [a, b]
  line(gPath, 7, ink)
  line(gPath, 4.2, color)
  line(gPath, 1.3, coolPaper)
  c.setLineDash([4, 7])
  line(gPath, 4.2, ink)
  c.setLineDash([])
  screw(a[0], a[1], 3.4)
  screw(b[0], b[1], 3.4)
}

function drawMechanicalGatesAndSpinners(game: Game, pulse: boolean) {
  const p = game.physics
  const launching = p.balls.some((b) => b.route === 'launch')
  const plunging = p.ready || p.balls.some((b) => b.route === 'plunge')

  // Gate 0: Shooter exit flap
  drawWireGate(
    shooterExitGateChain.points[0],
    shooterExitGateChain.points[1],
    13,
    iceCyan,
    launching,
  )

  // Gate 1: Sloped 1-way Abyssal Pressure Orbit top wire gate
  const abHit = elapsed('abyssChute', 0) < 280
  const abCalled = game.shotCalled('abyss')
  drawWireGate(
    [abyssGate.x1, abyssGate.y1],
    [abyssGate.x2, abyssGate.y2],
    13,
    abHit ? '#ffffff' : abCalled && pulse ? gold : pressureCol,
    false,
  )

  // Gate 2: Plunge-only stop flap at left edge of I-C-E lanes
  drawWireGate(
    icePlungeStopGate.points[0],
    icePlungeStopGate.points[1],
    13,
    iceCyan,
    !plunging,
  )

  // Gate 3: Sloped 1-way soft-plunge deflector across Heat-Vein Chute into Terrace Feed Pocket
  drawWireGate(
    [plungeDeflectorGate.x1, plungeDeflectorGate.y1],
    [plungeDeflectorGate.x2, plungeDeflectorGate.y2],
    13,
    gold,
    !plunging,
  )

  // Gate 4: x = 550 Terrace chute window (open while plunging into Terrace, closed during normal play)
  drawWireGate(
    terraceChuteWindowChain.points[0],
    terraceChuteWindowChain.points[1],
    13,
    fireCol,
    plunging,
  )

  // 2 Mechanical Gravity Lock Retainer Pawls (lockUpperBar & lockBar)
  for (const [idx, bar] of [lockUpperBar, lockBar].entries()) {
    drawWireGate(
      [bar.x1, bar.y1],
      [bar.x2, bar.y2],
      12,
      idx === 0 ? iceCyan : gold,
      p.lockGateOpen,
    )
  }

  // 3 3D Perspective-Rotating Spinner Vanes (HARP, VENT, SPIN)
  const spinnerLabels = ['HARP', 'VENT', 'SPIN'] as const
  const spinnerPalettes: readonly [readonly [string, string], readonly [string, string]][] = [
    [
      ['#3ef7c8', '#0a6a78'],
      ['#46a8ff', '#102e63'],
    ],
    [
      ['#ff8b38', '#bf171c'],
      ['#ffd25a', '#73250c'],
    ],
    [
      ['#c388ff', '#4b1a8a'],
      ['#5ec2ff', '#14376e'],
    ],
  ]

  for (let i = 0; i < spinners.length; i++) {
    const sp = spinners[i]
    const angle = Math.atan2(sp.y2 - sp.y1, sp.x2 - sp.x1)
    const cs = Math.cos(angle)
    const sn = Math.sin(angle)
    const halfSpan = Math.hypot(sp.x2 - sp.x1, sp.y2 - sp.y1) * 0.5
    const vaneW = Math.max(30, halfSpan * 2 - 6)
    const [, sy] = project3D(sp.x, sp.y, 26, lift)

    barrel(sp.x1, sp.y1, 3.6, 0, 27, chrome(sp.x1, 3.6))
    barrel(sp.x2, sp.y2, 3.6, 0, 27, chrome(sp.x2, 3.6))
    at(sp.x, sy, angle, () => {
      segment(-halfSpan, 0, halfSpan, 0, 5.4, ink)
      segment(-halfSpan, 0, halfSpan, 0, 2.6, coolPaper)
    })

    at(sp.x, sy, 0, () => {
      const pitch = p.spinners[i].angle
      const depth = Math.cos(pitch)
      const dy = depth * cs - lift * Math.sin(pitch)
      const facing = cs * dy + sn * sn * depth
      if (Math.abs(facing) < 0.08) return
      const dir = Math.sign(facing)
      const pal = spinnerPalettes[i][dir > 0 ? 0 : 1]
      c.transform(cs, sn, -sn * depth * dir, dy * dir, 0, 0)
      plate(-vaneW * 0.5, -11, vaneW, 22, ink, 3)
      plate(-vaneW * 0.5 + 2, -9, vaneW - 4, 18, gradient(0, -9, 0, 9, pal[0], pal[1]), 2)
      print(0, 0, spinnerLabels[i], 13.5, paper, 2.4)
    })

    if (elapsed('spinner', i) < 130) {
      glow(sp.x, sy, 32, i === 1 ? gold : iceCyan, 0.65)
    }
  }
}

// Compute unit normal pointing toward open playfield interior vs into mounting structure.
function playfieldOutwardNormal(x1: number, y1: number, x2: number, y2: number): [number, number] {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len
  const mx = 0.5 * (x1 + x2)
  const my = 0.5 * (y1 + y2)
  if ((middle - mx) * nx + (680 - my) * ny < 0) {
    nx = -nx
    ny = -ny
  }
  return [nx, ny]
}

function drawDropAndStandupTargets(game: Game, pulse: boolean) {
  void obeliskShieldDropsPart
  void forgeBoosterDropsPart
  const p = game.physics

  // --- 9 3D Recessed Extruded Drop Blocks (drops[0..8]) ---
  for (const w of drops) {
    const idx = w.index
    const bank = idx < 3 ? 0 : idx < 6 ? 1 : 2
    const down = p.drops[idx]
    const cx = (w.x + w.x2) * 0.5
    const cy = (w.y + w.y2) * 0.5
    const ang = Math.atan2(w.y2 - w.y, w.x2 - w.x)
    const nx = -Math.sin(ang) * 4.2
    const ny = Math.cos(ang) * 4.2

    const slotFoot: Point2D[] = [
      [w.x - nx * 1.15, w.y - ny * 1.15],
      [w.x + nx * 1.15, w.y + ny * 1.15],
      [w.x2 + nx * 1.15, w.y2 + ny * 1.15],
      [w.x2 - nx * 1.15, w.y2 - ny * 1.15],
    ]
    polygon(slotFoot, ink, 1.4, '#253c52')

    if (!down) {
      const foot: Point2D[] = [
        [w.x - nx, w.y - ny],
        [w.x + nx, w.y + ny],
        [w.x2 + nx, w.y2 + ny],
        [w.x2 - nx, w.y2 - ny],
      ]
      const topPaint =
        bank === 0
          ? gradient(cx, cy - 28, cx, cy - 4, '#ffffff', iceCyan, '#0f78bd')
          : bank === 1
            ? gradient(cx, cy - 28, cx, cy - 4, paper, gold, '#8b4fff')
            : gradient(cx, cy - 28, cx, cy - 4, paper, gold, '#e84818')
      const sideFaces =
        bank === 0
          ? ['#062742', '#0e5b8a', '#35c9f7']
          : bank === 1
            ? ['#26103d', '#6e3ba8', '#e0a838']
            : ['#4d110a', '#a82f12', '#ff8528']

      const rim = extrude3D(c, foot, 0, 26, topPaint, sideFaces, {
        lift,
        topStroke: ink,
        topLineWidth: 0.8,
      })
      line([rim[1], rim[2]], 1.6, coolPaper)
      const [topX, topY] = project3D(cx, cy, 26, lift)
      if (bank === 0) {
        print(topX, topY, snowdriftDropLabels[idx], 10, ink)
      } else if (bank === 1) {
        chevron(topX, topY + 1, Math.PI, 4.6, ink)
      } else {
        bolt(topX, topY, 0.4, ink)
      }
    } else {
      segment(
        w.x,
        w.y - 1,
        w.x2,
        w.y2 - 1,
        3.8,
        bank === 0 ? '#184b6b' : bank === 1 ? '#4d356e' : '#6e3218',
      )
    }

    if (elapsed('drop', idx) < 250) {
      glow(cx, cy - 8, 42, bank === 0 ? iceCyan : gold, 0.85)
    }
  }

  // Lock socket status lamps & numbers inside the 2-Ball Lock Cradle
  const lockReady = game.shotCalled('lock')
  for (const [i, pk] of lockPockets.entries()) {
    const occupied = p.balls.some((b) => b.lockedSlot === i)
    lamp(pk.x + 15.5, pk.y - 2, 4.2, auroraCol, occupied || (lockReady && pulse))
    if (!occupied) {
      print(pk.x, pk.y - 1.5, String(i + 1), 16, lockReady ? auroraCol : '#8aa6bd')
    }
  }

  // --- 12 3D Extruded Standup Paddles (banks[0..11]) + CAD-Aligned Status Lamps ---
  const bankParts = [
    spireWardBankPart,
    accordBankPart,
    chronicleBankPart,
    shelfCollapseBankPart,
  ] as const

  for (const [i, w] of banks.entries()) {
    const group = Math.floor(i / 3) // 0: WARD, 1: ACCORD, 2: MEDAL, 3: SHELF
    const local = i % 3
    const hit = elapsed('bank', i) < 180
    const part = bankParts[group]

    let lit = false
    let paddleCol = iceCyan
    let lampCol = iceCyan
    let sides = ['#072940', '#11638a', '#35d4f7']

    if (group === 0) {
      lit = game.leftHazardTargets[local]
      paddleCol = lit ? auroraCol : '#1ca8cf'
      lampCol = auroraCol
    } else if (group === 1) {
      const selected = game.selectedSlot === local || game.selectedSlot === 3
      lit = game.accordTargets[local] || selected
      paddleCol = selected ? gold : auroraCol
      lampCol = selected ? gold : auroraCol
      sides = selected ? ['#543108', '#a86a14', '#ffc940'] : ['#063b30', '#0e8568', '#3cf5be']
    } else if (group === 2) {
      lit = game.chronicleTargets[local]
      paddleCol = lit ? gold : violetCol
      lampCol = gold
      sides = ['#2c104a', '#6d2eb0', '#c485ff']
    } else {
      lit = game.rightHazardTargets[local]
      paddleCol = lit ? gold : '#ff5a29'
      lampCol = fireCol
      sides = ['#5c0c14', '#a61c1c', '#ff6630']
    }

    const cx = (w.x + w.x2) * 0.5
    const cy = (w.y + w.y2) * 0.5
    const segAng = Math.atan2(w.y2 - w.y, w.x2 - w.x)
    const dx = -Math.sin(segAng) * 3.6
    const dy = Math.cos(segAng) * 3.6
    const foot: Point2D[] = [
      [w.x - dx, w.y - dy],
      [w.x + dx, w.y + dy],
      [w.x2 + dx, w.y2 + dy],
      [w.x2 - dx, w.y2 - dy],
    ]
    const rim = extrude3D(c, foot, 1, 25, hit ? '#ffffff' : paddleCol, sides, {
      lift,
      topStroke: ink,
      topLineWidth: 0.7,
    })
    line([rim[1], rim[2]], 1.6, paper)

    const [fnx, fny] = playfieldOutwardNormal(part.x1, part.y1, part.x2, part.y2)

    if (group === 0) {
      // Spire Ward: captiveForge sits behind the paddles, so mount flush bezel lamps 16 mm in front
      const lx = cx + fnx * 16.5
      const ly = cy + fny * 16.5
      lamp(lx, ly, 5.4, lampCol, lit || hit)
    } else if (group === 1) {
      // Accord: mount 1-2-3 bezel lamps directly onto leftSpireWing's 3D top deck (z = 26)
      const [lx, ly] = project3D(cx - fnx * 17.5, cy - fny * 17.5, leftSpireWing.zTop, lift)
      lamp(lx, ly, 6.4, lampCol, lit || hit)
      print(lx, ly, String(local + 1), 11.5, lit ? ink : paper)
    } else if (group === 2) {
      // Chronicle (MEDAL): mount lamps & 3 Commendation Stars onto centralRightSpine's 3D top deck (z = 24)
      const [lx, ly] = project3D(cx - fnx * 11, cy - fny * 11, centralRightSpine.zTop, lift)
      lamp(lx, ly, 4.6, lampCol, lit || hit)
      const spineMidX = 476
      const [, starY] = project3D(spineMidX, 412 + local * 19, centralRightSpine.zTop, lift)
      star(spineMidX, starY, 5.2, gold, local < game.commendationLevel)
    } else {
      // Shelf Collapse: mount bezel lamps onto rightCavernWing's 3D top deck (z = 26, strictly x < 550)
      const [lx, ly] = project3D(cx - fnx * 13.5, cy - fny * 13.5, rightCavernWing.zTop, lift)
      lamp(lx, ly, 5.6, lampCol, lit || hit)
    }

    if (hit) glow(cx, cy - 10, 38, lampCol, 0.78)
  }

  // --- CAD-Derived Target Bank Headers (zero overlap with bats, bumpers, or wireforms) ---
  // 0: WARD (in front of spireWardBankPart)
  {
    const mx = 0.5 * (spireWardBankPart.x1 + spireWardBankPart.x2)
    const my = 0.5 * (spireWardBankPart.y1 + spireWardBankPart.y2)
    const [fnx, fny] = playfieldOutwardNormal(
      spireWardBankPart.x1,
      spireWardBankPart.y1,
      spireWardBankPart.x2,
      spireWardBankPart.y2,
    )
    const ang = Math.atan2(
      spireWardBankPart.y2 - spireWardBankPart.y1,
      spireWardBankPart.x2 - spireWardBankPart.x1,
    )
    at(mx + fnx * 32, my + fny * 32, ang, () =>
      print(0, 0, 'WARD', 12.5, p.kickbacks[0] ? auroraCol : coolPaper, 3.4),
    )
  }
  // 1: ACCORD (in front of accordBankPart in open crystal courtyard, 100% clear of prismReturnWireform)
  {
    const mx = 0.5 * (accordBankPart.x1 + accordBankPart.x2)
    const my = 0.5 * (accordBankPart.y1 + accordBankPart.y2)
    const [fnx, fny] = playfieldOutwardNormal(
      accordBankPart.x1,
      accordBankPart.y1,
      accordBankPart.x2,
      accordBankPart.y2,
    )
    const ang = Math.atan2(
      accordBankPart.y2 - accordBankPart.y1,
      accordBankPart.x2 - accordBankPart.x1,
    )
    at(
      mx + fnx * 24 + Math.cos(ang) * 4,
      my + fny * 24 + Math.sin(ang) * 4,
      ang,
      () => print(0, 0, 'ACCORD', 12.5, gold, 3.4),
    )
  }
  // 2: MEDAL (projected onto centralRightSpine crown above Commendation Stars)
  {
    const [hx, hy] = project3D(476, 396, centralRightSpine.zTop, lift)
    print(hx, hy, 'MEDAL', 11.5, gold, 3.4)
  }
  // 3: SHELF (projected onto rightCavernWing top deck, strictly inside rim & left of veinReturnWireform)
  {
    const mx = 0.5 * (shelfCollapseBankPart.x1 + shelfCollapseBankPart.x2)
    const my = 0.5 * (shelfCollapseBankPart.y1 + shelfCollapseBankPart.y2)
    const [fnx, fny] = playfieldOutwardNormal(
      shelfCollapseBankPart.x1,
      shelfCollapseBankPart.y1,
      shelfCollapseBankPart.x2,
      shelfCollapseBankPart.y2,
    )
    const [hx, hy] = project3D(mx - fnx * 24.5, my - fny * 24.5, rightCavernWing.zTop, lift)
    const ang =
      Math.atan2(
        shelfCollapseBankPart.y2 - shelfCollapseBankPart.y1,
        shelfCollapseBankPart.x2 - shelfCollapseBankPart.x1,
      ) + Math.PI
    at(hx, hy, ang, () => print(0, 0, 'SHELF', 11.5, p.kickbacks[1] ? gold : paper, 3.4))
  }
}

function dieCutInsert(
  x: number,
  y: number,
  rx: number,
  ry: number,
  title: string,
  value: string,
  color: string,
  on: boolean,
  call = false,
) {
  at(x, y, 0, () => {
    const shape: Point[] = [
      [-rx, -9],
      [-rx + 8, -ry],
      [rx - 8, -ry],
      [rx, -9],
      [rx - 2, 11],
      [0, ry],
      [2 - rx, 11],
    ]
    polygon(shape, ink, 5.5, ink)
    polygon(
      shape,
      on ? color : gradient(0, -ry, 0, ry, '#455466', '#081424', '#0b1528'),
      2.2,
      metal(0, 0, rx),
    )
    polygon(shape, on ? '#ffffff2c' : color + '24', call ? 3 : 1.3, call ? paper : color)
    if (on) glow(0, 0, rx * 1.85, color, 0.36)
    print(0, -6.5, title, 11.5, on ? ink : '#b9d4e8', on ? 0 : 2.4)
    print(0, 6.5, value, 15.5, on ? ink : paper, on ? 0 : 2.8)
  })
}

function arrow(
  x: number,
  y: number,
  a: number,
  text: string,
  color: string,
  on: boolean,
  call = on,
) {
  at(x, y, a, () => {
    const tip: Point[] = [
      [-14, 5.5],
      [0, -17],
      [14, 5.5],
      [7.5, 3.8],
      [6.5, 10.5],
      [-6.5, 10.5],
      [-7.5, 3.8],
    ]
    polygon(tip, ink, 5.4, ink)
    polygon(tip, on ? color : '#102134', 1.7, on ? paper : color)
    if (on && call) {
      glow(0, -2, 30, color, 0.36 + 0.28 * Math.cos(clock * 0.009))
      chevron(0, -5, 0, 5.6, paper)
    }
    print(0, 21.5, text, 16, on ? paper : '#cfdfe8', 4.2)
  })
}

function jackpotLamp(x: number, y: number, live: boolean) {
  lamp(x, y, 9.8, gold, live)
  print(x, y - 0.5, 'JP', 12.5, live ? ink : '#96743f')
}

function drawShotFanAndChutes(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const live = !game.tilted && !game.gameOver

  // --- Top I-C-E Rollover Lane Bezel Lamps (229.5, 278, 327.5) & 75K Skill Shot Star ---
  for (const [i, l] of lanes.entries()) {
    lamp(l.x, l.y - 12, 12, iceCyan, game.lanes[i])
    print(l.x, l.y - 12.5, 'ICE'[i], 18, game.lanes[i] ? ink : coolPaper)
    if (p.ready && i === game.skill) {
      star(l.x, 53, 10.5, gold, true)
      print(l.x, 33, '75K', 18, gold, 4.2)
      if (pulse) glow(l.x, 53, 26, gold, 0.8)
    }
  }
  // Soft Plunge Terrace 25K callout inside the Terrace Feed Pocket (x = 491..547)
  if (p.ready) {
    print(519, 418, 'TERRACE', 11.5, '#9fd4ea', 3.4)
    print(519, 433, '25K', 15, pulse ? gold : coolPaper, 3.8)
  }

  // --- 5-Step Abyssal Orbit Inserts (clean unobstructed housing x = 153..199, y = 22..96) ---
  const abyssCall = live && game.shotCalled('abyss')
  print(176, 29, 'ABYSS', 10.5, pressureCol, 3)
  for (let i = 0; i < 5; i++) {
    const iy = 88.5 - i * 12
    const stepNum = i + 1
    const lit = game.abyssStep >= stepNum || game.mode === 'abyss'
    const next = game.abyssStep === i && (pulse || abyssCall)
    const isBreach = i === 4
    const col = isBreach ? crimsonCol : i >= 2 ? pressureDeep : pressureCol

    plate(156, iy - 5.2, 40, 10.4, ink, 3)
    plate(157, iy - 4.4, 38, 8.8, lit ? col : next ? col + '44' : '#091729', 2.4)
    strokePlate(157, iy - 4.4, 38, 8.8, lit ? paper : next ? col : '#395b78', 1, 2.4)
    if (lit) glow(176, iy, 15, col, 0.34)
    print(176, iy + 0.3, abyssLabels[i], 9.8, lit ? (isBreach ? paper : ink) : coolPaper)

    // Matching recessed step pip lamp directly inside the unobstructed upper Abyssal Orbit lane (x = 38)
    lamp(38, 170 - i * 18.5, 4.4, col, lit || next)
  }

  // --- 6-Gate Right Heat-Vein Chute Chrome-Bezel Fire-Core Brazier Lamps ---
  const chuteCall = live && game.shotCalled('chute')
  const chase = Math.floor(time / 150) % 6
  for (let i = 0; i < chuteRollovers.length; i++) {
    const r = chuteRollovers[i]
    const hit = elapsed('chute', i) < 230
    const lit = game.chuteLights[i] || hit
    const hint = chuteCall && chase === i
    const col = i === 5 ? crimsonCol : i >= 3 ? fireCol : gold
    lamp(r.x, r.y - 6, 7.2, col, lit || hint)
    chevron(r.x, r.y + 10.5, 0, 6.2, lit || hint ? paper : '#7d472c')
  }

  // --- Calibrated Mid-Field Radial Shot-Fan Arrows (Left-to-Right CAD Mouth Order!) ---
  const prismCenter = 0.5 * (prismRamp.mouth.left + prismRamp.mouth.right)
  const bridgeCenter = 0.5 * (bridgeRamp.mouth.left + bridgeRamp.mouth.right)
  const veinCenter = 0.5 * (veinRamp.mouth.left + veinRamp.mouth.right)

  const shots = [
    {
      x: 88,
      y: 506,
      a: -0.38,
      label: 'ABYSS',
      col: pressureCol,
      on: live && game.shotCalled('abyss'),
      jp: game.jackpotLit('abyss'),
      jpX: 90,
      jpY: 548,
    },
    {
      x: prismCenter + 18,
      y: 528,
      a: -0.12,
      label: 'PRISM',
      col: iceCyan,
      on: live && game.shotCalled('prism'),
      jp: game.jackpotLit('prism'),
      jpX: prismCenter + 20,
      jpY: 570,
    },
    {
      x: lockBayPart.centerX + 2,
      y: 506,
      a: 0,
      label: 'LOCK',
      col: auroraCol,
      on: live && (game.shotCalled('lock') || !(p.drops[0] && p.drops[1] && p.drops[2])),
      jp: false,
      jpX: 0,
      jpY: 0,
    },
    {
      x: obeliskMonolith.x,
      y: 510,
      a: 0,
      label: 'OBELISK',
      col: game.obeliskBreached ? gold : pressureDeep,
      on: live && (game.shotCalled('obelisk') || !(p.drops[3] && p.drops[4] && p.drops[5])),
      jp: game.jackpotLit('obelisk'),
      jpX: obeliskMonolith.x,
      jpY: 553,
    },
    {
      x: bridgeCenter - 4,
      y: 504,
      a: 0.04,
      label: 'BRIDGE',
      col: game.superLit ? gold : auroraCol,
      on: live && game.shotCalled('bridge'),
      jp: game.jackpotLit('bridge'),
      jpX: bridgeCenter - 4,
      jpY: 547,
    },
    {
      x: veinCenter,
      y: 524,
      a: 0,
      label: 'VEIN',
      col: fireCol,
      on: live && game.shotCalled('vein'),
      jp: game.jackpotLit('vein'),
      jpX: veinCenter,
      jpY: 567,
    },
  ] as const

  for (const s of shots) {
    arrow(s.x, s.y, s.a, s.label, s.jp ? gold : s.col, s.on || s.jp, s.on || s.jp)
    if (s.jpX) jackpotLamp(s.jpX, s.jpY, s.jp)
  }

  // HEAT Chute entrance arrow & JP lamp (clear of drownedScoopPart (536, 636) & veinReturnWireform [568..600]!)
  const heatJp = game.jackpotLit('chute')
  arrow(500, 574, 0.56, 'HEAT', heatJp ? gold : fireCol, live && (chuteCall || heatJp))
  jackpotLamp(472, 552, heatJp)

  // Cross-Shot Callouts: ARCHIVE (182, 242), FORGE (97, 658), LEDGE (536, 636)
  const archJp = game.jackpotLit('scoop0')
  const archOn = live && (game.shotCalled('scoop0') || archJp)
  arrow(205, 302, -0.32, 'ARCHIVE', archJp ? gold : auroraCol, archOn)
  jackpotLamp(168, 304, archJp)

  const forgeJp = game.jackpotLit('captive')
  const forgeOn = live && (game.shotCalled('captive') || forgeJp)
  arrow(140, 704, -0.67, 'FORGE', forgeJp ? gold : moltenCol, forgeOn)
  jackpotLamp(170, 686, forgeJp)

  const ledgeJp = game.jackpotLit('scoop1')
  const ledgeOn = live && (game.shotCalled('scoop1') || ledgeJp)
  arrow(484, 658, 1.12, 'LEDGE', ledgeJp ? gold : fireCol, ledgeOn)
  jackpotLamp(450, 638, ledgeJp)

  if (game.superLit) {
    print(middle, 616, 'TRIPLE SUPER LIT', 21, pulse ? paper : gold, 5.5)
  } else if (game.combo >= 2 && game.comboTime > 0) {
    print(middle, 616, game.combo + 'X RAMP COMBO', 19, gold, 5)
  }
}

// ---------------------------------------------------------------------------
// 10. Central Mechanical Brass & Crystal Triad Resonator + 9-Rank Ring + Drain
// ---------------------------------------------------------------------------

function drawTriadCenterpiece(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const cx = middle
  const cy = 785
  const outerR = 96
  const starR = 83
  const triR = 54

  circle(cx + 3, cy + 6, outerR + 4, '#00050ec0')
  circle(cx, cy, outerR + 2, brass(cx, cy, outerR))
  circle(cx, cy, outerR - 4, '#040c18f2')
  circle(cx, cy, starR - 11, metal(cx, cy, starR))
  circle(cx, cy, starR - 13.5, '#050f1ef4')

  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6 + Math.PI / 6
    screw(cx + Math.cos(a) * (outerR - 2), cy + Math.sin(a) * (outerR - 2), 3.2)
  }

  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i * tau) / 9
    const rx = cx + Math.cos(a) * starR
    const ry = cy + Math.sin(a) * starR
    const earned = i <= game.rank
    const next = i === game.rank + 1 && pulse
    const col = i >= 7 ? gold : auroraCol
    lamp(rx, ry, 8.2, col, earned || next)
    print(rx, ry, String(i + 1), 11.5, earned || next ? ink : coolPaper)
  }

  if (game.activeMission) {
    const frac = Math.max(0, Math.min(1, game.stability / 100))
    const col = game.aligned ? auroraCol : frac > 0.35 ? gold : crimsonCol
    c.beginPath()
    c.arc(cx, cy, triR + 9, -Math.PI / 2, -Math.PI / 2 + tau * frac)
    c.lineWidth = 5
    c.strokeStyle = col
    c.stroke()
  }

  const v = triadVertices(cx, cy, triR)
  const triPoly: Point[] = [
    [v.aurora.x, v.aurora.y],
    [v.fire.x, v.fire.y],
    [v.pressure.x, v.pressure.y],
  ]
  polygon(triPoly, '#030a14', 4, brass(cx, cy, triR))

  const targetZone = game.activeMission?.zone ?? 'center'
  const zoneLit = game.activeMission ? pulse || game.aligned : inZone(game.triad, 'center')
  c.save()
  path(triPoly)
  c.closePath()
  c.clip()
  for (const vert of [v.aurora, v.fire, v.pressure]) {
    segment(cx, cy, vert.x, vert.y, 1.2, '#28455e88')
  }
  if (targetZone === 'center') {
    circle(cx, cy, 20, zoneLit ? '#ffb82442' : '#ffb82418')
  } else {
    const zv = v[targetZone]
    const zc = targetZone === 'aurora' ? auroraCol : targetZone === 'fire' ? fireCol : pressureCol
    circle(zv.x, zv.y, 42, zc + (zoneLit ? '4e' : '22'))
  }
  c.restore()

  c.beginPath()
  c.arc(cx, cy, 14, 0, tau)
  c.lineWidth = 1.8
  c.strokeStyle = inZone(game.triad, 'center') ? gold : '#436882'
  c.stroke()

  lamp(
    v.aurora.x,
    v.aurora.y,
    7.5,
    auroraCol,
    game.triad.aurora >= 0.42 || game.excess === 'aurora',
  )
  lamp(v.fire.x, v.fire.y, 7.5, fireCol, game.triad.fire >= 0.42 || game.excess === 'fire')
  lamp(
    v.pressure.x,
    v.pressure.y,
    7.5,
    pressureCol,
    game.triad.pressure >= 0.42 || game.excess === 'pressure',
  )
  print(cx, cy - 64, 'AURORA', 11.5, auroraCol, 3)
  print(cx + 42, cy + 44, 'FIRE', 11.5, fireCol, 3)
  print(cx - 42, cy + 44, 'PRESSURE', 11.5, pressureCol, 3)

  const pt = triadPoint(game.triad, cx, cy, triR)
  const puckCol =
    game.excess === 'aurora'
      ? violetCol
      : game.excess === 'fire'
        ? crimsonCol
        : game.excess === 'pressure'
          ? pressureCol
          : inZone(game.triad, 'center')
            ? gold
            : coolPaper
  glow(pt.x, pt.y, 24, puckCol, 0.72)
  circle(pt.x, pt.y, 8.5, brass(pt.x, pt.y, 9))
  circle(pt.x, pt.y, 6, puckCol)
  circle(pt.x - 1.8, pt.y - 2, 2.2, '#ffffff')

  // 4 Flanking Die-Cut Jeweled Feature Inserts (MULT, STASH, PULSE, SPIN)
  dieCutInsert(
    176,
    760,
    26,
    20,
    'MULT',
    game.totalMult + 'X',
    gold,
    game.totalMult > 1,
    game.totalMult >= 5 && pulse,
  )
  dieCutInsert(
    432,
    760,
    26,
    20,
    'STASH',
    Math.round(game.ledgeStash / 1000) + 'K',
    fireCol,
    game.ledgeStokes > 0,
    game.ledgeStokes >= 3 && pulse,
  )
  dieCutInsert(
    176,
    824,
    26,
    20,
    'PULSE',
    game.obeliskPulse + 'HZ',
    iceCyan,
    game.obeliskBreached || game.obeliskPulse < 12,
    game.obeliskBreached && pulse,
  )
  dieCutInsert(
    432,
    824,
    26,
    20,
    'SPIN',
    spinnerTierLabels[game.spinnerTier] ?? '1K',
    auroraCol,
    game.spinnerTier > 0,
  )

  if (game.mode === 'transition') {
    for (let i = 0; i < 8; i++) {
      const lx = cx - 59.5 + i * 17
      const done = game.transitionSteps[i]
      const next = !done && i === game.transitionNextStep && pulse
      lamp(lx, 898, 5.5, i === 7 ? crimsonCol : gold, done || next)
    }
    plate(cx - 82, 912, 164, 26, ink, 7)
    strokePlate(cx - 82, 912, 164, 26, gold, 1.6, 7)
    print(cx, 925, 'MAELSTROM ' + game.transitionStage + '/8', 17, pulse ? paper : gold)
  } else {
    for (let i = 0; i < 3; i++) {
      lamp(cx + (i - 1) * 22, 896, 5.8, gold, i < game.rankPips)
    }
    plate(cx - 84, 910, 168, 26, ink, 7)
    strokePlate(cx - 84, 910, 168, 26, game.transitionReady ? gold : '#426682', 1.6, 7)
    print(
      cx,
      923,
      game.transitionReady && pulse ? 'SHOOT SKY-BRIDGE!' : game.rankName,
      16.5,
      game.transitionReady ? gold : coolPaper,
    )
  }

  // SHOOT AGAIN Red Drain Pilot Lamp (304, 976) & Extra Ball Star
  const saveOn = game.save > 0
  lamp(cx, 976, 21, crimsonCol, saveOn && (game.save > 3 || pulse))
  print(cx, 969, 'SHOOT', 14, saveOn ? ink : '#ffb8a2')
  print(cx, 982, 'AGAIN', 14, saveOn ? ink : '#ffb8a2')
  if (saveOn) {
    print(cx, 1012, String(Math.ceil(game.save)), 19, gold, 4)
  }
  if (game.extra) {
    star(cx + 46, 968, 15, gold, true)
    print(cx + 50, 990, 'EXTRA', 14, paper, 4)
  }

  // Dual Inlane & Outlane Bezel Lamps + Live Copper-Coil Kickback Strikers
  for (const i of [0, 1] as const) {
    const inX = inlanes[i].x
    const outX = outlanes[i].x
    const laneY = inlanes[i].y
    const kbArmed = p.kickbacks[i]
    const kbCol = i === 0 ? auroraCol : gold

    lamp(
      inX,
      laneY - 6,
      8.5,
      i === 0 ? iceCyan : fireCol,
      elapsed('inlane', i) < 300 || game.comboTime > 0,
    )
    lamp(
      outX,
      laneY - 6,
      8.5,
      game.outlaneExtraLit ? gold : crimsonCol,
      elapsed('outlane', i) < 280 || game.outlaneExtraLit || kbArmed,
    )
    if (game.outlaneExtraLit) {
      print(outX, laneY - 24, 'EXTRA', 12.5, pulse ? paper : gold, 3.4)
    }

    const kbFired = elapsed('kickback', i) < 220
    const strikerY = 966 - (kbFired ? 12 : 0)
    plate(outX - 15, strikerY, 30, 12.5, metal(outX - 15, strikerY, 15), 3)
    plate(outX - 13, strikerY + 1, 26, 5.5, kbArmed || kbFired ? kbCol : '#59291d', 2)
    if (kbArmed || kbFired) {
      glow(outX, strikerY + 4, kbFired ? 50 : 34, kbCol, kbFired ? 0.95 : 0.65)
    }
    at(outX, 886, -Math.PI / 2, () =>
      print(0, 0, i === 0 ? 'WARD' : 'BYPASS', 12.5, kbArmed ? paper : '#9cb4c7', 3),
    )
  }

  if (elapsed('sling', 0) < 150) glow(162, 932, 74, iceCyan, 0.85)
  if (elapsed('sling', 1) < 150) glow(446, 932, 74, moltenCol, 0.85)

  if (
    game.mode === 'transition' ||
    game.mode === 'victory' ||
    elapsed('jackpot') < 1000 ||
    elapsed('super') < 1200
  ) {
    const strobeCol = game.mode === 'transition' ? crimsonCol : gold
    for (let i = 0; i < 10; i++) {
      for (const rx of [10, 589]) {
        glow(rx, 96 + i * 96, 44, strobeCol, 0.36 + 0.3 * Math.sin(i - time * 0.014))
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 11. Deployable 3D Center Post, All 4 3D Flippers & Calibrated Plunger Gauge
// ---------------------------------------------------------------------------

function drawCenterPost(game: Game, postHeight: number, pulse: boolean) {
  const p = game.physics
  const { x, y, r } = centerPost
  const hit = elapsed('post', 0) < 170

  circle(x, y, r + 4, ink)
  circle(x, y, r + 2.6, brass(x, y, r + 3))
  circle(x, y, r - 0.5, '#030812')
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * tau) / 4
    circle(x + Math.cos(a) * (r + 1), y + Math.sin(a) * (r + 1), 1.2, ink)
  }

  if (postHeight <= 0.02) return

  const h = 26 * postHeight
  const warn = p.post.up && p.post.timer > 0 && p.post.timer < 3.5 && !pulse
  const ringTop = h
  const ringBase = Math.max(0, h - 10)

  circle(x + 6 * postHeight, y + 5 * postHeight, r + 3, '#01050ec0')
  barrel3D(c, x, y, r * 0.72, 0, h, chrome(x, r * 0.72), undefined, lift)
  const [, capY] = barrel3D(
    c,
    x,
    y,
    r + 0.6,
    ringBase,
    ringTop,
    gradient(
      x - r,
      0,
      x + r,
      0,
      '#612408',
      hit ? '#ffffff' : warn ? '#ff5424' : '#ffe17d',
      '#e67e17',
      '#4d1906',
    ),
    brass(x, y - h * lift, r),
    lift,
  )
  screw(x, capY, 3.8)
  glow(x, capY, hit ? 44 : 28, hit ? '#ffffff' : gold, hit ? 0.9 : 0.48)
}

function drawFlipperBat(game: Game, idx: number) {
  const f = game.physics.flippers[idx]
  if (!f) return
  const isLeft = idx === 0 || idx === 3
  const angle = Math.atan2(f.y2 - f.y, f.x2 - f.x)

  const outline = (inset: number): Point2D[] => {
    const profile: Point2D[] = []
    for (let end = 0; end <= 1; end++) {
      const cx = end ? f.x2 : f.x
      const cy = end ? f.y2 : f.y
      const rad = (end ? f.tip : f.r) - inset
      for (let j = 0; j <= 10; j++) {
        const a = angle + Math.PI * (0.5 + end + j / 10)
        profile.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)])
      }
    }
    return profile
  }

  const rubber = outline(0)
  polygon(
    rubber.map(([x, y]): Point => [x + 6.5, y + 4.5]),
    '#010510c0',
    4.5,
    '#01051058',
  )

  // 3D Extruded Rubber Band (2 -> 20 mm)
  extrude3D(
    c,
    rubber,
    2,
    20,
    isLeft ? '#15b8db' : '#ff4c24',
    isLeft
      ? ['#052b3d', '#0b5c78', '#159ec2', '#3ce8ff', '#aefaff']
      : ['#520416', '#9e0e14', '#e32516', '#ff6236', '#ffc978'],
    {
      lift,
      topStroke: isLeft ? '#7ef4ff' : '#ffa64d',
      topLineWidth: 1.2,
    },
  )

  // 3D Extruded Molded Nylon Cap (20 -> 24 mm)
  const [, capY] = project3D(f.x, f.y, 24, lift)
  const dx = Math.sin(angle) * 12
  const dy = Math.cos(angle) * 12
  extrude3D(
    c,
    outline(2),
    20,
    24,
    isLeft
      ? gradient(f.x + dx, capY - dy, f.x - dx, capY + dy, '#bfefff', '#ffffff', '#9ce6ff')
      : gradient(f.x + dx, capY - dy, f.x - dx, capY + dy, '#ffc84d', '#fffedc', '#ffba52'),
    isLeft ? ['#1c526e', '#58b4d8', '#9be8ff'] : ['#7a2b12', '#ef8626', '#ffb038'],
    { lift },
  )

  screw(f.x, capY, 4.3)
  at(f.x, capY, angle, () => {
    polygon(
      [
        [14, -2],
        [f.length * 0.72, -1],
        [f.length * 0.58, 0],
        [f.length * 0.78, 2],
        [f.length * 0.38, 2],
        [f.length * 0.46, 0],
      ],
      isLeft ? '#0b6a8a' : crimsonCol,
    )
    if (f.y > 950) {
      const mark = f.side === 1 ? 36 : 64
      const h = 5.5
      segment(mark, -h, mark, h, 6.2, ink)
      segment(mark, -h, mark, h, 3, isLeft ? auroraCol : gold)
    }
  })
}

function drawAllFlippers(game: Game) {
  for (let idx = 0; idx < game.physics.flippers.length; idx++) {
    drawFlipperBat(game, idx)
  }
}

function drawPlunger(power: number, travel: number) {
  const { x, y } = shooter
  const tip = y + R + travel - R * lift

  plate(x - 7, tip, 14, 126, chrome(x, 7), 2)
  const spring = chrome(x, 14)
  for (let i = 0; i < 9; i++) {
    const yy = tip + 13 + (i * (1228 - tip - 13)) / 9
    segment(x - 14, yy + 4, x + 14, yy, 6, ink)
    segment(x - 14, yy + 3, x + 14, yy - 1, 4, spring)
  }

  plate(x - 16, tip - 1, 32, 16, ink, 5)
  plate(
    x - 15,
    tip,
    30,
    13,
    gradient(x - 15, 0, x + 15, 0, '#0c3d42', '#64ffe0', '#18a89e', '#092e36'),
    4,
  )
  segment(x - 11, tip + 2, x + 11, tip + 2, 2, coolPaper)

  // 24-Segment Shooter Power Gauge with Calibrated CAD Contiguous Bands:
  // I = 0.93 (88-100%), C = 0.84 (81-87%), E = 0.76 (71-80%), T = 0.68 (66-70% Terrace soft plunge)
  const travelMark = (fraction: number) =>
    1042 - (fraction <= 0.6 ? 80 * fraction : 48 + 360 * (fraction - 0.6))
  for (let i = 0; i < 24; i++) {
    const py = 1042 - i * 8
    const lit = py > travelMark(power)
    plate(x - 18, py, 13.5, 5, lit ? (i > 18 ? gold : auroraCol) : '#030a16', 1.5)
  }
  const marks = [0.93, 0.84, 0.76, 0.68] as const
  for (let i = 0; i < marks.length; i++) {
    const ty = travelMark(marks[i]) + 2
    const col = i === 3 ? gold : coolPaper
    segment(x - 3, ty, x + 3, ty, 1.6, col)
    print(x + 11, ty, 'ICET'[i], 13.5, col, 3.5)
  }
}

// ---------------------------------------------------------------------------
// 12. Public Layered 3D View Factory (Strict Monotonic Z-Order via composeZOrderedScene)
// ---------------------------------------------------------------------------

export async function createView(canvas: HTMLCanvasElement) {
  const [fieldArt, obeliskArt] = ['aurora-berg-field', 'aurora-berg-obelisk'].map((name) => {
    const image = new Image()
    image.src = './' + name + '.webp'
    return image
  })
  await Promise.all([
    fieldArt.decode(),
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
    drawBaseDeckAndIslands(fieldArt)
    drawGuidesScoopsAndSlings()
    drawApron()
    drawTrackShadows()
  })
  const midRaised = layer(drawMidRaisedLayer)
  const highBridge = layer(drawHighBridgeLayer)
  const steel = createSteel(base, { width, length, lift, lightX: middle, lightY: 560 })

  let verticalScale = 1.2
  new ResizeObserver(([{ contentRect: size }]) => {
    if (size.height) verticalScale = (length * size.width) / (width * size.height)
  }).observe(canvas)
  surface(canvas, false)

  let postHeight = 0
  let lastTime = 0

  return (game: Game, time: number, power: number) => {
    const dt = lastTime > 0 ? Math.min(0.05, Math.max(0, (time - lastTime) * 0.001)) : 0.016
    lastTime = time
    clock = time

    const p = game.physics
    const pulse = Math.sin(time * 0.009) > -0.26
    const targetPost = p.post.up ? 1 : 0
    postHeight += (targetPost - postHeight) * Math.min(1, dt * 18)

    c.setTransform(1, 0, 0, 1, 0, 0)
    c.scale(canvas.width / width, canvas.height / length)
    c.lineCap = 'round'
    c.lineJoin = 'round'

    const renderSphere = (b: Ball | CaptiveBall, forgeTint = false) => {
      const [sx, sy] = project3D(b.x, b.y, b.z, lift)
      const aspect = verticalScale * (1 - (0.1 * sy) / length)
      if (forgeTint) {
        glow(sx, sy, R + 7, moltenCol, 0.24)
      }
      steel(c, b, sx, sy, aspect)
    }

    // Strict Monotonic 3D Z-Order Compositing:
    // 1. Base wood deck, sealed bays, sculpted CAD islands, steel/rubber walls, scoops, slings, apron & shadows
    // 2. Deck hardware (z = 0..44): Triad, arrows, gates, spinners, targets, Forge + captive steel, Obelisk, 7 bumpers, post, ALL 4 flippers, plunger
    // 3. Deck shadows for all live/locked balls
    // 4. Tier-0 wood-deck balls (STRICTLY BEFORE midRaised & highBridge — pass cleanly UNDER wireforms & overpasses!)
    // 5. midRaised (Prism & Vein ramps + wireforms + diverter blades) -> Tier-1 elevated balls -> midHoops
    // 6. highBridge (Sky-Bridge z = 110 mm overpass) -> Tier-2 overpass balls -> highHoops
    composeZOrderedScene<Ball>({
      drawBase: () => {
        c.drawImage(base, 0, 0, width, length)
      },
      drawDeckHardware: () => {
        drawTriadCenterpiece(game, time, pulse)
        drawShotFanAndChutes(game, time, pulse)
        drawMechanicalGatesAndSpinners(game, pulse)
        drawDropAndStandupTargets(game, pulse)
        drawForgeAndScoopActuators(game, pulse, (cb) => renderSphere(cb, true))
        drawObelisk(game, time, pulse, obeliskArt)
        drawBumperCaps(game)
        drawCenterPost(game, postHeight, pulse)
        drawAllFlippers(game)
        drawPlunger(power, p.ready ? drawLength(power) : p.plunger.travel)
      },
      balls: p.balls,
      classifyBall: (b) => {
        const onHigh = b.bridgeStage >= 1 || (b.bridgeStage === 0 && b.z >= 16)
        const onMid =
          !onHigh &&
          (b.prismStage >= 1 ||
            b.veinStage >= 1 ||
            ((b.prismStage === 0 || b.veinStage === 0) && b.z >= 16))
        return classifyBallTier(b, onMid, onHigh)
      },
      drawBallShadow: (b) => {
        drawBallShadow(c, b)
      },
      drawDeckBall: (b) => {
        renderSphere(b)
      },
      drawMidElevated: () => {
        c.drawImage(midRaised, 0, 0, width, length)
        midTrackLights(game, time, pulse)
      },
      drawMidBall: (b) => {
        const [sx, sy] = project3D(b.x, b.y, b.z, lift)
        circle(sx + 3.5, sy + 9, R + 0.8, '#010311a8')
        renderSphere(b)
      },
      drawMidHoops: () => {
        drawMidHoops()
      },
      drawHighOverpass: () => {
        c.drawImage(highBridge, 0, 0, width, length)
        highBridgeLights(game, time, pulse)
      },
      drawHighBall: (b) => {
        const [sx, sy] = project3D(b.x, b.y, b.z, lift)
        circle(sx + 4, sy + 10, R + 1, '#010311b5')
        renderSphere(b)
      },
      drawHighHoops: () => {
        drawHighHoops()
      },
    })
  }
}

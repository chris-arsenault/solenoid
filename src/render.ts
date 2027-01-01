import { createSteel } from './steel'
import { drawLength } from './plunger'
import type { Ball } from './physics'
import type { Game } from './game'
import { nextSeal, repairs } from './objective'
import type { Cue } from './events'
import {
  R,
  banks,
  core,
  dispatch,
  drops,
  inlanes,
  lanes,
  inserts,
  outlanes,
  pops,
  rack,
  shooter,
  slingCorners,
  spinner,
  walls,
  width,
  length,
} from './table'

import { ramps, blade, type Section } from './ramps'

// Fixed oblique view, with a millimetre grid shared by artwork and collision surfaces.
const lift = 0.66
const gold = '#ffb21c',
  blue = '#29eeff',
  green = '#76ff75',
  red = '#ff3119',
  paper = '#fff6d2',
  ink = '#060c17'
type Paint = string | CanvasGradient
type Point = [number, number]
const middle = core.x
const tau = 2 * Math.PI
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
function line(p: Point[], width: number, color: Paint) {
  path(p)
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}
function segment(x: number, y: number, x2: number, y2: number, width: number, color: Paint) {
  line(
    [
      [x, y],
      [x2, y2],
    ],
    width,
    color,
  )
}
function polygon(p: Point[], color: Paint, width = 0, edge: Paint = ink) {
  path(p)
  c.closePath()
  c.fillStyle = color
  c.fill()
  if (width) {
    c.lineWidth = width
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
    '#243341',
    '#e4faff',
    '#8095a5',
    '#192634',
    '#b0c6cb',
    '#465767',
  )
}
function screw(x: number, y: number, r = 6) {
  circle(x, y + 1, r + 1.5, ink)
  circle(x, y, r, metal(x, y, r))
  segment(x - r * 0.54, y + r * 0.5, x + r * 0.54, y - r * 0.5, 1.6, ink)
}
function lamp(x: number, y: number, r: number, color: string, on = true) {
  circle(x, y, r + 2, '#020810')
  circle(x, y, r + 1, metal(x, y, r))
  circle(x, y, r - 1, on ? color : ink)
  if (on) {
    glow(x, y, r * 3.4, color, 0.5)
    circle(x, y, r * 0.56, '#fff9dc')
  } else circle(x, y, r - 1, color + '45')
  circle(x - r * 0.32, y - r * 0.42, r * 0.17, '#ffffffa0')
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

// Plastics and silkscreen ---------------------------------------------------
function chevron(x: number, y: number, a: number, r: number, color: Paint) {
  at(x, y, a, () =>
    line(
      [
        [-r, r * 0.38],
        [0, -r * 0.38],
        [r, r * 0.38],
      ],
      r / 2.7,
      color,
    ),
  )
}
function coil(x: number, y: number, width: number, height: number) {
  plate(x - 3, y - 4, width + 6, height + 8, metal(x, y, width))
  plate(x - 1, y - 1, width + 2, height + 2, ink)
  const winding = gradient(
    x,
    y,
    x + width,
    y,
    '#661608',
    '#c6480b',
    '#ffae42',
    '#ffe4b6',
    '#bc420e',
    '#471107',
  )
  for (let i = 0; i < height; i += 3.5) plate(x, y + i, width, 2.9, winding)
}
function lane(x: number, y: number, h: number) {
  for (const f of [-1, 1]) {
    segment(x + f * 13, y - h, x + f * 13, y + h, 4, ink)
    segment(x + f * 13, y - h, x + f * 13, y + h, 1.2, paper)
  }
  plate(x - 12, y - h, 24, 2 * h, '#001427b5')
  plate(x - 3, y + 11, 6, 19, ink)
  segment(x, y + 13, x, y + 26, 2, metal(x, y + 18, 6))
}
function deck(plant: HTMLImageElement, storm: HTMLImageElement) {
  plate(0, 0, width, length, ink)
  // Leave the painted wood in shadow. Hardware, graphics and lamps are
  // separate layers, so even a white patch of ink stays below the steel.
  c.drawImage(storm, 0, 0, width, length)
  c.drawImage(plant, 0, 145, 576, 1050)
  plate(0, 0, width, length, '#030e20a0')
  const shade = gradient(0, 0, 0, length, '#00102433', '#020d1a88', '#03071a30', '#00091755')
  plate(0, 0, width, length, shade)
  for (const side of [0, 1]) {
    const sx = side ? 576 : 0
    at(sx, 0, 0, () => {
      if (side) c.scale(-1, 1)
      // Burgundy/blue paint and ebonite behind each steel orbit.
      const run: Point[] = [
        [83, 474],
        [41, 303],
        [41, 171],
        [47, 139],
        [61, 105],
        [87, 74],
        [126, 51],
        [180, 42],
        [288, 42],
      ]
      line(run, 44, '#00071369')
      for (let i = 0; i < 2; i++)
        line(
          run.map(([x, y]) => [x - 13 + i * 26, y - 13 + i * 26]),
          2,
          side ? '#ed953e8a' : '#4faefdbc',
        )
      for (let i = 0; i < 3; i++) {
        chevron(201 + i * 32, 42 + 1, Math.PI / 2, 9, '#fcfcdd89')
        chevron(48 + i * 11, 330 + i * 45, -0.22, 9, '#ffffff6e')
      }
      // Printed wing under the standups, with lights mounted into the side.
      polygon(
        [
          [0, 470],
          [67, 498],
          [31, 580],
          [63, 657],
          [110, 745],
          [50, 819],
          [39, 886],
          [67, 997],
          [0, 1065],
        ],
        gradient(0, 610, 115, 610, '#110f29', '#09324d', '#112041'),
        3,
        '#725345',
      )
      for (let j = 0; j < 4; j++)
        line(
          [
            [40, 770 + j * 7],
            [58, 770 + j * 7],
            [80 + j * 3, 749 + j * 7],
          ],
          4,
          j < 2 ? gold : red,
        )
      for (let i = 0; i < 6; i++) segment(9, 833 + i * 12, 28, 833 + i * 12, 6, '#020a14')
      for (const y of [68, 141, 333, 421, 509, 596, 679, 843, 940, 978])
        lamp(9, y, 5, side ? gold : blue)
    })
  }
  // The right zinger's hot plastic sits directly below the upper bat.
  polygon(
    [
      [503, 571],
      [537, 603],
      [533, 658],
      [505, 687],
      [482, 683],
    ],
    gradient(528, 585, 512, 682, '#461238', '#b91113', '#f99923'),
    3,
    ink,
  )
  bolt(510, 651, 0.9, paper)
  for (let i = 0; i < 3; i++) chevron(519, 602 + 11 * i, -0.2, 7, gold)
  // Full-length shooter channel.
  plate(
    565,
    213,
    49,
    967,
    gradient(565, 0, 614, 0, '#040a15', '#273b4d', '#121826', '#2b4254', '#030c12'),
  )
  for (let j = 0; j < 6; j++) {
    const y = 417 + j * 62
    chevron(591, y, 0, 10, j < 2 ? paper : '#7eafd0')
    chevron(591, y + 13, 0, 10, j < 2 ? gold : '#526f8a')
  }
  plate(615, 0, 11, length, metal(617, 0, 18))
  for (let i = 0; i < 11; i++) screw(620, 30 + i * 111, 4)
  for (const { x, y } of [...inlanes, ...outlanes]) lane(x, y, 50)
  for (const { x, y } of lanes) lane(x, y - 9, 31)
  // The cradle for each drop target, sockets for the locked steel.
  plate(
    188,
    324,
    58,
    135,
    gradient(185, 0, 246, 0, '#654535', '#081322', '#030916', '#081427', '#725134'),
  )
  for (const { x, y } of [...rack, dispatch]) {
    circle(x, y, 23, ink)
    circle(x, y - 2, 22, metal(x, y, 21))
    circle(x, y - 2, 19, '#240f0d')
    circle(x, y - 2, 18, gold)
    circle(x, y - 2, 16, '#010711')
    for (let i = 0; i < 8; i++)
      circle(x + 10 * Math.cos((i * tau) / 8), y + 10 * Math.sin((i * tau) / 8), 1.7, '#725044')
  }
  // Insulated collector cables and the motor housing over the Core.
  for (const i of [0, 1, 2]) {
    const path: Point[] = [
      [252 + i * 7, 342 + i * 2],
      [252 + i * 7, 367],
      [253 + i * 7, 377],
      [287, 410],
    ]
    line(path, 7, ink)
    line(path, 4, i === 0 ? red : i === 1 ? gold : blue)
    line(path, 1.2, '#fafdcba8')
  }
  polygon(
    [
      [250, 359],
      [295, 357],
      [308, 384],
      [315, 430],
      [247, 434],
    ],
    gradient(245, 400, 316, 400, '#090c1a', '#945423', '#201415', '#162334', '#526e7c', '#25110a'),
    3,
    ink,
  )
  for (const x of [256, 295]) coil(x, 370, 10, 46)
  circle(280, 382, 25, metal(280, 382, 25))
  circle(280, 382, 22, ink)
  circle(280, 382, 19, gradient(280, 360, 280, 399, paper, '#ffd76e', '#b44018'))
  for (let i = -4; i <= 4; i++) {
    at(280, 388, i * 0.24, () => segment(0, -16, 0, -20, 2, ink))
  }
  screw(256, 360, 4)
  screw(299, 360, 4)
  // Dam stenciling behind the jets.
  for (let i = 0; i < 6; i++) {
    const x = 175 + i * 44
    line(
      [
        [x, 143],
        [x + 10, 203],
        [x + 6, 302],
      ],
      5,
      '#8bdfea35',
    )
  }
  for (const { x, y, r } of pops) {
    circle(x + 3, y + 6, r + 12, '#00081d88')
    circle(x, y, r + 7, metal(x, y, r))
    circle(x, y, r + 5, '#7b1528')
    circle(x, y, r + 2, '#df4039')
    circle(x, y, r - 1, '#3f131b')
  }
}

// Join the front-facing edges of the physical footprint to a parallel rim.
// Outward normals face the cabinet lamps on the left, or fall into shade.
function extrude(foot: Point[], bottom: number, top: number, paint: Paint, sides: string[]) {
  const rim: Point[] = foot.map(([x, y]) => [x, y - top * lift])
  for (let i = 0; i < foot.length; i++) {
    const [x, y] = foot[i],
      j = (i + 1) % foot.length
    const [u, v] = foot[j]
    if (u >= x) continue
    const nx = (v - y) / Math.hypot(u - x, v - y)
    const face = sides[Math.round((1 - nx) * 0.5 * (sides.length - 1))]
    polygon([rim[i], rim[j], [u, v - bottom * lift], [x, y - bottom * lift]], face, 0.8, face)
  }
  polygon(rim, paint)
  return rim
}

function barrel(x: number, y: number, r: number, base: number, top: number, skin: Paint) {
  const h = top * lift
  c.fillStyle = skin
  c.beginPath()
  c.arc(x, y - base * lift, r, 0, Math.PI)
  c.arc(x, y - h, r, Math.PI, tau)
  c.fill()
  circle(x, y - h, r, metal(x, y - h, r))
}

function chrome(x: number, r: number) {
  return gradient(
    x - r,
    0,
    x + r,
    0,
    '#1d293a',
    '#86a3be',
    '#f3fcff',
    '#435b78',
    '#172131',
    '#7898b3',
    '#273549',
  )
}

function guides() {
  const fixed = walls.filter((w) => ['guide', 'rubber', 'sling', 'zinger'].includes(w.kind))
  for (const { x, y, x2, y2, r } of fixed) {
    segment(x + 6, y + 6, x2 + 6, y2 + 6, r * 2 + 6, '#00030973')
    segment(x + 3, y + 2, x2 + 3, y2 + 2, r * 2 + 5, '#00030bd0')
  }
  // Draw each course across the full run so joined arc segments have
  // continuous edges and reflections along the cabinet.
  const side = gradient(0, 0, width, 0, '#1e3047', '#70839a', '#2d3c55', '#64758a', '#152030')
  const rim = gradient(0, 0, width, 430, '#6e829e', '#efffff', '#6788a9', '#b6cae0', '#6689a5')
  for (let pass = 0; pass < 4; pass++)
    for (const { x, y, x2, y2, r, kind } of fixed) {
      const steel = kind === 'guide'
      const h = (steel ? 23 : 19) * lift
      if (pass === 0) {
        for (let z = 0; z < h; z += 3) segment(x, y - z, x2, y2 - z, r * 2 + 1, steel ? side : '#710719')
      } else if (pass === 1) segment(x, y - h, x2, y2 - h, r * 2 + 1, ink)
      else if (pass === 2) segment(x, y - h, x2, y2 - h, r * 2 - 1, steel ? rim : '#ef2331')
      else
        segment(
          x - 0.6,
          y - h - r * 0.43,
          x2 - 0.6,
          y2 - h - r * 0.43,
          1.5,
          steel ? '#ffffff' : '#ffc89c',
        )
    }
  for (const w of fixed) {
    if (w.kind !== 'rubber' && w.kind !== 'zinger') continue
    if (Math.hypot(w.x2 - w.x, w.y2 - w.y) < 26) continue
    for (const [x, y] of [
      [w.x, w.y],
      [w.x2, w.y2],
    ]) {
      barrel(x, y, 7, 12, 25, chrome(x, 7))
      screw(x, y - lift * 25, 5)
    }
  }
  for (const x of [204, 260, 316, 372]) for (const y of [62, 131]) screw(x, y - 14, 4.5)
  for (const x of [87, 489]) {
    screw(x, 849)
    screw(x, x === 87 ? 804 : 819)
  }
  coil(57, 917, 20, 24)
  for (let i = 0; i < 9; i++) {
    c.beginPath()
    c.arc(dispatch.x, dispatch.y - i * 2, 23, 1.1, tau - 1.1)
    c.lineWidth = i === 8 ? 3 : 7
    c.strokeStyle = i === 8 ? paper : i > 6 ? '#b79673' : chrome(dispatch.x, 23)
    c.stroke()
  }
  for (const sign of [-1, 1]) {
    const body: Point[] = slingCorners.map(([x, y]) => [sign === 1 ? x : 576 - x, y])
    if (sign < 0) body.reverse()
    const x = sign === 1 ? 136 : 440
    const rim = extrude(
      body,
      19,
      32,
      gradient(x, 800, x + sign * 36, 885, '#db1d25', '#ff8417', '#ffd45c', '#ce1911'),
      ['#4f0715', '#982019', '#ed3721'],
    )
    line([...rim, rim[0]], 2, paper)
    const inset: Point[] = rim.map(([u, v]) => [
      x + sign * 12 + (u - x - sign * 12) * 0.68,
      848 + (v - 848) * 0.68,
    ])
    polygon(inset, ink, 1.4, gold)
    bolt(x + sign * 13, 853, 0.82, gold)
    for (const [u, v] of rim) screw(u, v, 5.5)
  }
}

function caps() {
  for (const { x, y, r } of pops) {
    circle(x + 12, y + 8, r + 7, '#02030ad9')
    barrel(x, y, r + 4, 0, 7, chrome(x, r + 4))
    circle(x, y - 5, r, ink)
    barrel(x, y, r - 4, 6, 36, gradient(x - r, 0, x + r, 0, '#9a061e', '#ffab67', '#d80b1f', '#480218'))
    for (let i = -2; i <= 2; i++) {
      const dx = i * 7
      const bottom = y + Math.sqrt((r - 4) ** 2 - dx ** 2)
      segment(x + dx, bottom - 6, x + dx, bottom - 21, 2.4, '#390613bb')
      segment(x + dx - 1, bottom - 8, x + dx - 1, bottom - 20, 1, '#ffb865')
    }
    barrel(x, y, r + 4, 31, 38, chrome(x, r + 4))
    const top = y - 38 * lift
    circle(x, top, r + 3, ink)
    circle(x, top, r + 1, paper)
    const dome = c.createRadialGradient(x - 9, top - 11, 1, x, top, r)
    dome.addColorStop(0, '#fffcb8')
    dome.addColorStop(0.28, '#ff8a28')
    dome.addColorStop(0.69, '#ec1029')
    dome.addColorStop(1, '#64081b')
    circle(x, top, r - 1, dome)
    bolt(x, top, 1.08, paper)
    for (const i of [-1, 1]) screw(x + i * (r - 5), top, 3)
    c.beginPath()
    c.arc(x, top, 18, 3.5, 4.9)
    c.strokeStyle = '#fff9dabb'
    c.lineWidth = 2.4
    c.stroke()
    glow(x, top, 49, red, 0.17)
  }
}

function apron() {
  polygon(
    [
      [0, 988],
      [58, 988],
      [198, 1105],
      [378, 1105],
      [518, 988],
      [565, 988],
      [565, 1180],
      [0, 1180],
    ],
    gradient(0, 990, 0, 1180, '#2c405c', '#081120', '#23394a', '#06101e'),
    4,
    '#a3b5bd',
  )
  for (const side of [0, 1])
    at(side ? 576 : 0, 0, 0, () => {
      if (side) c.scale(-1, 1)
      for (let i = 0; i < 4; i++)
        line(
          [
            [26, 1012 + i * 13],
            [52, 1012 + i * 13],
            [155, 1104 + i * 13],
          ],
          7,
          i === 0 ? paper : i === 1 ? gold : red,
        )
      for (let i = 0; i < 7; i++) segment(23, 1096 + i * 8, 82, 1096 + i * 8, 4, ink)
      screw(18, 1164)
    })
  at(middle, 1130, 0, () => {
    c.transform(1, 0, -0.23, 1, 0, 0)
    print(0, 5, 'SOLENOID', 31, '#bf260d', 6, true)
    print(0, 0, 'SOLENOID', 31, gradient(0, -15, 0, 15, '#ffffff', '#fee984', '#ff6600'), 0, true)
  })
  print(middle, 1163, 'H I G H    V O L T A G E', 13, '#a9d2e4')
}

// Transparent lifts with a captive crown and open wireform returns. Project
// every wire and hoop from the cross sections used for contact.
function wire(p: Section, f: number, h = 0): Point {
  return [p.x + p.nx * p.w * f, p.y + p.ny * p.w * f - (p.z + h) * lift]
}
function strip(sections: Section[], f: number, h = 0) {
  return sections.map((p) => wire(p, f, h))
}
function ribbon(sections: Section[], h = 0): Point[] {
  return [...strip(sections, -0.5, h), ...strip(sections, 0.5, h).reverse()]
}
function riser(p: Section, color: string) {
  const a = wire(p, -0.5),
    b = wire(p, 0.5)
  line([a, b], 6, ink)
  line([a, b], 3, '#a5aeb8')
  for (const [x, y] of [a, b]) {
    segment(x, y, x, y - lift * 22, 6, ink)
    segment(x, y, x, y - lift * 22, 4, color)
    segment(x - 1, y, x - 1, y - lift * 22, 1.4, paper)
  }
}

// Parallel light from the back left. The shadow separates from the
// elevated run according to its height and rejoins at the entry.
function trackShadows() {
  for (const r of ramps) {
    for (const run of [r.lift, r.fork, r.return, r.upper]) {
      if (!run.length) continue
      const shadow = run.map((p) => ({ ...p, x: p.x + 0.32 * p.z, y: p.y + 0.24 * p.z, z: 0 }))
      if (run === r.lift || run === r.fork) polygon(ribbon(shadow), '#00030b99')
      for (const f of [-0.5, 0.5]) {
        const pts = strip(shadow, f)
        line(pts, 13, '#00030a45')
        line(pts, 6, '#00030a70')
      }
    }
  }
}

function trackArt() {
  for (const [side, ramp] of ramps.entries()) {
    const accent = side ? gold : blue
    const { magnet, brake } = ramp
    const liftTrack = [...ramp.lift, ...ramp.fork]
    const runs = [liftTrack, ramp.return, ramp.upper].filter((r) => r.length)
    // Mount the raised road on its outboard stringer. The posts and
    // wireform supports rise in world Z, even where the track banks.
    for (const [run, i, f] of [
      [ramp.lift, 24, side ? -0.5 : 0.5],
      [ramp.lift, 47, side ? 0.5 : -0.5],
      [ramp.return, 24, side ? 0.5 : -0.5],
      [ramp.return, 51, side ? 0.5 : -0.5],
    ] as const) {
      const p = run[i]
      const [x, y] = wire(p, f, -p.z)
      circle(x, y, 10, ink)
      screw(x, y, 8)
      barrel(x, y, 5, 0, p.z, chrome(x, 5))
      barrel(x, y, 7, p.z - 8, p.z, chrome(x, 7))
    }
    const track = side ? ['#831619', '#ff7621', '#ffcb5b'] : ['#0a3057', '#198df2', '#54fdff']
    const { x } = ramp.lift[15]
    polygon(
      ribbon(liftTrack),
      gradient(
        x - 30,
        0,
        x + 30,
        0,
        track[0] + 'cb',
        track[1] + '8f',
        track[2] + '98',
        track[1] + '9e',
        track[0] + 'cd',
      ),
      1,
      accent,
    )
    for (const f of [-0.5, 0.5]) {
      // Clear side plates below the handrail, including the curved face
      // exposed at the front of the turnaround.
      polygon([...strip(liftTrack, f), ...strip(liftTrack, f, 21).reverse()], track[1] + '69')
    }
    const bend = liftTrack.slice(29, 60)
    line(strip(bend, 0, 1), 28, gradient(0, 60, 0, 220, '#ffe4bb39', '#fff3cc11', '#07082366'))
    for (let i = 5; i < 29; i += 7) {
      const [x, y] = wire(liftTrack[i], 0)
      chevron(x, y, side ? 0.08 : -0.08, 12, '#ffffff94')
    }
    for (const t of runs) {
      for (const f of [-0.24, 0.24]) {
        line(strip(t, f), 4, '#040713df')
        line(strip(t, f, 3), 2.8, '#65819b')
        line(strip(t, f, 5), 1, '#acc6d8')
      }
      for (let i = 2; i < t.length; i += t === liftTrack ? 6 : 9)
        riser(t[i], t === liftTrack ? accent : '#b1bdc7')
      const highlights = gradient(
        0,
        50,
        6,
        800,
        '#bbd7ed',
        '#fff2d8',
        '#6586aa',
        '#c5eaff',
        '#647fa5',
        '#d9ffd4',
        '#91acd3',
      )
      for (const f of [-0.5, 0.5]) {
        const acrylic = t === liftTrack
        line(strip(t, f), acrylic ? 8 : 6, ink)
        line(strip(t, f, 4), acrylic ? 6 : 3, acrylic ? track[1] : '#adcced')
        line(strip(t, f, 18), acrylic ? 8 : 6, ink)
        line(strip(t, f, 21), acrylic ? 7 : 4.5, acrylic ? track[1] : highlights)
        line(strip(t, f, 25), 1.6, acrylic ? track[2] : '#f0fdff')
      }
    }
    // Bolted steel entry, ceramic standoffs and copper brake windings.
    const lip = ramp.lift[0]
    for (const f of [-0.5, 0.5]) {
      const foot = wire(lip, f)
      const shoulder = wire(liftTrack[4], f, 5)
      const d = Math.sign(f)
      const bracket: Point[] = [
        [shoulder[0] - d * 6, shoulder[1] - 7],
        [shoulder[0] + d * 6, shoulder[1] - 1],
        [foot[0] + d * 6, foot[1] - 5],
        [foot[0] - d, foot[1] + 4],
        [foot[0] - d * 6, foot[1] - 17],
      ]
      polygon(bracket, metal(shoulder[0], shoulder[1] + 20, 25), 3, ink)
      segment(...shoulder, foot[0], foot[1] - 18, 5, accent)
      screw(...shoulder, 4)
    }
    line([wire(lip, -0.5), wire(lip, 0.5)], 6, ink)
    line([wire(lip, -0.5, 2), wire(lip, 0.5, 2)], 3, '#f4e9ba')
    for (const i of [-0.5, 0.5]) {
      const [x, y] = wire(lip, i)
      screw(x, y - 8, 7)
      for (let k = 7; k < 58; k += 12) {
        const [x, y] = wire(liftTrack[k], i, 23)
        lamp(x, y, 4.6, accent)
      }
      const [bx, by] = wire(brake, i, 9)
      coil(bx - 4, by - 8, 8, 16)
      const [mx, my] = wire(magnet, i, 10)
      coil(mx - 4, my - 29, 8, 31)
    }
  }
}
function hoops() {
  for (const r of ramps) {
    for (const track of [r.lift, r.return, r.upper]) {
      for (let i = track === r.lift ? 16 : 6; i < track.length; i += track === r.lift ? 10 : 19) {
        const p = track[i]
        if (track === r.return && p.y > 660) continue
        const bridge: Point[] = [
          wire(p, -0.5, 22),
          wire(p, -0.41, 38),
          wire(p, 0.41, 38),
          wire(p, 0.5, 22),
        ]
        line(bridge, 4.5, '#090d19')
        line(bridge, 2.3, '#d9ecff')
      }
    }
  }
}
function trackLights(game: Game, time: number) {
  const p = game.physics
  for (const [i, r] of ramps.entries()) {
    const color = i ? gold : blue
    const active =
      elapsed('ramp', i) < 1100 ||
      game.jackpotLit('ramp', i) ||
      (game.mode === 'phase' && p.holdSide !== i)
    for (let k = 1; k < r.lift.length; k += 4) {
      if (active && (k + Math.floor(time / 18)) % 20 < 5) {
        const [x, y] = wire(r.lift[k], 0.46, 20)
        glow(x, y, 21, color, 0.87)
      }
    }
    const [x, y] = wire(r.magnet, 0, 10)
    const held = p.holdSide === i
    if (game.mode === 'phase') {
      const radius = r.poleRadius
      circle(x, y, radius + 2, ink)
      circle(x, y, radius, chrome(x, radius))
      circle(x, y, radius - 3, held ? paper : '#214366')
    }
    if (held || (game.mode === 'phase' && p.holdSide < 0)) glow(x, y, 52, blue, 0.65)
    if (held || elapsed('unhold', i) < 240) glow(x, y, 34, paper, 0.46)
    if (game.mode === 'phase') {
      for (let j = 0; j < 6; j++) lamp(x - 15 + j * 6, y + 26, 3, green, held && game.pairTime > j)
    }
    if (held) print(x, y - 42, game.pairTime.toFixed(1), 20, paper, 5)
  }
  if (p.spillEast || game.peakTime > 0) print(491, 414, p.spillEast ? '2 BALL' : 'PEAK', 19, gold, 5)
  // Trace the actual open branch from the blade to its destination.
  const upper = p.upperRoute
  const color = upper ? blue : gold
  const route = upper ? ramps[1].upper : ramps[1].return
  const points = strip(route, 0, 7)
  line(points, 17, '#030c1edb')
  line(points, 9, color + '77')
  for (let i = 2; i + 1 < route.length; i += upper ? 8 : 6) {
    const [x, y] = points[i]
    const [x2, y2] = points[i + 1]
    chevron(x, y, Math.PI - Math.atan2(x2 - x, y2 - y), 8, color)
  }
  const gate = blade(upper).map((t) => [t.x, t.y - (t.z + 16) * lift] as Point)
  line(gate, 14, ink)
  line(gate, 9, color)
  line(gate, 2, paper)
  screw(...gate[0], 8)
  plate(392, 412, 65, 26, ink, 6)
  print(424, 425, upper ? 'UPPER' : 'LOWER', 20, color)
  const [x, y] = points[points.length - 1]
  glow(x, y, 33, color, 0.65)
  chevron(x, y, Math.PI - (upper ? -0.35 : 0), 13, paper)
}

function gateArt(game: Game) {
  const p = game.physics
  for (const w of walls) {
    if (w.kind !== 'gate' && w.kind !== 'shutter') continue
    if (
      w.kind === 'shutter'
        ? p.shutterOpen
        : w.index === 0
          ? p.balls.some((b) => b.route === 'launch')
          : w.index === 1
            ? p.topSpill
            : !p.topStop
    )
      continue
    const path: Point[] = [
      [w.x, w.y - 8],
      [w.x2, w.y2 - 8],
    ]
    line(path, 8, ink)
    line(path, 5, gold)
    line(path, 1.5, paper)
    c.setLineDash([4, 9])
    line(path, 5, ink)
    c.setLineDash([])
    screw(...path[0], 4)
    screw(...path[1], 4)
  }
  // Project the rotating vane about its tilted axle. The edge becomes
  // visible when the face turns away from the player.
  const angle = Math.atan2(spinner.y2 - spinner.y1, spinner.x2 - spinner.x1)
  const cs = Math.cos(angle),
    sn = Math.sin(angle)
  const y = spinner.y - lift * 26
  at(spinner.x, y, angle, () => {
    segment(-33, 0, 33, 0, 6, ink)
    segment(-33, 0, 33, 0, 3, paper)
  })
  at(spinner.x, y, 0, () => {
    const pitch = p.spinnerAngle
    const depth = Math.cos(pitch)
    const dy = depth * cs - lift * Math.sin(pitch)
    const facing = cs * dy + sn * sn * depth
    if (Math.abs(facing) < 0.08) return
    const dir = Math.sign(facing)
    c.transform(cs, sn, -sn * depth * dir, dy * dir, 0, 0)
    plate(-23, -13, 46, 26, ink)
    plate(
      -21,
      -11,
      42,
      22,
      gradient(0, -11, 0, 11, dir > 0 ? '#ff7741' : '#4585b0', dir > 0 ? '#c31019' : '#123567'),
    )
    print(0, -1, 'SPIN', 18, paper)
  })
}

// The arrow identifies the entrance. Gold disks are separate jackpot lamps.
function arrow(x: number, y: number, a: number, text: string, color: string, on: boolean, call = on) {
  at(x, y, a, () => {
    const tip: Point[] = [
      [-18, 7],
      [0, -20],
      [18, 7],
      [9, 5],
      [8, 12],
      [-8, 12],
      [-9, 5],
    ]
    polygon(tip, ink, 7, ink)
    polygon(tip, on ? color : '#112236', 2, on ? paper : color)
    if (on && call) {
      glow(0, -2, 35, color, 0.38 + 0.29 * Math.cos(clock * 0.009))
      chevron(0, -5, 0, 7, paper)
    }
    print(0, 26, text, 21, on ? paper : '#dbe9ef', 5)
  })
}
function jackpotLamp(x: number, y: number, live: boolean) {
  lamp(x, y, 12, gold, live)
  print(x, y - 1, 'JP', 16, live ? ink : '#96743f')
}
function star(x: number, y: number, r: number) {
  polygon(
    Array.from({ length: 10 }, (_, i) => [
      x + r * (i % 2 ? 0.54 : 1) * Math.sin((tau * i) / 10),
      y - r * (i % 2 ? 0.54 : 1) * Math.cos((tau * i) / 10),
    ]),
    gold,
    3,
    ink,
  )
  glow(x, y, 2.2 * r, gold, 0.74)
}

function shotFan(game: Game, pulse: boolean, time: number) {
  const p = game.physics
  const black = game.mode === 'black'
  const live = !game.tilted && !game.gameOver
  const regular = live && game.mode === 'single' && !game.lastChance && !game.blackReady
  const charged = game.phaseReady || game.relayTime > 0
  const repair = nextSeal(game)
  const superSide = Math.max(game.superSide, game.strikeSide)
  const coreLit = game.blackReady || superSide >= 0 || (regular && p.locked === 2)
  for (let i = 0; i < 2; i++) {
    const d = i ? 1 : -1
    const orbit = game.jackpotLit('orbit', i)
    const ramp = game.jackpotLit('ramp', i)
    const alternate =
      game.mode === 'phase'
        ? i !== p.holdSide
        : repair === 'HYDRO' && (game.hydroNext === -1 || game.hydroNext === i)
    const spin = black && game.spinSide === i && game.strikeSide < 0
    const routed = i ? game.peakTime > 0 || p.spillEast : charged || repair === 'RELAY'
    const feed = repair === 'RELAY' && !game.relayTime
    arrow(
      middle + 193 * d,
      483,
      d * 0.31,
      'ORBIT',
      orbit ? gold : blue,
      live && (orbit || routed),
      orbit || (i ? p.spillEast : feed && !p.divertEast),
    )
    arrow(
      middle + 131 * d,
      486,
      d * 0.2,
      'RAMP',
      ramp || i ? gold : blue,
      live && (ramp || alternate || spin || (i === 1 && p.divertEast)),
      ramp || alternate || spin || (feed && p.divertEast),
    )
    jackpotLamp(middle + 172 * d, 534, orbit)
    jackpotLamp(middle + 108 * d, 534, ramp)
  }
  arrow(220, 486, -0.09, 'LOCK', green, p.rackOpen, repair === 'SURGE')
  arrow(354, 486, 0.09, 'JETS', blue, regular && game.charge < 8, false)
  if (p.magnet) print(middle, 549, 'FIRE  ' + p.coreTime.toFixed(1), 22, paper, 6)
  else arrow(288, 523, 0, 'CORE', coreLit ? gold : red, live && (coreLit || repair === 'GRID'))
  if (superSide >= 0) print(middle, 583, black ? 'RESTORE' : 'SUPER', 23, gold, 6)

  // A swept return, including the instantaneous feed direction for Relay.
  const dispatchGold = game.jackpotLit('dispatch')
  const scoop = dispatchGold || charged || (black && game.spinSide >= 0 && game.strikeSide < 0)
  at(87, 567, -Math.PI / 2, () => {
    chevron(0, 0, 0, 14, scoop && pulse ? paper : blue)
    if (scoop) glow(0, 0, 37, gold, 0.68)
  })
  print(148, 565, 'DISPATCH', 21, paper, 6)
  jackpotLamp(80, 600, dispatchGold)
  if (dispatchGold) print(109, 599, game.jackpots[0] ? 'R' : 'L', 19, gold, 4)
  if (!dispatchGold) {
    lamp(109, 600, 12, green, game.phaseReady)
    print(109, 599, '2', 18, game.phaseReady ? ink : '#93b892')
  }
  for (const side of [0, 1]) {
    const offset = side ? 1 : -1
    const color = side ? gold : blue
    at(middle + offset * 120, 608, -offset * 0.16, () => {
      plate(-46, -15, 92, 30, ink, 14)
      plate(-44, -13, 88, 26, color + '45', 12)
      for (let i = 0; i < 4; i++) lamp(-31.5 + i * 21, 0, 8, color, (side ? game.relay : game.hydro) > i)
      print(0, 24, side ? 'RELAY' : 'HYDRO', 18, color, 5)
    })
  }
  if (game.relayTime) {
    for (let i = 0; i < 9; i++) {
      const x = 375 - 30 * i,
        y = 566 + 10 * Math.sin(i / 3)
      chevron(x, y, -Math.PI / 2, 7, paper)
      if ((i - Math.floor(time / 55)) % 9 === 0) glow(x, y, 29, blue)
    }
  }

  for (const [i, { x, y }] of lanes.entries()) {
    lamp(x, y - 11, 15, blue, game.lanes[i])
    print(x, y - 12, 'AMP'[i], 22, game.lanes[i] ? ink : paper)
    if (i === game.skill) {
      star(x, y + 24, 14)
      print(x, 37, '75K', 23, gold, 5)
      if (pulse) glow(x, y + 24, 31, gold)
    }
  }
  for (let j = 0; j < 8; j++)
    lamp(276 + j * 14, 312 + 24 * Math.sin((Math.PI * j) / 7), 6, blue, j < game.charge)
  const shot = game.phaseReady ? 'DISPATCH' : p.spillEast ? 'R ORBIT' : ''
  const meter = game.charge === 8 ? 'STORED' : '2 BALL ' + game.charge + '/8'
  print(326, 303, shot || meter, 18, shot ? (pulse ? paper : blue) : paper, 5)
  // Two independent lock sockets stay visible across all turns.
  for (const [i, { x, y }] of rack.entries()) {
    const occupied = p.balls.some((b) => b.held === 'rack' && b.slot === i)
    lamp(x + 21, y - 3, 5, green, occupied || (p.rackOpen && pulse))
    if (!occupied) print(x, y - 3, String(i + 1), 21, p.rackOpen ? green : '#8696ab')
  }
  for (const w of drops) {
    const x = (w.x + w.x2) / 2,
      y = w.y
    const down = p.drops[w.index]
    plate(x - 9, y - 10, 18, 16, ink)
    if (!down) {
      plate(x - 10, y - 30, 20, 33, '#781522')
      plate(x - 9, y - 30, 18, 27, gradient(0, y - 30, 0, y - 3, paper, gold, '#ff752c'))
      if (regular && repair === 'SURGE' && pulse) glow(x, y - 17, 27, gold, 0.7)
      bolt(x, y - 17, 0.65, ink)
    }
    if (elapsed('drop', w.index) < 250) glow(x, y - 4, 54, gold)
  }
  if (!p.drops.every(Boolean)) print(216, 413, 'FUSES', 17, gold, 5)
}
// Calibrated sight marks from the 2.15 m/s coil, including the slight
// downhill deflection before contact. Only a real switch hit can score.
function aimSide(game: Game) {
  if (!game.physics.magnet) return -1
  const degrees = (game.physics.coreAngle * 180) / Math.PI
  const side = degrees <= -31.5 ? 0 : degrees >= 29.2 ? 1 : -1
  const target = game.calledBank
  return target === -1 || side === target ? side : -1
}
function bankLights(game: Game, pulse: boolean) {
  const p = game.physics
  const aimed = p.magnet ? game.calledBank : Math.max(game.superSide, game.strikeSide)
  const black = game.mode === 'black'
  const sight = aimSide(game)
  for (const [i, w] of banks.entries()) {
    const side = i >> 2,
      d = side ? 1 : -1
    const lit = black ? game.ground[side] : game.targets[i]
    const called = aimed === side || (black && !game.ground[side])
    const inSight = sight === side
    const x = (w.x + w.x2) / 2,
      y = (w.y + w.y2) / 2 - 5
    const angle = Math.atan2(w.y2 - w.y, w.x2 - w.x) - Math.PI / 2
    const dx = 4 * Math.cos(angle),
      dy = 4 * Math.sin(angle)
    const foot: Point[] = [
      [w.x - dx, w.y - dy],
      [w.x + dx, w.y + dy],
      [w.x2 + dx, w.y2 + dy],
      [w.x2 - dx, w.y2 - dy],
    ]
    const rim = extrude(foot, 1, 25, called ? gold : '#ff5431', ['#610a17', '#96131e', '#fc5e35'])
    line([rim[0], rim[3]], 2, paper)
    at(x, y, angle, () => {
      const depth = side ? 44 : 32
      c.scale(-d, 1)
      line(
        [
          [12, -5],
          [depth, 0],
          [12, 5],
        ],
        2,
        called ? gold : '#bf7866',
      )
      lamp(depth, 0, 10, called ? gold : green, lit || inSight || (called && pulse))
      if (side) c.scale(-1, 1)
      print(-d * depth, -1, 'GRID'[i % 4], 16, lit || inSight || (called && pulse) ? ink : paper)
    })
    if (elapsed('bank', i) < 170 || inSight) glow(x, y, 44, inSight ? gold : red, 0.7)
  }
  for (const i of [0, 1]) {
    const x = middle + (i ? 1 : -1) * 102
    const on = black ? game.ground[i] : game.transformers[i]
    lamp(x, 745, 16, green, on)
    bolt(x, 745, 0.75, on ? ink : paper)
    if (aimed === i && pulse) glow(x, 745, 46, gold)
  }
}
function turret(game: Game, time: number, ring: HTMLImageElement) {
  const { x, y, r } = core
  const p = game.physics
  const captured = p.magnet
  const active = captured || elapsed('fire') < 155
  const angle = p.coreAngle
  at(280, 388, angle, () => segment(0, 0, 0, -17, 3, ink))
  screw(280, 388, 4)

  at(x, y - 8, 0, () => {
    circle(2, 11, r + 4, '#000811bd')
    circle(0, 6, r + 3, metal(0, 0, r))
    circle(0, 0, r + 3, ink)
    c.save()
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.clip()
    c.drawImage(ring, -r - 2, -r - 2, r * 2 + 4, r * 2 + 4)
    c.restore()
    if (active) {
      glow(0, 0, 56, blue, 0.5)
      for (let j = 0; j < 4; j++) {
        const a = time * 0.006 + (j * tau) / 4
        circle(19 * Math.cos(a), 19 * Math.sin(a), 3, paper)
      }
    } else {
      bolt(0, 0, 1, gold)
      at(0, 0, -angle, () => chevron(0, 29, Math.PI, 6, paper))
    }
    at(0, 0, -angle, () => {
      if (!active) return
      segment(0, 23, 0, 55, 18, ink)
      segment(0, 23, 0, 55, 14, metal(0, 30, 11))
      coil(-9, 28, 18, 17)
      plate(-11, 48, 22, 7, paper)
      const sight = aimSide(game) >= 0
      c.setLineDash([9, 10])
      c.beginPath()
      c.moveTo(0, 60)
      c.quadraticCurveTo(0, 180, -Math.sin(angle) * 12, 300)
      c.lineWidth = 5
      c.strokeStyle = ink
      c.stroke()
      c.lineWidth = 3
      c.strokeStyle = sight ? paper : gold
      c.stroke()
      glow(0, 56, 32, sight ? green : red)
    })
  })
}

// Permanent screen print between the Grid inserts. A lit number marks the
// current step, while a steady green lamp records a completed step.
const steps = ['4 SEALS · ANY ORDER', 'SHOOT CORE', 'RESTORE POWER']
function instructions(game: Game, pulse: boolean) {
  const done =
    game.mode === 'victory' ? 3 : game.mode === 'black' ? 2 : game.seals.every(Boolean) ? 1 : 0
  // If the fourth seal was earned in multiball, the Core must wait.
  const ready = (done !== 1 || game.blackReady) && !game.tilted && !game.gameOver
  steps.forEach((step, i) => {
    const current = i === done && ready
    const lit = current || i < done
    const y = 722 + i * 29
    const color = current ? gold : i < done ? green : '#bdc9d2'
    lamp(middle - 66, y, 12, color, lit)
    print(middle - 66, y - 1, String(i + 1), 21, lit ? ink : paper)
    print(middle + 19, y - 1, step, i === 0 ? 18 : 22, current && pulse ? paper : color, 6)
  })
}

function progress(game: Game, time: number, pulse: boolean) {
  const p = game.physics
  const repair = nextSeal(game)
  const final = game.mode === 'black'
  for (let i = 0; i < 4; i++) {
    const { x, y, rx, ry } = inserts[i]
    const color = [blue, gold, green, red][i]
    const on = game.seals[i]
    at(x, y, -(i - 1.5) * 0.18, () => {
      // Die-cut inserts with metal edging and raised candy-colored facets.
      const shape: Point[] = [
        [-rx, -11],
        [-rx + 9, -ry],
        [rx - 9, -ry],
        [rx, -11],
        [rx - 2, 14],
        [0, ry],
        [2 - rx, 14],
      ]
      polygon(shape, ink, 8, ink)
      polygon(
        shape,
        on ? color : gradient(0, -24, 0, 26, '#586575', '#081525', '#0d152a'),
        3,
        metal(0, 0, 19),
      )
      const call = repair === repairs[i] && pulse
      polygon(shape, on ? '#ffffff30' : color + '24', call ? 4 : 1.5, call ? paper : color)
      if (on) glow(0, 0, 56, color, 0.45)
      print(0, -1, repairs[i], 19, on ? ink : paper, on ? 0 : 3)
      line(
        [
          [-14, 12],
          [0, 15],
          [14, 12],
        ],
        3,
        color,
      )
    })
  }
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1
    const x = middle + side * 80
    if (game.blackReady)
      for (let j = 0; j < 6; j++)
        glow(
          x - side * j * 12,
          792 - j * 42,
          28,
          gold,
          (6 - j + Math.floor(time / 80)) % 6 === 0 ? 0.95 : 0.22,
        )
  }
  instructions(game, pulse)
  const start = game.blackReady || final
  plate(217, 876, 142, 34, ink, 10)
  plate(220, 879, 136, 28, start && pulse ? gold : '#3b1a2f', 8)
  print(middle, 893, 'BLACK START', 21, start && pulse ? ink : start ? paper : '#e49e79')
  // Pilot at the mouth of the drain. A banked reserve survives the timer.
  lamp(middle, 965, 23, red, game.save > 0)
  print(middle, 957, 'SHOOT', 15, game.save > 0 ? ink : '#ffbb96')
  print(middle, 971, 'AGAIN', 15, game.save > 0 ? ink : '#ffbb96')
  if (game.save > 0) print(middle, 1005, String(Math.ceil(game.save)), 20, gold, 4)
  if (game.extra) {
    star(333, 953, 18)
    print(346, 976, 'RESERVE', 15, paper, 4)
  }
  for (const [i, { x, y }] of inlanes.entries()) {
    const ox = outlanes[i].x
    lamp(
      x,
      y - 4,
      9,
      blue,
      elapsed('inlane', i) < 300 || (game.comboTime > 0 && game.hydroNext === 1 - i),
    )
    lamp(ox, y - 4, 9, red, elapsed('outlane', i) < 270 || game.save > 0 || (i === 0 && p.kickback))
  }
  plate(48, 905, 34, 15, metal(48, 905, 15))
  plate(50, 905, 30, 6, p.kickback ? gold : '#983416')
  if (p.kickback) glow(65, 908, 43, gold, 0.7)
  at(66, 839, -Math.PI / 2, () => print(0, 0, 'RETURN', 16, p.kickback ? paper : '#ef8765', 4))
  for (const [i, pop] of pops.entries())
    if (elapsed('pop', i) < 150) glow(pop.x, pop.y - 38 * lift, 68, gold)
  for (let i = 0; i < 2; i++) if (elapsed('sling', i) < 150) glow(i ? 425 : 151, 852, 78, red)
  if (elapsed('zinger') < 200) glow(523, 649, 67, gold)
  if (game.mode === 'surge' || game.mode === 'victory' || elapsed('jackpot') < 1050) {
    for (let i = 0; i < 10; i++)
      for (const x of [10, 553])
        glow(
          x,
          100 + i * 93,
          50,
          game.mode === 'surge' ? red : gold,
          0.45 + 0.35 * Math.sin(i - time * 0.013),
        )
  }
}
function flippers(game: Game) {
  for (const f of game.physics.flippers) {
    const angle = Math.atan2(f.y2 - f.y, f.x2 - f.x)
    // The radii and both centres come from the moving contact body. Its
    // rubber band and raised nylon cap share the same world vertical.
    const outline = (inset: number) => {
      const profile: Point[] = []
      for (let end = 0; end <= 1; end++) {
        const x = end ? f.x2 : f.x,
          y = end ? f.y2 : f.y,
          r = (end ? f.tip : f.r) - inset
        for (let j = 0; j <= 10; j++) {
          const a = angle + Math.PI * (0.5 + end + j / 10)
          profile.push([x + r * Math.cos(a), y + r * Math.sin(a)])
        }
      }
      return profile
    }
    const rubber = outline(0)
    polygon(
      rubber.map(([x, y]) => [x + 7, y + 5]),
      '#010510c4',
      5,
      '#01051060',
    )
    const rim = extrude(rubber, 2, 20, '#ff4724', [
      '#510116',
      '#9e0a14',
      '#e42016',
      '#ff5d35',
      '#ffc774',
    ])
    line([...rim, rim[0]], 1.3, '#ffa24a')
    const y = f.y - 24 * lift
    const dx = Math.sin(angle) * 12,
      dy = Math.cos(angle) * 12
    extrude(
      outline(2),
      20,
      24,
      gradient(f.x + dx, y - dy, f.x - dx, y + dy, '#ffc648', '#fffedc', '#ffda69'),
      ['#7a2911', '#ef8525', '#ffad35'],
    )
    screw(f.x, y, 4.6)
    at(f.x, y, angle, () => {
      polygon(
        [
          [15, -2],
          [58, -1],
          [47, 0],
          [63, 2],
          [31, 2],
          [37, 0],
        ],
        red,
      )
      // The amber band marks a right-ramp reflip from a settled cradle.
      if (f.y > 900) {
        const mark = f.side === 1 ? 67 : 34
        const h = f.side === 1 ? 5 : 6
        segment(mark, -h, mark, h, 7, ink)
        segment(mark, -h, mark, h, 3.5, gold)
      }
    })
  }
}

function plunger(power: number, travel: number) {
  const { x, y } = shooter
  const tip = y + R + travel - R * lift
  plate(x - 7, tip, 14, 125, chrome(x, 7))
  const spring = chrome(x, 14)
  for (let i = 0; i < 9; i++) {
    const yy = tip + 13 + (i * (1171 - tip - 13)) / 9
    segment(x - 14, yy + 4, x + 14, yy, 6, ink)
    segment(x - 14, yy + 3, x + 14, yy - 1, 4, spring)
  }
  plate(x - 16, tip - 1, 32, 16, ink, 5)
  plate(
    x - 15,
    tip,
    30,
    13,
    gradient(x - 15, 0, x + 15, 0, '#761125', '#ff9f68', '#fe2e18', '#840921'),
    4,
  )
  segment(x - 11, tip + 2, x + 11, tip + 2, 2, paper)
  // Give the useful end of the stroke most of the dial. The first
  // quarter covers the weak draws that roll back to the spring.
  const travelMark = (fraction: number) =>
    990 - (fraction <= 0.6 ? 80 * fraction : 48 + 360 * (fraction - 0.6))
  for (let i = 0; i < 24; i++) {
    const y = 990 - i * 8
    plate(x - 15, y, 14, 5, y > travelMark(power) ? gold : '#030917')
  }
  for (const [i, at] of [0.98, 0.88, 0.78].entries())
    print(x + 10, travelMark(at) + 2, 'AMP'[i], 17, paper, 4)
}

export async function createView(canvas: HTMLCanvasElement) {
  const [plant, storm, inductor] = ['powerhouse', 'field', 'inductor'].map((name) => {
    const image = new Image()
    image.src = './' + name + '.webp'
    return image
  })
  await Promise.all([
    plant.decode(),
    storm.decode(),
    inductor.decode(),
    document.fonts.load('700 22px "Barlow Condensed"'),
    document.fonts.load('900 22px Orbitron'),
  ])
  function surface(sheet: HTMLCanvasElement, alpha = true) {
    c = sheet.getContext('2d', { alpha })!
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
    deck(plant, storm)
    guides()
    caps()
    apron()
    trackShadows()
  })
  const raised = layer(trackArt)
  const steel = createSteel(base, lift)
  // Keep the ball round across aspect ratios despite the foreshortened table.
  let verticalScale = 1.2
  new ResizeObserver(([{ contentRect: size }]) => {
    if (size.height) verticalScale = (length * size.width) / (width * size.height)
  }).observe(canvas)
  surface(canvas, false)
  return (game: Game, time: number, power: number) => {
    clock = time
    const p = game.physics
    const pulse = Math.sin(time * 0.009) > -0.28
    c.drawImage(base, 0, 0, width, length)
    if (game.mode === 'black') {
      if (!game.ground[0]) plate(0, 0, middle, length, '#02061898')
      if (!game.ground[1]) plate(middle, 0, width - middle, length, '#02061898')
      if (game.strikeSide < 0) plate(0, 0, width, 470, '#02061872')
    }
    progress(game, time, pulse)
    gateArt(game)
    shotFan(game, pulse, time)
    bankLights(game, pulse)
    turret(game, time, inductor)
    flippers(game)
    plunger(power, p.ready ? drawLength(power) : p.plunger.travel)
    // The pitched glass tapers the back of the cabinet by 10%. Correct
    // the local aspect of the projected sphere along the length of the deck.
    const drawBall = (b: Ball, under: boolean) => {
      const y = b.y - lift * b.z
      const aspect = verticalScale * (1 - (0.1 * y) / length)
      steel(c, b, b.x, y, aspect)
      // Fade only the wire and clear plastic directly over the ball.
      // This keeps the direction of travel visible under a crossing.
      if (under && y < 820 && (b.x < 200 || b.x > 380)) {
        c.save()
        c.beginPath()
        c.ellipse(b.x, y, R + 2, (R + 2) * aspect, 0, 0, tau)
        c.clip()
        c.globalAlpha = 0.26
        c.drawImage(raised, 0, 0, width, length)
        c.restore()
      }
    }
    const high = (b: Ball) => b.z >= 32.5 || b.lift !== undefined
    for (const b of p.balls) {
      const h = Math.max(0, b.z - R)
      const x = b.x + b.z * 0.32,
        y = b.y + b.z * 0.24
      const r = R + h * 0.18
      const shade = c.createRadialGradient(x, y, 0, x, y, r + 3)
      shade.addColorStop(0, '#00030af0')
      shade.addColorStop(Math.max(0.08, 0.68 - h / 120), '#00030aca')
      shade.addColorStop(1, '#00030a00')
      circle(x, y, r + 3, shade)
    }
    c.drawImage(raised, 0, 0, width, length)
    trackLights(game, time)
    for (const b of p.balls) if (!high(b)) drawBall(b, true)
    for (const b of p.balls) {
      if (!high(b)) continue
      circle(b.x + 4, b.y - lift * b.z + 10, R + 1, '#010311b5')
      drawBall(b, false)
    }
    hoops()
  }
}

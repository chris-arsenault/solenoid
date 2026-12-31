import type { Game } from './game'
import type { Cue } from './events'
import { R, core, inlanes, lanes, outlanes, pops, ramp, shooter, spinner, walls } from './table'

// Fixed oblique view, with a millimetre grid shared by artwork and collision surfaces.
const lift = 0.42
const gold = '#ffb21c',
  blue = '#29eeff',
  red = '#ff3119',
  paper = '#fff6d2',
  ink = '#060c17'
type Paint = string | CanvasGradient
type Point = [number, number]
const tau = 2 * Math.PI
const flashes = new Map<string, number>()
export function flash(cue: Cue, index = 0) {
  flashes.set(cue + index, performance.now())
}
function elapsed(cue: Cue, index = 0) {
  return performance.now() - (flashes.get(cue + index) ?? -10000)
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
  line(
    [
      [x - r * 0.54, y + r * 0.5],
      [x + r * 0.54, y - r * 0.5],
    ],
    1.6,
    ink,
  )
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
function sling(side: number) {
  const front = walls.find((w) => w.kind === 'sling' && w.index === side)!
  const back = walls.find((w) => w.kind === 'rubber' && w.x === front.x2 && w.y === front.y2)!
  const corners: Point[] = [
    [front.x, front.y - 6],
    [front.x2, front.y2 - 6],
    [back.x2, back.y2 - 6],
  ]
  const x = (front.x + front.x2 + back.x2) / 3,
    y = (front.y + front.y2 + back.y2) / 3 - 6
  polygon(corners, gradient(front.x, y, front.x2, y, '#820b15', '#ff4610', '#ffbd33'), 4, paper)
  polygon(
    corners.map(([a, b]) => [x + 0.6 * (a - x), y + 0.6 * (b - y)]),
    '#291625',
    2,
    gold,
  )
  bolt(x, y + 10, 0.86, gold)
  for (const [a, b] of corners) screw(a, b, 6)
}
function guides() {
  // A dark side, polished rounded crown, and a narrow specular line.
  for (const layer of [0, 1, 2, 3, 4])
    for (const w of walls) {
      if (w.kind === 'fuse') continue
      const { x, y, x2, y2, r } = w
      const steel = w.kind === 'guide' || w.kind === 'gate'
      const offsets = [3, -1, -6, -7, -8]
      const p: Point[] = [
        [x, y + offsets[layer]],
        [x2, y2 + offsets[layer]],
      ]
      line(
        p,
        [2 * r + 5, 2 * r + 2, 2 * r, r * 1.45, 1.7][layer],
        [
          '#00091299',
          '#0b151f',
          steel ? '#52667d' : '#610e21',
          steel ? '#9bb2c5' : '#ef3132',
          steel ? '#f1feff' : '#ffb38a',
        ][layer],
      )
    }
  for (const w of walls)
    if (w.kind === 'rubber' || w.kind === 'zinger') {
      screw(w.x, w.y - 7)
      screw(w.x2, w.y2 - 7)
    }
  for (const x of [147, 205, 263, 321]) for (const y of [86, 155]) screw(x, y, 4.5)
  sling(0)
  sling(1)
}
function deck(image: HTMLImageElement) {
  plate(0, 0, 560, 1120, ink)
  c.drawImage(image, 3, 0, 510, 1110)
  plate(
    0,
    0,
    560,
    1120,
    gradient(0, 0, 0, 1120, '#00040d9e', '#00123220', '#01051524', '#00122208', '#020510ab'),
  )
  // Switch lanes and their striped guides
  for (const { x, y } of [...lanes, ...inlanes, ...outlanes]) {
    line(
      [
        [x, y - 38],
        [x, y + 34],
      ],
      26,
      '#081b34a8',
    )
    for (const side of [-1, 1])
      line(
        [
          [x + side * 13, y - 44],
          [x + side * 13, y + 36],
        ],
        1.5,
        '#ecdbad',
      )
    line(
      [
        [x, y + 14],
        [x, y + 31],
      ],
      4,
      ink,
    )
    line(
      [
        [x, y + 14],
        [x, y + 27],
      ],
      1.5,
      '#d7e4f1',
    )
  }
  for (const [x, y, a] of [
    [46, 261, 0],
    [46, 314, 0],
    [52, 367, -0.1],
  ]) {
    at(x, y, a, () =>
      line(
        [
          [-12, 5],
          [0, -6],
          [12, 5],
        ],
        5,
        '#93ddff88',
      ),
    )
  }
  plate(498, 180, 52, 904, gradient(498, 0, 549, 0, '#000', '#1c2e41', '#324051', '#0a1420', '#000'))
  for (let i = 0; i < 11; i++)
    line(
      [
        [515, 289 + i * 59],
        [524, 277 + i * 59],
        [533, 289 + i * 59],
      ],
      4,
      i < 3 ? paper : '#6793b1',
    )
  // Printed score values and inset sockets around the bumper nest.
  for (const [i, pop] of pops.entries()) {
    const x = pop.x + (i === 2 ? 0 : -2),
      y = pop.y + 45
    print(x, y, '1500', 16, '#fad980', 4)
  }
  for (const x of [7, 554])
    plate(x - 6, 0, 12, 1120, gradient(x - 6, 0, x + 6, 0, '#162022', '#718399', '#0c1521'))
  // The kicker sits at deck height below the raised return.
  polygon(
    [
      [489, 545],
      [437, 637],
      [478, 681],
      [491, 681],
    ],
    '#720d13',
    3,
    gold,
  )
  bolt(475, 630, 1.2, gold)
  guides()
  for (const y of [100, 202, 304, 406, 508, 610, 712, 814, 916]) {
    lamp(8, y, 5, blue)
    lamp(554, y, 5, blue)
  }
  const { x, y } = core
  for (let r = 47; r > 33; r -= 4) {
    circle(x, y, r, gradient(x - r, y, x + r, y, '#682616', '#ffc848', '#9e341c', '#ffa128', '#4d1406'))
    circle(x, y, r - 2, '#330f09')
  }
  circle(x, y, 34, metal(x, y, 35))
  circle(x, y, 29, ink)
  circle(x, y, 26, '#152b42')
  circle(x, y, 22, '#020713')
  bolt(x, y, 1.1, gold)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    screw(x + 40 * Math.cos(a), y + 40 * Math.sin(a), 4)
  }
  // bottom apron and plunger channel
  polygon(
    [
      [8, 938],
      [63, 944],
      [162, 1031],
      [354, 1031],
      [447, 944],
      [498, 936],
      [498, 1120],
      [8, 1120],
    ],
    gradient(0, 946, 0, 1118, '#3b5371', '#07182a', '#15263b', '#031021'),
    4,
    '#9baabd',
  )
  for (const side of [0, 1])
    at(side ? 514 : 0, 0, 0, () => {
      if (side) c.scale(-1, 1)
      for (let i = 0; i < 4; i++)
        line(
          [
            [25, 966 + i * 13],
            [52, 966 + i * 13],
            [146, 1051 + i * 13],
          ],
          6,
          i === 0 ? paper : i === 1 ? gold : red,
        )
      for (let i = 0; i < 7; i++)
        line(
          [
            [29, 1046 + i * 7],
            [83, 1046 + i * 7],
          ],
          4,
          ink,
        )
      screw(25, 1102)
      screw(489, 1102)
    })
  at(257, 1066, 0, () => {
    c.transform(1, 0, -0.23, 1, 0, 0)
    print(0, 4, 'SOLENOID', 32, '#c62a0d', 6, true)
    print(0, 0, 'SOLENOID', 32, gradient(0, -15, 0, 15, '#ffffff', '#ffe983', '#ff6600'), 0, true)
  })
  print(257, 1098, 'H I G H   V O L T A G E', 14, '#a2cada')
}
function rampArt() {
  const edge = (f: number, h = 0): Point[] =>
    ramp.map((p) => [p.x + p.nx * p.w * f, p.y + p.ny * p.w * f - (p.z + h) * lift])
  polygon([...edge(-0.55, -36), ...edge(0.55, -36).reverse()], '#02071191')
  // Amber-tinted plastic rise, with a clear elevated wireform on the return.
  polygon(
    [...edge(-0.5).slice(0, 53), ...edge(0.5).slice(0, 53).reverse()],
    gradient(352, 0, 481, 0, '#d6441680', '#ffaa3277', '#70160b90', '#ff600bb9', '#ffb23361'),
    2,
    '#ff944f',
  )
  for (const f of [-0.24, 0.24]) {
    line(edge(f), 5, '#141c24')
    line(edge(f, 4), 2.5, '#d9e7f1')
  }
  for (let i = 2; i < ramp.length; i += 5) {
    const p = ramp[i]
    line(
      [
        [p.x - (p.nx * p.w) / 2, p.y - (p.ny * p.w) / 2 - p.z * lift],
        [p.x + (p.nx * p.w) / 2, p.y + (p.ny * p.w) / 2 - p.z * lift],
      ],
      3,
      '#7a828a',
    )
    for (const f of [-0.5, 0.5]) {
      const x = p.x + p.nx * p.w * f,
        y = p.y + p.ny * p.w * f - p.z * lift
      line(
        [
          [x, y],
          [x, y - 11],
        ],
        4,
        '#ffb349',
      )
    }
  }
  for (const f of [-0.5, 0.5]) {
    line(edge(f), 7, '#372014')
    line(edge(f, 8), 6, '#c23e0a')
    line(edge(f, 19), 7, '#4d2208')
    line(edge(f, 22), 5, gradient(355, 150, 455, 700, '#ffc534', '#ec4812', '#ff873c', '#f3440a'))
    line(edge(f, 26), 2, '#fffabf')
    for (let i = 2; i < ramp.length; i += 10) {
      const [x, y] = edge(f, 22)[i]
      lamp(x, y, 4.6, gold)
    }
  }
}
function popCaps() {
  for (const { x, y, r } of pops) {
    circle(x, y + 4, r + 6, '#0009')
    circle(x, y, r + 6, metal(x, y, r))
    circle(x, y, r + 3, '#a7bbce')
    circle(x, y - 5, r + 1, '#620411')
    circle(x, y - 12, r + 3, metal(x, y - 12, r))
    circle(
      x,
      y - 12,
      r,
      gradient(x, y - r - 12, x, y + r - 12, '#ffb552', '#ff3422', '#930923', '#e84125'),
    )
    circle(x, y - 12, r - 4, paper)
    circle(x, y - 12, r - 6, '#dd1917')
    circle(x, y - 12, r - 10, gradient(x, y - 30, x, y + 6, '#ffb842', '#ff301c', '#8b0015'))
    bolt(x, y - 12, 1.05, paper)
    for (const i of [-1, 1]) screw(x + i * 21, y - 12, 3.5)
    glow(x, y - 14, 49, red, 0.2)
  }
}
function arrow(x: number, y: number, angle: number, text: string, on: boolean, color: string) {
  at(x, y, angle, () => {
    const shape: Point[] = [
      [-20, -3],
      [0, -35],
      [20, -3],
      [10, -6],
      [10, 8],
      [-10, 8],
      [-10, -6],
    ]
    polygon(shape, ink, 6, ink)
    polygon(shape, on ? color : '#18283c', 2, on ? paper : color)
    if (on) {
      glow(0, -12, 43, color, 0.67)
      polygon(
        [
          [-7, -10],
          [0, -24],
          [7, -10],
        ],
        paper,
      )
    }
    print(0, 23, text, 23, on ? paper : '#d9e4eb', 5)
  })
}
function targets(game: Game, time: number) {
  const p = game.physics
  const pulse = Math.sin(time * 0.012) > 0.05
  const jackpot = game.stage === 'surge' ? game.jackpot : null
  const magnet =
    game.stage === 'lock' || game.stage === 'core' || jackpot === 'core' || game.charge === 10
  arrow(269, 509, 0, 'CORE', magnet, blue)
  arrow(
    367,
    593,
    0.23,
    'RAMP',
    game.stage === 'ramp' || jackpot === 'ramp' || game.comboShot === 'ramp',
    gold,
  )
  arrow(84, 569, -0.22, 'ORBIT', jackpot === 'orbit' || game.comboShot === 'orbit', blue)
  for (const w of walls)
    if (w.kind === 'fuse') {
      const down = p.fuses[w.index]
      at((w.x + w.x2) / 2, (w.y + w.y2) / 2, Math.atan2(w.y2 - w.y, w.x2 - w.x), () => {
        plate(-15, -9, 30, 18, ink)
        if (!down) {
          plate(-15, -27, 30, 29, '#91161a')
          plate(-14, -28, 28, 25, gradient(0, -28, 0, -5, paper, '#ffbd38', '#ff7f1c'))
          print(0, -16, 'FUSE'[w.index], 23, ink)
        }
        lamp(0, 25, 9, down ? blue : gold, down || pulse || game.stage === 'fuses')
        if (elapsed('fuse', w.index) < 210) glow(0, 0, 64, gold)
      })
    }
  at(143, 522, 0.44, () =>
    print(
      0,
      0,
      jackpot ? '+25K' : game.stage === 'fuses' ? 'FUSES' : 'ONLINE',
      23,
      game.stage === 'fuses' ? gold : blue,
      5,
    ),
  )
  if (game.skill >= 0) {
    const { x, y } = lanes[game.skill]
    print(x, y + 49, '75K', 19, gold, 4)
  }
  for (const [i, lane] of lanes.entries()) {
    const skill = i === game.skill
    lamp(lane.x, lane.y - 12, 15, skill ? gold : blue, skill ? pulse : game.lanes[i])
    print(lane.x, lane.y - 12, 'AMP'[i], 21, (skill ? pulse : game.lanes[i]) ? ink : paper)
  }
  for (const [i, pos] of inlanes.entries()) {
    lamp(pos.x, pos.y - 3, 9, blue, elapsed('inlane', i) < 350 || game.comboTime > 0)
    lamp(outlanes[i].x, pos.y - 3, 9, red, elapsed('outlane', i) < 250 || game.save > 0)
  }
  for (let i = 0; i < 3; i++) if (elapsed('pop', i) < 155) glow(pops[i].x, pops[i].y - 10, 75, gold, 1)
  for (let i = 0; i < 2; i++) if (elapsed('sling', i) < 145) glow(i ? 382 : 132, 837, 98, red)
  if (elapsed('zinger') < 220) glow(458, 585, 88, gold)
  const spin = elapsed('spinner')
  at(spinner.x, spinner.y - 9, -0.26, () => {
    line(
      [
        [-31, 0],
        [28, 0],
      ],
      4,
      paper,
    )
    c.scale(1, spin < 750 ? Math.cos(spin * 0.041) : 1)
    plate(-21, -10, 42, 20, '#de1f0d')
    print(0, 0, 'SPIN', 17, paper)
  })
  if (jackpot || game.power > 0 || elapsed('jackpot') < 1200) {
    for (let i = 0; i < 9; i++) {
      const intensity = 0.42 + 0.34 * Math.cos(i - time * 0.01)
      for (const x of [8, 554]) glow(x, 100 + i * 102, 60, jackpot ? red : gold, intensity)
    }
  }
  for (let i = 0; i < 10; i++) {
    const angle = (i - 4.5) * 0.231
    lamp(257 + 125 * Math.sin(angle), 697 + 122 * Math.cos(angle), 9, gold, i < game.charge)
  }
  print(
    257,
    849,
    game.power > 0 ? '2X  ' + Math.ceil(game.power) + 's' : 'CHARGE',
    21,
    game.power > 0 ? gold : paper,
    5,
  )
  if (game.save > 0 || game.extra || game.comboShot || jackpot) {
    const label = jackpot
      ? game.pot / 1000 + 'K'
      : game.save > 0
        ? 'SAVE ' + Math.ceil(game.save)
        : game.comboShot
          ? 'COMBO ' + Math.ceil(game.comboTime)
          : 'EXTRA'
    print(257, 889, label, 23, gold, 6)
  }
  if (game.stage === 'ramp' || game.stage === 'core') {
    print(267, 553, 'LOCK 1', 18, gold, 4)
  }
  if (magnet || p.magnet) {
    glow(core.x, core.y, 78, blue, p.magnet ? 0.9 : 0.3)
    for (let i = 0; i < 6; i++)
      circle(
        core.x + 32 * Math.cos((i * tau) / 6 + time * 0.004),
        core.y + 32 * Math.sin((i * tau) / 6 + time * 0.004),
        3,
        blue,
      )
  }
}
function flippers(game: Game) {
  for (const f of game.physics.flippers) {
    at(f.x, f.y - 6, 0, () => {
      c.scale(f.side, 1)
      c.rotate(f.angle)
      const L = Math.hypot(f.x - f.x2, f.y - f.y2)
      function bat(d: number, paint: Paint) {
        const a = f.r - d,
          b = f.tip - d
        circle(0, 0, a, paint)
        circle(L, 0, b, paint)
        polygon(
          [
            [0, -a],
            [L, -b],
            [L, b],
            [0, a],
          ],
          paint,
        )
      }
      c.save()
      c.translate(0, 9)
      bat(-3, '#030914aa')
      c.restore()
      c.save()
      c.translate(0, 5)
      bat(-1, '#76140b')
      c.restore()
      bat(-1, '#f02e0e')
      bat(2, gradient(0, -10, 0, 10, '#ffc038', '#ffffe0', '#fff0ba'))
      screw(0, 0, 5)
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
    })
  }
}
function plunger(power: number) {
  const { x, y } = shooter
  const tip = y + 12 + power * 59
  plate(x - 7, tip, 14, 116, metal(x, tip, 10))
  for (let i = 0; i < 9; i++) {
    const yy = tip + 13 + (i * (1100 - tip - 13)) / 9
    line(
      [
        [x - 14, yy + 4],
        [x + 14, yy],
      ],
      5,
      '#152334',
    )
    line(
      [
        [x - 14, yy + 3],
        [x + 14, yy - 1],
      ],
      2,
      '#d2e6ed',
    )
  }
  plate(x - 16, tip - 4, 32, 14, '#bd2214')
  plate(x - 15, tip - 5, 30, 5, '#ff7959')
  for (let i = 0; i < 8; i++) plate(x - 10, y - 66 - i * 20, 20, 9, i < power * 8 ? gold : '#060d14')
}
function ball(x: number, y: number, z: number) {
  at(x, y - lift * z, 0, () => {
    c.scale(1, 1.1)
    const g = c.createRadialGradient(-4, -6, 1, 0, 0, R)
    ;['#fff', '#f4ffff', '#b5ddff', '#6d93bd', '#101828', '#203649', '#c8e8f6'].forEach((v, i) =>
      g.addColorStop(i / 6, v),
    )
    glow(0, 0, 31, '#9ce9ff', 0.32)
    circle(0, 0, R + 1.3, '#02101b')
    circle(0, 0, R, g)
    circle(-4, -6, 4.5, 'white')
    circle(6, -6, 2.2, 'white')
    line(
      [
        [-8, 6],
        [-3, 9],
        [4, 9],
      ],
      1.7,
      '#fbe1a3',
    )
  })
}

export async function createView(canvas: HTMLCanvasElement) {
  const image = new Image()
  image.src = './field.webp'
  await Promise.all([
    image.decode(),
    document.fonts.load('700 22px "Barlow Condensed"'),
    document.fonts.load('900 22px Orbitron'),
  ])
  function layer(draw: () => void) {
    const sheet = document.createElement('canvas')
    sheet.width = canvas.width
    sheet.height = canvas.height
    c = sheet.getContext('2d')!
    c.scale(2, 2)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    draw()
    return sheet
  }
  const base = layer(() => {
    deck(image)
    popCaps()
  })
  const bridge = layer(rampArt)
  c = canvas.getContext('2d', { alpha: false })!
  c.scale(2, 2)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  return (game: Game, time: number, power: number) => {
    c.drawImage(base, 0, 0, 560, 1120)
    targets(game, time)
    flippers(game)
    plunger(power)
    const balls = game.physics.balls
    for (const b of balls) {
      const y = b.y + (b.waiting ? power * 59 : 0)
      circle(b.x + 4, y + 5, R + 2, '#0008')
      if (b.z <= R + 2) ball(b.x, y, b.z)
    }
    c.drawImage(bridge, 0, 0, 560, 1120)
    for (const b of balls) if (b.z > R + 2) ball(b.x, b.y, b.z)
    // Steel hoops arch over the playable ramp, crossing above the ball.
    for (let i = 12; i < ramp.length; i += 10) {
      const p = ramp[i]
      at(p.x, p.y - (p.z + 27) * lift, Math.atan2(p.ny, p.nx), () => {
        const hoop: Point[] = [
          [-26, 0],
          [-20, -4],
          [20, -4],
          [26, 0],
        ]
        line(hoop, 3, '#1e2b39')
        line(hoop, 1.5, '#c7dbe7')
      })
    }
    if (game.stage === 'surge' || game.stage === 'ramp' || game.comboShot === 'ramp') {
      for (let i = 0; i < ramp.length; i += 4)
        if ((i + Math.floor(time / 22)) % 16 < 5) {
          const p = ramp[i]
          glow(p.x - (p.nx * p.w) / 2, p.y - (p.ny * p.w) / 2 - (p.z + 18) * lift, 26, gold, 0.8)
        }
    }
  }
}

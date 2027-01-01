import { R, clamp, type Sphere } from './contact'
import type { Orientation } from './orientation'

type Steel = Sphere & { orientation?: Orientation }

// A small sphere rasterized in orthographic view. Each sample has a world
// normal and a reflected ray. Only the surface finish rotates with the ball.
const size = 64,
  radius = 25
const span = (R * size) / radius

function sphere(lift: number, rgba: Uint8ClampedArray) {
  // View direction (0, sin(pitch), cos(pitch)) projects y - lift * z.
  const pitch = Math.atan(lift),
    c = Math.cos(pitch),
    s = Math.sin(pitch)
  const samples = []
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const nx = (x + 0.5 - size / 2) / radius,
        down = (y + 0.5 - size / 2) / radius
      const d2 = nx * nx + down * down
      if (d2 >= 1) {
        // Leave a thin white edge and a dark keyline so it stays visible
        // across black rubber and illuminated targets at phone sizes.
        const distance = Math.sqrt(d2)
        const edge = clamp((1.083 - distance) * radius)
        rgba[i] = 2 + 253 * edge
        rgba[i + 1] = 8 + 247 * edge
        rgba[i + 2] = 18 + 237 * edge
        rgba[i + 3] = 245 * clamp((1.26 - distance) * radius)
        continue
      }
      const depth = Math.sqrt(1 - d2)
      const ny = down * c + depth * s,
        nz = depth * c - down * s
      const rx = 2 * depth * nx,
        ry = 2 * depth * ny - s,
        rz = 2 * depth * nz - c
      const rim = clamp((0.57 - depth) * 6)
      // Reflection of the horizon and a fixed accent light.
      const horizon = clamp((0.18 - Math.abs(rz)) * 10)
      const glint = 325 * clamp((0.93 * rx + 0.23 * ry - 0.29 * rz - 0.958) * 32)
      samples.push({ pixel: i, nx, ny, nz, rx, ry, rz, rim, horizon, glint })
      rgba[i + 3] = 255
    }

  return samples
}

export function createSteel(
  base: HTMLCanvasElement,
  {
    width,
    length,
    lift,
    lightX,
    lightY,
  }: {
    width: number
    length: number
    lift: number
    lightX: number
    lightY: number
  },
) {
  const surface = document.createElement('canvas')
  surface.width = surface.height = size
  const ctx = surface.getContext('2d')!
  const frame = ctx.createImageData(size, size)
  const rgba = frame.data
  // Read the static playfield once, at lower resolution than the artwork.
  const mirror = document.createElement('canvas')
  const mw = Math.ceil(width / 2),
    mh = Math.ceil(length / 2)
  mirror.width = mw
  mirror.height = mh
  const deck = mirror.getContext('2d')!
  deck.drawImage(base, 0, 0, mw, mh)
  const ink = deck.getImageData(0, 0, mw, mh).data
  const samples = sphere(lift, rgba)

  return (out: CanvasRenderingContext2D, b: Steel, x: number, y: number, verticalScale: number) => {
    const { w, x: i, y: j, z: k } = b.orientation ?? { w: 1, x: 0, y: 0, z: 0 }
    // First two columns of the rotation matrix. Project the world normal
    // onto them to locate the scribed rings and punch mark on the ball.
    const ax = 1 - 2 * (j * j + k * k),
      ay = 2 * (i * j + w * k),
      az = 2 * (i * k - w * j)
    const bx = 2 * (i * j - w * k),
      by = 1 - 2 * (i * i + k * k),
      bz = 2 * (j * k + w * i)
    for (const p of samples) {
      const { pixel, nx, ny, nz, rx, ry, rz, rim, horizon, glint } = p
      let red, green, blue
      if (rz >= 0) {
        // A pair of long luminaires flanking the glass and a diffuse ceiling.
        const distance = 640 - b.z - R * nz
        const u = (b.x - lightX + R * nx) * rz + rx * distance
        const v = (b.y - lightY + R * ny) * rz + ry * distance
        const strip =
          clamp((94 * rz - Math.abs(Math.abs(u) - 300 * rz)) / 25) * clamp((840 * rz - Math.abs(v)) / 36)
        const light = Math.min(1, rz * 1.23)
        const lit = strip * 175
        red = 14 + light * 230 + lit
        green = 40 + light * 215 + lit
        blue = 89 + light * 168 + lit
      } else {
        // Trace down to the artwork, softening distant detail near grazing angles.
        const t = -(b.z + R * nz) / rz
        const tx = (b.x + R * nx + rx * t) * 0.5,
          ty = (b.y + R * ny + ry * t) * 0.5
        if (tx >= 0 && tx < mw && ty >= 0 && ty < mh) {
          const index = 4 * (Math.floor(ty) * mw + Math.floor(tx))
          const local = clamp(-rz * 2.6) * 0.72
          red = 19 + ink[index] * local
          green = 35 + ink[index + 1] * local
          blue = 64 + ink[index + 2] * local
        } else {
          red = 57
          green = 81
          blue = 114
        }
      }

      const u = nx * ax + ny * ay + nz * az,
        v = nx * bx + ny * by + nz * bz
      const band = 0.6 * u + 0.8 * v
      const groove =
        0.72 * clamp((0.118 - Math.abs(band - 0.16)) * 26) +
        0.48 * clamp((0.059 - Math.abs(band + 0.086)) * 26)
      const diamond = Math.abs(0.8 * u - 0.6 * v) + Math.abs(band - 0.035) * 0.85
      const punch = clamp((0.33 - diamond) * 20)
      const polish = 1 - Math.max(groove, 0.85 * punch) + 0.85 * clamp((0.13 - diamond) * 20)
      const gain = polish * (1 - rim)
      rgba[pixel] = (red + horizon * 190 + glint) * gain + rim * 241
      rgba[pixel + 1] = (green + horizon * 201 + glint) * gain + rim * 255
      rgba[pixel + 2] = (blue + horizon * 217 + glint) * gain + rim * 255
    }
    ctx.putImageData(frame, 0, 0)
    out.drawImage(surface, x - span / 2, y - (span * verticalScale) / 2, span, span * verticalScale)
  }
}

// A rising ball casts a wider, softer shadow on the wood.
export function drawBallShadow(c: CanvasRenderingContext2D, b: Sphere) {
  const h = Math.max(0, b.z - R)
  const x = b.x + b.z * 0.32,
    y = b.y + b.z * 0.24
  const r = R + h * 0.18
  const shade = c.createRadialGradient(x, y, 0, x, y, r + 3)
  shade.addColorStop(0, '#00030af0')
  shade.addColorStop(Math.max(0.08, 0.68 - h / 120), '#00030aca')
  shade.addColorStop(1, '#00030a00')
  c.beginPath()
  c.arc(x, y, r + 3, 0, Math.PI * 2)
  c.fillStyle = shade
  c.fill()
}

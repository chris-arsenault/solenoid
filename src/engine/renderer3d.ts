// General-purpose 3D environment renderer for World3D onto HTML5 <canvas>.
// Projects live 3D object transforms through Camera3D, casts directional 3D
// ground shadows, shades 3D surface normals by physical Material3D, ray-traces
// reflective chrome spheres via createSteel when available, and sorts all 3D
// primitives & patches in continuous 3D oblique depth. Zero pinball-specific types.

import { createSteel, drawBallShadow } from './steel'
import type { Orientation } from './orientation'
import {
  type DecalGeometry3D,
  type Material3D,
  Object3D,
  type PointLightGeometry3D,
  type RibbonSurfaceGeometry3D,
  type TubePathGeometry3D,
  type Vec2,
  type Vec3,
  World3D,
  add3,
  clampScalar,
  cross3,
  dist3,
  dot3,
  getCompiledPolygon,
  getCompiledRibbon,
  lerp3,
  norm3,
  scale3,
  sub3,
} from './world3d'

export interface Camera3DOptions {
  /** Vertical foreshortening factor: screenY = y - lift * z (default 0.66) */
  lift?: number
  /** Optional horizontal oblique shear: screenX = x + skewX * z (default 0) */
  skewX?: number
  /** Directional light vector pointing toward the light source */
  lightDir?: Vec3
  /** Shadow offset per mm of Z height onto z = 0 */
  shadowSkewX?: number
  shadowSkewY?: number
}

export class Camera3D {
  readonly lift: number
  readonly skewX: number
  readonly viewDir: Vec3
  readonly lightDir: Vec3
  readonly halfVec: Vec3
  readonly shadowSkewX: number
  readonly shadowSkewY: number
  readonly sphereVerticalScale: number

  constructor(options: Camera3DOptions = {}) {
    this.lift = options.lift ?? 0.66
    this.skewX = options.skewX ?? 0
    const pitch = Math.atan(this.lift)
    this.viewDir = norm3({
      x: -this.skewX,
      y: Math.sin(pitch),
      z: Math.cos(pitch),
    })
    this.lightDir = norm3(options.lightDir ?? { x: -0.34, y: -0.28, z: 0.89 })
    this.halfVec = norm3(add3(this.viewDir, this.lightDir))
    this.shadowSkewX = options.shadowSkewX ?? 0.32
    this.shadowSkewY = options.shadowSkewY ?? 0.24
    this.sphereVerticalScale = Math.cos(pitch * 0.32)
  }

  project(p: Vec3): [number, number] {
    return [p.x + this.skewX * p.z, p.y - this.lift * p.z]
  }

  projectXYZ(x: number, y: number, z: number): [number, number] {
    return [x + this.skewX * z, y - this.lift * z]
  }

  projectShadow(p: Vec3, groundZ = 0): [number, number] {
    const h = Math.max(0, p.z - groundZ)
    return [p.x + h * this.shadowSkewX, p.y + h * this.shadowSkewY - this.lift * groundZ]
  }

  /** Continuous oblique depth key: strictly monotonic in Z and front-to-back Y */
  depthKey(x: number, y: number, z: number): number {
    void x
    return z * 2.5 + y * this.lift
  }
}

// ─── Color & Material Lighting Helpers ───────────────────────────────────────

interface RGB {
  r: number
  g: number
  b: number
  a: number
}

const colorParseCache = new Map<string, RGB>()

function parseColor(css: string): RGB {
  const hit = colorParseCache.get(css)
  if (hit) return hit
  let s = css.trim()
  let out: RGB = { r: 140, g: 160, b: 184, a: 1 }
  if (s.startsWith('#')) {
    s = s.slice(1)
    if (s.length === 3 || s.length === 4) {
      const r = parseInt(s[0] + s[0], 16)
      const g = parseInt(s[1] + s[1], 16)
      const b = parseInt(s[2] + s[2], 16)
      const a = s.length === 4 ? parseInt(s[3] + s[3], 16) / 255 : 1
      out = { r, g, b, a }
    } else if (s.length === 6 || s.length === 8) {
      const r = parseInt(s.slice(0, 2), 16)
      const g = parseInt(s.slice(2, 4), 16)
      const b = parseInt(s.slice(4, 6), 16)
      const a = s.length === 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1
      out = { r, g, b, a }
    }
  } else if (s.startsWith('rgb')) {
    const nums = s.match(/[\d.]+/g)?.map(Number) ?? []
    if (nums.length >= 3) {
      out = { r: nums[0], g: nums[1], b: nums[2], a: nums[3] ?? 1 }
    }
  }
  colorParseCache.set(css, out)
  return out
}

function formatRgba(r: number, g: number, b: number, a = 1): string {
  const ri = clampScalar(Math.round(r), 0, 255)
  const gi = clampScalar(Math.round(g), 0, 255)
  const bi = clampScalar(Math.round(b), 0, 255)
  if (a >= 0.999) return `rgb(${ri},${gi},${bi})`
  return `rgba(${ri},${gi},${bi},${clampScalar(a, 0, 1).toFixed(3)})`
}

function shadeSurfaceColor(mat: Material3D, worldNormal: Vec3, camera: Camera3D): string {
  const base = parseColor(mat.color)
  const opacity = clampScalar(mat.opacity ?? base.a, 0, 1)
  const ndotl = Math.max(0, dot3(worldNormal, camera.lightDir))
  const ndoth = Math.max(0, dot3(worldNormal, camera.halfVec))

  let ambient = 0.36
  let diffuseWeight = 0.64
  let shininess = 24
  let specStrength = 35

  switch (mat.kind) {
    case 'chrome':
    case 'steel':
      ambient = 0.32
      diffuseWeight = 0.58
      shininess = 56
      specStrength = 135
      break
    case 'ceramic':
      ambient = 0.44
      diffuseWeight = 0.56
      shininess = 46
      specStrength = 90
      break
    case 'metal':
      ambient = 0.34
      diffuseWeight = 0.62
      shininess = 34
      specStrength = 75
      break
    case 'brass':
      ambient = 0.35
      diffuseWeight = 0.64
      shininess = 38
      specStrength = 92
      break
    case 'copper-coil':
      ambient = 0.34
      diffuseWeight = 0.62
      shininess = 28
      specStrength = 68
      break
    case 'acrylic':
      ambient = 0.52
      diffuseWeight = 0.48
      shininess = 48
      specStrength = 95
      break
    case 'rubber':
      ambient = 0.3
      diffuseWeight = 0.55
      shininess = 10
      specStrength = 16
      break
    case 'plastic':
      ambient = 0.42
      diffuseWeight = 0.58
      shininess = 26
      specStrength = 52
      break
    case 'wood':
      ambient = 0.4
      diffuseWeight = 0.56
      shininess = 12
      specStrength = 14
      break
    case 'emissive': {
      const intensity = clampScalar(mat.emissiveIntensity ?? 1, 0, 2)
      const em = mat.emissiveColor ? parseColor(mat.emissiveColor) : base
      return formatRgba(
        base.r * 0.4 + em.r * (0.6 + 0.5 * intensity),
        base.g * 0.4 + em.g * (0.6 + 0.5 * intensity),
        base.b * 0.4 + em.b * (0.6 + 0.5 * intensity),
        opacity,
      )
    }
    case 'invisible':
      return 'rgba(0,0,0,0)'
  }

  const rough = clampScalar(mat.roughness ?? 0.3, 0, 1)
  const spec = Math.pow(ndoth, Math.max(4, shininess * (1.2 - rough))) * specStrength * (1 - 0.65 * rough)
  const gain = ambient + diffuseWeight * ndotl
  let r = base.r * gain + spec
  let g = base.g * gain + spec
  let b = base.b * gain + spec

  if (mat.emissiveIntensity && mat.emissiveIntensity > 0) {
    const em = parseColor(mat.emissiveColor ?? mat.color)
    const k = mat.emissiveIntensity * 0.65
    r += em.r * k
    g += em.g * k
    b += em.b * k
  }

  return formatRgba(r, g, b, opacity)
}

/** Clip a 3D convex/simple polygon against world plane z >= minZ */
function clipPolygonMinZ(verts: readonly Vec3[], minZ: number): Vec3[] {
  if (verts.length === 0) return []
  const out: Vec3[] = []
  for (let i = 0; i < verts.length; i++) {
    const curr = verts[i]
    const prev = verts[(i - 1 + verts.length) % verts.length]
    const currIn = curr.z >= minZ
    const prevIn = prev.z >= minZ
    if (currIn !== prevIn) {
      const dz = curr.z - prev.z
      const t = Math.abs(dz) > 1e-9 ? (minZ - prev.z) / dz : 0
      out.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        z: minZ,
      })
    }
    if (currIn) out.push(curr)
  }
  return out
}

function traceProjectedPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly Vec3[],
  camera: Camera3D,
): void {
  if (pts.length < 3) return
  const [x0, y0] = camera.project(pts[0])
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = camera.project(pts[i])
    ctx.lineTo(x, y)
  }
  ctx.closePath()
}

// ─── Render Queue Items ──────────────────────────────────────────────────────

interface RenderItem3D {
  /** 0 = ground decals/inserts (z <= 0.6), 1 = 3D world geometry & lights */
  layerBand: 0 | 1
  depthKey: number
  draw: (ctx: CanvasRenderingContext2D) => void
}

export interface Renderer3DOptions {
  camera?: Camera3D
  /** Optional static floor artwork image / canvas drawn onto z = 0 ground plane */
  floorTexture?: CanvasImageSource | null
  /** Luminaire center for createSteel specular strips */
  lightCenterX?: number
  lightCenterY?: number
  /** Optional callback to paint custom vector graphics directly on the z = 0 ground plane */
  onDrawFloorSurface?: (ctx: CanvasRenderingContext2D, world: World3D, camera: Camera3D) => void
}

export class Renderer3D {
  readonly camera: Camera3D
  floorTexture: CanvasImageSource | null
  onDrawFloorSurface?: (ctx: CanvasRenderingContext2D, world: World3D, camera: Camera3D) => void
  private readonly _lightCenterX?: number
  private readonly _lightCenterY?: number

  private _staticBaseCanvas: HTMLCanvasElement | null = null
  private _steelDrawer: ReturnType<typeof createSteel> | null = null
  private _cachedWorld: World3D | null = null
  private _cachedStaticRev = -1
  private _cachedFloorTex: CanvasImageSource | null = null

  constructor(options: Renderer3DOptions = {}) {
    this.camera = options.camera ?? new Camera3D()
    this.floorTexture = options.floorTexture ?? null
    this.onDrawFloorSurface = options.onDrawFloorSurface
    this._lightCenterX = options.lightCenterX
    this._lightCenterY = options.lightCenterY
  }

  /** Force rebuild of static floor + static shadow + steel reflection mirror on next frame */
  invalidateStaticCache(): void {
    this._cachedStaticRev = -1
  }

  private ensureStaticBase(world: World3D): void {
    if (typeof document === 'undefined') return
    if (
      this._staticBaseCanvas &&
      this._cachedWorld === world &&
      this._cachedStaticRev === world.staticRevision &&
      this._cachedFloorTex === this.floorTexture
    ) {
      return
    }

    if (
      !this._staticBaseCanvas ||
      this._staticBaseCanvas.width !== world.width ||
      this._staticBaseCanvas.height !== world.length
    ) {
      this._staticBaseCanvas = document.createElement('canvas')
      this._staticBaseCanvas.width = world.width
      this._staticBaseCanvas.height = world.length
    }

    const bctx = this._staticBaseCanvas.getContext('2d')
    if (!bctx) return

    this.drawFloorAndStaticShadows(bctx, world)

    try {
      this._steelDrawer = createSteel(this._staticBaseCanvas, {
        width: world.width,
        length: world.length,
        lift: this.camera.lift,
        lightX: this._lightCenterX ?? world.width * 0.5,
        lightY: this._lightCenterY ?? world.length * 0.48,
      })
    } catch {
      this._steelDrawer = null
    }

    this._cachedWorld = world
    this._cachedStaticRev = world.staticRevision
    this._cachedFloorTex = this.floorTexture
  }

  private drawFloorAndStaticShadows(ctx: CanvasRenderingContext2D, world: World3D): void {
    const compiled = world.getCompiledSurface()
    ctx.save()
    ctx.fillStyle = world.backgroundColor
    ctx.fillRect(0, 0, world.width, world.length)

    if (this.floorTexture) {
      ctx.drawImage(this.floorTexture, 0, 0, world.width, world.length)
    }
    this.onDrawFloorSurface?.(ctx, world, this.camera)

    // Static ground decals (z <= 0.6) baked into floor so spheres reflect them!
    for (const obj of world.objects()) {
      if (!obj.visible || obj.mobility !== 'static') continue
      if (obj.geometry.kind === 'decal' && obj.worldPosition.z <= 0.6) {
        this.drawDecalObject(ctx, obj, obj.geometry)
      }
    }

    // Cast directional 3D ground shadows from compiled static surface proxies + distinct static objects
    for (const proxy of compiled.renderProxies) {
      if (!proxy.visible || proxy.material.castShadow === false || proxy.material.kind === 'invisible') {
        continue
      }
      this.drawObjectGroundShadow(ctx, proxy)
    }
    for (const obj of world.objects()) {
      if (compiled.compiledSourceObjects.has(obj) || obj.csg === 'subtract') continue
      if (!obj.visible || obj.mobility !== 'static') continue
      if (obj.material.castShadow === false || obj.material.kind === 'invisible') continue
      this.drawObjectGroundShadow(ctx, obj)
    }
    ctx.restore()
  }

  render(ctx: CanvasRenderingContext2D, world: World3D): void {
    this.ensureStaticBase(world)
    const compiled = world.getCompiledSurface()

    ctx.save()
    if (this._staticBaseCanvas) {
      ctx.drawImage(this._staticBaseCanvas, 0, 0)
    } else {
      this.drawFloorAndStaticShadows(ctx, world)
    }

    // Dynamic / kinematic ground shadows (spheres, paddles, rising blocks)
    for (const obj of world.objects()) {
      if (!obj.visible || obj.mobility === 'static') continue
      if (obj.material.castShadow === false || obj.material.kind === 'invisible') continue
      this.drawObjectGroundShadow(ctx, obj)
    }

    // Build continuous 3D depth-sorted render queue from compiled static surface + live objects
    const queue: RenderItem3D[] = []
    for (const proxy of compiled.renderProxies) {
      if (!proxy.visible || proxy.material.kind === 'invisible') continue
      this.enqueueObjectRenderItems(proxy, queue)
    }

    // Enqueue recessed 3D cavity visuals for CSG 'subtract' cutouts
    for (const cutter of compiled.subtractCutters) {
      if (!cutter.visible || cutter.material.kind === 'invisible') continue
      this.enqueueSubtractedCavity(cutter, queue)
    }

    for (const obj of world.objects()) {
      if (compiled.compiledSourceObjects.has(obj) || obj.csg === 'subtract') continue
      if (!obj.visible || obj.material.kind === 'invisible') continue
      // Static ground decals were already baked into _staticBaseCanvas when present
      if (
        this._staticBaseCanvas &&
        obj.mobility === 'static' &&
        obj.geometry.kind === 'decal' &&
        obj.worldPosition.z <= 0.6
      ) {
        continue
      }
      this.enqueueObjectRenderItems(obj, queue)
    }

    queue.sort((a, b) => {
      if (a.layerBand !== b.layerBand) return a.layerBand - b.layerBand
      return a.depthKey - b.depthKey
    })

    for (let i = 0; i < queue.length; i++) {
      queue[i].draw(ctx)
    }
    ctx.restore()
  }

  private enqueueSubtractedCavity(cutter: Object3D, queue: RenderItem3D[]): void {
    const g = cutter.geometry
    const aabb = cutter.getWorldAABB()
    const rimZ = clampScalar(0, aabb.minZ, aabb.maxZ)
    const wp = cutter.worldPosition

    queue.push({
      layerBand: rimZ <= 0.6 ? 0 : 1,
      depthKey: this.camera.depthKey(wp.x, wp.y, rimZ) + 0.15,
      draw: (ctx) => {
        ctx.save()
        if (g.kind === 'cylinder') {
          const r = Math.max(g.radiusBottom, g.radiusTop ?? g.radiusBottom)
          const [sx, sy] = this.camera.project({ x: wp.x, y: wp.y, z: rimZ })
          const grad = ctx.createRadialGradient(sx - r * 0.2, sy + r * 0.2, r * 0.1, sx, sy, r)
          grad.addColorStop(0, '#02050b')
          grad.addColorStop(0.75, '#07111f')
          grad.addColorStop(1, cutter.material.color || '#1b2d42')
          ctx.beginPath()
          ctx.arc(sx, sy, r, 0, Math.PI * 2)
          ctx.fillStyle = grad
          ctx.fill()
          ctx.lineWidth = 1.6
          ctx.strokeStyle = cutter.material.edgeColor ?? 'rgba(130, 175, 220, 0.45)'
          ctx.stroke()
        } else if (g.kind === 'box') {
          const { x: hx, y: hy } = g.halfExtents
          const rimPts = [
            cutter.pointToWorld({ x: -hx, y: -hy, z: rimZ - wp.z }),
            cutter.pointToWorld({ x: hx, y: -hy, z: rimZ - wp.z }),
            cutter.pointToWorld({ x: hx, y: hy, z: rimZ - wp.z }),
            cutter.pointToWorld({ x: -hx, y: hy, z: rimZ - wp.z }),
          ]
          traceProjectedPoly(ctx, rimPts, this.camera)
          ctx.fillStyle = '#040913'
          ctx.fill()
          ctx.lineWidth = 1.5
          ctx.strokeStyle = cutter.material.edgeColor ?? 'rgba(130, 175, 220, 0.45)'
          ctx.stroke()
        } else if (g.kind === 'extrudedPolygon') {
          const poly = getCompiledPolygon(g)
          const rimPts = poly.ccw.map((v) => cutter.pointToWorld({ x: v.x, y: v.y, z: rimZ - wp.z }))
          traceProjectedPoly(ctx, rimPts, this.camera)
          ctx.fillStyle = '#040913'
          ctx.fill()
          ctx.lineWidth = 1.5
          ctx.strokeStyle = cutter.material.edgeColor ?? 'rgba(130, 175, 220, 0.45)'
          ctx.stroke()
        }
        ctx.restore()
      },
    })
  }

  // ─── Ground Shadows ────────────────────────────────────────────────────────

  private drawObjectGroundShadow(ctx: CanvasRenderingContext2D, obj: Object3D): void {
    const g = obj.geometry
    const aabb = obj.getWorldAABB()
    if (aabb.maxZ <= 1.0) return

    switch (g.kind) {
      case 'sphere': {
        const wp = obj.worldPosition
        if (wp.z < 0) return
        const scale = g.radius / 13.5
        if (Math.abs(scale - 1) < 0.05) {
          drawBallShadow(ctx, {
            x: wp.x,
            y: wp.y,
            z: wp.z,
            vx: 0,
            vy: 0,
            vz: 0,
            wx: 0,
            wy: 0,
            wz: 0,
          })
        } else {
          const [sx, sy] = this.camera.projectShadow(wp)
          const h = Math.max(0, wp.z - g.radius)
          const r = g.radius + h * 0.16
          ctx.beginPath()
          ctx.arc(sx, sy, r + 2, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(0, 3, 10, 0.55)'
          ctx.fill()
        }
        break
      }
      case 'ribbonSurface': {
        const patches = getCompiledRibbon(g).patches
        const alpha = obj.material.kind === 'acrylic' ? 0.26 : 0.44
        ctx.fillStyle = `rgba(0, 4, 12, ${alpha})`
        for (const p of patches) {
          const wLA = obj.pointToWorld(p.leftA)
          const wRA = obj.pointToWorld(p.rightA)
          const wRB = obj.pointToWorld(p.rightB)
          const wLB = obj.pointToWorld(p.leftB)
          if (Math.max(wLA.z, wRA.z, wRB.z, wLB.z) < 4) continue
          const s0 = this.camera.projectShadow(wLA)
          const s1 = this.camera.projectShadow(wRA)
          const s2 = this.camera.projectShadow(wRB)
          const s3 = this.camera.projectShadow(wLB)
          ctx.beginPath()
          ctx.moveTo(s0[0], s0[1])
          ctx.lineTo(s1[0], s1[1])
          ctx.lineTo(s2[0], s2[1])
          ctx.lineTo(s3[0], s3[1])
          ctx.closePath()
          ctx.fill()
        }
        break
      }
      case 'tubePath': {
        const pts = g.points
        if (pts.length < 2) break
        const segCount = g.closed ? pts.length : pts.length - 1
        ctx.lineCap = 'round'
        for (let i = 0; i < segCount; i++) {
          const a = obj.pointToWorld(pts[i])
          const b = obj.pointToWorld(pts[(i + 1) % pts.length])
          if (Math.max(a.z, b.z) < 4) continue
          const rAvg = 0.5 * ((g.radii?.[i] ?? g.radius) + (g.radii?.[(i + 1) % pts.length] ?? g.radius))
          const sA = this.camera.projectShadow(a)
          const sB = this.camera.projectShadow(b)
          ctx.beginPath()
          ctx.moveTo(sA[0], sA[1])
          ctx.lineTo(sB[0], sB[1])
          ctx.lineWidth = rAvg * 2.1
          ctx.strokeStyle = 'rgba(0, 4, 12, 0.34)'
          ctx.stroke()
        }
        break
      }
      case 'box': {
        const { x: hx, y: hy, z: hz } = g.halfExtents
        const topCorners = [
          obj.pointToWorld({ x: -hx, y: -hy, z: hz }),
          obj.pointToWorld({ x: hx, y: -hy, z: hz }),
          obj.pointToWorld({ x: hx, y: hy, z: hz }),
          obj.pointToWorld({ x: -hx, y: hy, z: hz }),
        ]
        if (Math.max(...topCorners.map((c) => c.z)) < 3) break
        ctx.beginPath()
        topCorners.forEach((c, idx) => {
          const [sx, sy] = this.camera.projectShadow(c)
          if (idx === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        })
        ctx.closePath()
        ctx.fillStyle = 'rgba(0, 4, 12, 0.36)'
        ctx.fill()
        break
      }
      case 'extrudedPolygon': {
        const poly = getCompiledPolygon(g)
        if (poly.ccw.length < 3) break
        const zTop = Math.max(g.zMin, g.zMax)
        const first = obj.pointToWorld({ x: poly.ccw[0].x, y: poly.ccw[0].y, z: zTop })
        if (first.z < 3) break
        ctx.beginPath()
        for (let i = 0; i < poly.ccw.length; i++) {
          const wp = obj.pointToWorld({ x: poly.ccw[i].x, y: poly.ccw[i].y, z: zTop })
          const [sx, sy] = this.camera.projectShadow(wp)
          if (i === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        }
        ctx.closePath()
        ctx.fillStyle = 'rgba(0, 4, 12, 0.36)'
        ctx.fill()
        break
      }
      case 'cylinder': {
        const zTop = Math.max(g.zMin, g.zMax)
        const topCenter = obj.pointToWorld({ x: 0, y: 0, z: zTop })
        if (topCenter.z < 3) break
        const [sx, sy] = this.camera.projectShadow(topCenter)
        const r = Math.max(g.radiusBottom, g.radiusTop ?? g.radiusBottom)
        ctx.beginPath()
        ctx.arc(sx, sy, r + 1.5, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0, 4, 12, 0.38)'
        ctx.fill()
        break
      }
      default:
        break
    }
  }

  // ─── Primitive Decomposition into Continuous 3D Depth Renderables ──────────

  private enqueueObjectRenderItems(obj: Object3D, queue: RenderItem3D[]): void {
    const g = obj.geometry
    switch (g.kind) {
      case 'box':
        this.enqueueBox(obj, g.halfExtents, queue)
        break
      case 'extrudedPolygon':
        this.enqueueExtrudedPolygon(obj, g.zMin, g.zMax, queue)
        break
      case 'cylinder':
        this.enqueueCylinder(obj, g.radiusBottom, g.radiusTop ?? g.radiusBottom, g.zMin, g.zMax, queue)
        break
      case 'tubePath':
        this.enqueueTubePath(obj, g, queue)
        break
      case 'ribbonSurface':
        this.enqueueRibbonSurface(obj, g, queue)
        break
      case 'sphere':
        this.enqueueSphere(obj, g.radius, queue)
        break
      case 'decal': {
        const wp = obj.worldPosition
        queue.push({
          layerBand: wp.z <= 0.6 ? 0 : 1,
          depthKey: this.camera.depthKey(wp.x, wp.y, wp.z),
          draw: (ctx) => this.drawDecalObject(ctx, obj, g),
        })
        break
      }
      case 'light': {
        const wp = obj.worldPosition
        queue.push({
          layerBand: wp.z <= 0.6 ? 0 : 1,
          depthKey: this.camera.depthKey(wp.x, wp.y, wp.z) + 0.1,
          draw: (ctx) => this.drawLightObject(ctx, obj, g),
        })
        break
      }
      case 'empty':
        break
    }
  }

  private enqueueBox(obj: Object3D, half: Vec3, queue: RenderItem3D[]): void {
    const { x: hx, y: hy, z: hz } = half
    const localVerts: Vec3[] = [
      { x: -hx, y: -hy, z: -hz }, // 0
      { x: hx, y: -hy, z: -hz }, // 1
      { x: hx, y: hy, z: -hz }, // 2
      { x: -hx, y: hy, z: -hz }, // 3
      { x: -hx, y: -hy, z: hz }, // 4
      { x: hx, y: -hy, z: hz }, // 5
      { x: hx, y: hy, z: hz }, // 6
      { x: -hx, y: hy, z: hz }, // 7
    ]
    const wv = localVerts.map((v) => obj.pointToWorld(v))
    const faces: { idx: [number, number, number, number]; localNormal: Vec3 }[] = [
      { idx: [0, 3, 2, 1], localNormal: { x: 0, y: 0, z: -1 } },
      { idx: [4, 5, 6, 7], localNormal: { x: 0, y: 0, z: 1 } },
      { idx: [0, 1, 5, 4], localNormal: { x: 0, y: -1, z: 0 } },
      { idx: [2, 3, 7, 6], localNormal: { x: 0, y: 1, z: 0 } },
      { idx: [0, 4, 7, 3], localNormal: { x: -1, y: 0, z: 0 } },
      { idx: [1, 2, 6, 5], localNormal: { x: 1, y: 0, z: 0 } },
    ]

    const isTranslucent = obj.material.kind === 'acrylic' || (obj.material.opacity ?? 1) < 0.95
    const visibleFaces: { poly: Vec3[]; normal: Vec3; faceDepth: number }[] = []

    for (const f of faces) {
      const wn = norm3(obj.dirToWorld(f.localNormal))
      const facing = dot3(wn, this.camera.viewDir)
      if (!isTranslucent && facing <= -0.01) continue
      let poly: Vec3[] = f.idx.map((i) => wv[i])
      if (obj.clipMinZ !== undefined) {
        poly = clipPolygonMinZ(poly, obj.clipMinZ)
        if (poly.length < 3) continue
      }
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length
      const cz = poly.reduce((s, p) => s + p.z, 0) / poly.length
      visibleFaces.push({
        poly,
        normal: facing >= 0 ? wn : scale3(wn, -1),
        faceDepth: this.camera.depthKey(cx, cy, cz) + (facing >= 0 ? 0.5 : -0.5),
      })
    }

    if (visibleFaces.length === 0) return
    visibleFaces.sort((a, b) => a.faceDepth - b.faceDepth)

    // Emit each visible face (or compact box) with its exact 3D depth so long
    // angled walls sort cleanly against adjacent spheres!
    for (const vf of visibleFaces) {
      queue.push({
        layerBand: 1,
        depthKey: vf.faceDepth,
        draw: (ctx) => {
          traceProjectedPoly(ctx, vf.poly, this.camera)
          ctx.fillStyle = shadeSurfaceColor(obj.material, vf.normal, this.camera)
          ctx.fill()
          ctx.lineWidth = isTranslucent ? 1.1 : 0.75
          ctx.strokeStyle =
            obj.material.edgeColor ??
            (isTranslucent ? 'rgba(205, 240, 255, 0.55)' : 'rgba(6, 12, 22, 0.55)')
          ctx.stroke()
        },
      })
    }
  }

  private enqueueExtrudedPolygon(
    obj: Object3D,
    zMinRaw: number,
    zMaxRaw: number,
    queue: RenderItem3D[],
  ): void {
    if (obj.geometry.kind !== 'extrudedPolygon') return
    const poly = getCompiledPolygon(obj.geometry)
    if (poly.ccw.length < 3) return
    const zMin = Math.min(zMinRaw, zMaxRaw)
    const zMax = Math.max(zMinRaw, zMaxRaw)
    const isTranslucent = obj.material.kind === 'acrylic' || (obj.material.opacity ?? 1) < 0.95

    // Side quads around perimeter — emitted individually so long walls sort accurately in Y & Z
    for (let i = 0; i < poly.ccw.length; i++) {
      const a = poly.ccw[i]
      const b = poly.ccw[(i + 1) % poly.ccw.length]
      const outN = poly.edgeOutNormal[i]
      const wn = norm3(obj.dirToWorld({ x: outN.x, y: outN.y, z: 0 }))
      const facing = dot3(wn, this.camera.viewDir)
      if (!isTranslucent && facing <= -0.01) continue

      let quad: Vec3[] = [
        obj.pointToWorld({ x: a.x, y: a.y, z: zMin }),
        obj.pointToWorld({ x: b.x, y: b.y, z: zMin }),
        obj.pointToWorld({ x: b.x, y: b.y, z: zMax }),
        obj.pointToWorld({ x: a.x, y: a.y, z: zMax }),
      ]
      if (obj.clipMinZ !== undefined) {
        quad = clipPolygonMinZ(quad, obj.clipMinZ)
        if (quad.length < 3) continue
      }
      const cx = quad.reduce((s, p) => s + p.x, 0) / quad.length
      const cy = quad.reduce((s, p) => s + p.y, 0) / quad.length
      const cz = quad.reduce((s, p) => s + p.z, 0) / quad.length
      const shade = shadeSurfaceColor(
        obj.material,
        facing >= 0 ? wn : scale3(wn, -1),
        this.camera,
      )

      queue.push({
        layerBand: 1,
        depthKey: this.camera.depthKey(cx, cy, cz),
        draw: (ctx) => {
          traceProjectedPoly(ctx, quad, this.camera)
          ctx.fillStyle = shade
          ctx.fill()
          ctx.lineWidth = 0.7
          ctx.strokeStyle = obj.material.edgeColor ?? shade
          ctx.stroke()
        },
      })
    }

    // Top / bottom cap triangles (sub-sorted per ear-clipped triangle so large concave islands never skew Y)
    for (const capZ of [zMin, zMax]) {
      const localN: Vec3 = { x: 0, y: 0, z: capZ === zMax ? 1 : -1 }
      const wn = norm3(obj.dirToWorld(localN))
      const facing = dot3(wn, this.camera.viewDir)
      if (!isTranslucent && facing <= -0.01) continue
      const shade = shadeSurfaceColor(
        obj.material,
        facing >= 0 ? wn : scale3(wn, -1),
        this.camera,
      )

      // Group triangles into one cap draw when footprint is compact (< 90 mm), else per-triangle
      const spanY = poly.maxY - poly.minY
      if (spanY <= 90) {
        let capVerts = poly.ccw.map((v) => obj.pointToWorld({ x: v.x, y: v.y, z: capZ }))
        if (obj.clipMinZ !== undefined) {
          capVerts = clipPolygonMinZ(capVerts, obj.clipMinZ)
          if (capVerts.length < 3) continue
        }
        const cx = capVerts.reduce((s, p) => s + p.x, 0) / capVerts.length
        const cy = capVerts.reduce((s, p) => s + p.y, 0) / capVerts.length
        const cz = capVerts.reduce((s, p) => s + p.z, 0) / capVerts.length
        queue.push({
          layerBand: 1,
          depthKey: this.camera.depthKey(cx, cy, cz) + (capZ === zMax ? 0.35 : -0.35),
          draw: (ctx) => {
            traceProjectedPoly(ctx, capVerts, this.camera)
            ctx.fillStyle = shade
            ctx.fill()
            ctx.lineWidth = isTranslucent ? 1.1 : 0.85
            ctx.strokeStyle =
              obj.material.edgeColor ??
              (isTranslucent ? 'rgba(205, 240, 255, 0.55)' : 'rgba(5, 11, 22, 0.65)')
            ctx.stroke()
          },
        })
      } else {
        for (const tri of poly.triangles) {
          let triVerts = tri.map((v) => obj.pointToWorld({ x: v.x, y: v.y, z: capZ }))
          if (obj.clipMinZ !== undefined) {
            triVerts = clipPolygonMinZ(triVerts, obj.clipMinZ)
            if (triVerts.length < 3) continue
          }
          const cx = (triVerts[0].x + triVerts[1].x + triVerts[2].x) / 3
          const cy = (triVerts[0].y + triVerts[1].y + triVerts[2].y) / 3
          const cz = (triVerts[0].z + triVerts[1].z + triVerts[2].z) / 3
          queue.push({
            layerBand: 1,
            depthKey: this.camera.depthKey(cx, cy, cz) + (capZ === zMax ? 0.35 : -0.35),
            draw: (ctx) => {
              traceProjectedPoly(ctx, triVerts, this.camera)
              ctx.fillStyle = shade
              ctx.fill()
              ctx.lineWidth = 0.5
              ctx.strokeStyle = shade
              ctx.stroke()
            },
          })
        }
      }
    }
  }

  private enqueueCylinder(
    obj: Object3D,
    rBottom: number,
    rTop: number,
    zMinRaw: number,
    zMaxRaw: number,
    queue: RenderItem3D[],
  ): void {
    const zMin = Math.min(zMinRaw, zMaxRaw)
    const zMax = Math.max(zMinRaw, zMaxRaw)
    const segments = 16
    const h = Math.max(1e-4, zMax - zMin)
    const dr = rTop - rBottom
    const mLen = Math.hypot(dr, h)

    const botRing: Vec3[] = []
    const topRing: Vec3[] = []
    for (let i = 0; i < segments; i++) {
      const th = (i * Math.PI * 2) / segments
      const c = Math.cos(th),
        s = Math.sin(th)
      botRing.push(obj.pointToWorld({ x: c * rBottom, y: s * rBottom, z: zMin }))
      topRing.push(obj.pointToWorld({ x: c * rTop, y: s * rTop, z: zMax }))
    }

    const centerWorld = obj.pointToWorld({ x: 0, y: 0, z: 0.5 * (zMin + zMax) })
    if (obj.clipMinZ !== undefined && Math.max(...topRing.map((p) => p.z), ...botRing.map((p) => p.z)) <= obj.clipMinZ) {
      return
    }

    queue.push({
      layerBand: 1,
      depthKey: this.camera.depthKey(centerWorld.x, centerWorld.y, centerWorld.z),
      draw: (ctx) => {
        // Draw visible mantle quads sorted back-to-front around cylinder
        for (let i = 0; i < segments; i++) {
          const j = (i + 1) % segments
          const thMid = ((i + 0.5) * Math.PI * 2) / segments
          const localN: Vec3 = {
            x: (Math.cos(thMid) * h) / mLen,
            y: (Math.sin(thMid) * h) / mLen,
            z: -dr / mLen,
          }
          const wn = norm3(obj.dirToWorld(localN))
          if (dot3(wn, this.camera.viewDir) <= -0.05) continue
          let quad: Vec3[] = [botRing[i], botRing[j], topRing[j], topRing[i]]
          if (obj.clipMinZ !== undefined) {
            quad = clipPolygonMinZ(quad, obj.clipMinZ)
            if (quad.length < 3) continue
          }
          traceProjectedPoly(ctx, quad, this.camera)
          const fill = shadeSurfaceColor(obj.material, wn, this.camera)
          ctx.fillStyle = fill
          ctx.fill()
          ctx.lineWidth = 0.55
          ctx.strokeStyle = fill
          ctx.stroke()
        }

        // Copper-coil wound striations if material is copper-coil
        if (obj.material.kind === 'copper-coil') {
          const turns = Math.max(3, Math.round(h / 4))
          ctx.strokeStyle = 'rgba(65, 24, 8, 0.55)'
          ctx.lineWidth = 0.9
          for (let t = 1; t < turns; t++) {
            const z = zMin + (h * t) / turns
            if (obj.clipMinZ !== undefined && z < obj.clipMinZ) continue
            const r = rBottom + (rTop - rBottom) * (t / turns)
            ctx.beginPath()
            let started = false
            for (let i = 0; i <= segments / 2; i++) {
              const th = (i * Math.PI) / (segments / 2)
              const wp = obj.pointToWorld({ x: Math.cos(th) * r, y: Math.sin(th) * r, z })
              const [sx, sy] = this.camera.project(wp)
              if (!started) {
                ctx.moveTo(sx, sy)
                started = true
              } else {
                ctx.lineTo(sx, sy)
              }
            }
            ctx.stroke()
          }
        }

        // Top or bottom cap whichever faces camera
        const topN = norm3(obj.dirToWorld({ x: 0, y: 0, z: 1 }))
        const botN = scale3(topN, -1)
        if (dot3(topN, this.camera.viewDir) > 0) {
          let ring = topRing
          if (obj.clipMinZ !== undefined) ring = clipPolygonMinZ(ring, obj.clipMinZ)
          if (ring.length >= 3) {
            traceProjectedPoly(ctx, ring, this.camera)
            ctx.fillStyle = shadeSurfaceColor(obj.material, topN, this.camera)
            ctx.fill()
            ctx.lineWidth = 0.8
            ctx.strokeStyle = obj.material.edgeColor ?? 'rgba(8, 14, 24, 0.55)'
            ctx.stroke()
          }
        } else if (dot3(botN, this.camera.viewDir) > 0) {
          let ring = [...botRing].reverse()
          if (obj.clipMinZ !== undefined) ring = clipPolygonMinZ(ring, obj.clipMinZ)
          if (ring.length >= 3) {
            traceProjectedPoly(ctx, ring, this.camera)
            ctx.fillStyle = shadeSurfaceColor(obj.material, botN, this.camera)
            ctx.fill()
          }
        }
      },
    })
  }

  private enqueueTubePath(obj: Object3D, geom: TubePathGeometry3D, queue: RenderItem3D[]): void {
    const pts = geom.points
    if (pts.length < 2) return
    const segCount = geom.closed ? pts.length : pts.length - 1

    for (let i = 0; i < segCount; i++) {
      const j = (i + 1) % pts.length
      const wA = obj.pointToWorld(pts[i])
      const wB = obj.pointToWorld(pts[j])
      const rA = geom.radii?.[i] ?? geom.radius
      const rB = geom.radii?.[j] ?? geom.radius
      const totalLen = dist3(wA, wB)
      const subCount = Math.max(1, Math.ceil(totalLen / 24))

      for (let s = 0; s < subCount; s++) {
        const t0 = s / subCount
        const t1 = (s + 1) / subCount
        const p0 = lerp3(wA, wB, t0)
        const p1 = lerp3(wA, wB, t1)
        if (obj.clipMinZ !== undefined && Math.max(p0.z, p1.z) < obj.clipMinZ) continue
        const rad0 = rA + (rB - rA) * t0
        const rad1 = rA + (rB - rA) * t1
        const mid = lerp3(p0, p1, 0.5)

        queue.push({
          layerBand: 1,
          depthKey: this.camera.depthKey(mid.x, mid.y, mid.z),
          draw: (ctx) => this.drawTubeSubsegment(ctx, obj.material, p0, p1, rad0, rad1),
        })
      }
    }
  }

  private drawTubeSubsegment(
    ctx: CanvasRenderingContext2D,
    mat: Material3D,
    p0: Vec3,
    p1: Vec3,
    r0: number,
    r1: number,
  ): void {
    const [x0, y0] = this.camera.project(p0)
    const [x1, y1] = this.camera.project(p1)
    const bodyColor = shadeSurfaceColor(mat, norm3({ x: -0.2, y: 0.35, z: 0.91 }), this.camera)
    const darkRim = shadeSurfaceColor(mat, norm3({ x: 0.3, y: 0.85, z: -0.2 }), this.camera)

    if (Math.abs(r0 - r1) > 0.35) {
      // Sleek tapered 3D capsule hull (e.g. tapered paddle/bat or conical horn)
      const dx = x1 - x0
      const dy = y1 - y0
      const len = Math.hypot(dx, dy) || 1
      const nx = -dy / len
      const ny = dx / len
      const drawHull = (inflate: number, fill: string) => {
        const a0 = Math.max(0.5, r0 + inflate)
        const a1 = Math.max(0.5, r1 + inflate)
        const baseAngle = Math.atan2(ny, nx)
        ctx.beginPath()
        ctx.arc(x0, y0, a0, baseAngle, baseAngle + Math.PI)
        ctx.arc(x1, y1, a1, baseAngle + Math.PI, baseAngle + Math.PI * 2)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      drawHull(0.7, darkRim)
      drawHull(0, bodyColor)
      // Specular crown streak along upper surface
      ctx.beginPath()
      ctx.moveTo(x0 + nx * r0 * 0.35, y0 + ny * r0 * 0.35 - 0.6)
      ctx.lineTo(x1 + nx * r1 * 0.35, y1 + ny * r1 * 0.35 - 0.6)
      ctx.lineCap = 'round'
      ctx.lineWidth = Math.max(1.2, (r0 + r1) * 0.24)
      ctx.strokeStyle =
        mat.kind === 'chrome' || mat.kind === 'metal'
          ? 'rgba(245, 252, 255, 0.72)'
          : 'rgba(255, 255, 255, 0.32)'
      ctx.stroke()
      return
    }

    const rAvg = 0.5 * (r0 + r1)
    ctx.lineCap = 'round'

    // Outer dark bevel
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.lineWidth = rAvg * 2 + 1.3
    ctx.strokeStyle = darkRim
    ctx.stroke()

    // Lit cylindrical core
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.lineWidth = rAvg * 2
    ctx.strokeStyle = bodyColor
    ctx.stroke()

    // Specular highlight filament
    ctx.beginPath()
    ctx.moveTo(x0 - 0.35, y0 - rAvg * 0.36)
    ctx.lineTo(x1 - 0.35, y1 - rAvg * 0.36)
    ctx.lineWidth = Math.max(0.9, rAvg * 0.52)
    ctx.strokeStyle =
      mat.kind === 'chrome' || mat.kind === 'metal' || mat.kind === 'brass'
        ? 'rgba(246, 252, 255, 0.78)'
        : 'rgba(255, 255, 255, 0.28)'
    ctx.stroke()
  }

  private enqueueRibbonSurface(
    obj: Object3D,
    geom: RibbonSurfaceGeometry3D,
    queue: RenderItem3D[],
  ): void {
    const patches = getCompiledRibbon(geom).patches
    const thick = Math.max(0.5, geom.thickness)
    const wallH = geom.sideWallHeight ?? 0
    const wallR = geom.sideWallRadius ?? 2
    const isAcrylic = obj.material.kind === 'acrylic'

    for (const p of patches) {
      const wLA = obj.pointToWorld(p.leftA)
      const wRA = obj.pointToWorld(p.rightA)
      const wRB = obj.pointToWorld(p.rightB)
      const wLB = obj.pointToWorld(p.leftB)
      const upA = norm3(obj.dirToWorld(p.a.up))
      const upB = norm3(obj.dirToWorld(p.b.up))
      const rightMid = norm3(obj.dirToWorld(lerp3(p.a.right, p.b.right, 0.5)))
      const spanWorld = sub3(lerp3(wLB, wRB, 0.5), lerp3(wLA, wRA, 0.5))
      let surfNormal = norm3(cross3(rightMid, spanWorld), lerp3(upA, upB, 0.5))
      if (dot3(surfNormal, lerp3(upA, upB, 0.5)) < 0) surfNormal = scale3(surfNormal, -1)

      const cx = 0.25 * (wLA.x + wRA.x + wRB.x + wLB.x)
      const cy = 0.25 * (wLA.y + wRA.y + wRB.y + wLB.y)
      const cz = 0.25 * (wLA.z + wRA.z + wRB.z + wLB.z)

      queue.push({
        layerBand: 1,
        depthKey: this.camera.depthKey(cx, cy, cz),
        draw: (ctx) => {
          // 1. Physical 3D slab thickness side edges
          const bLA = add3(wLA, scale3(upA, -thick))
          const bLB = add3(wLB, scale3(upB, -thick))
          const bRA = add3(wRA, scale3(upA, -thick))
          const bRB = add3(wRB, scale3(upB, -thick))

          const sideShade = shadeSurfaceColor(obj.material, scale3(rightMid, -1), this.camera)
          for (const edgeQuad of [
            [wLA, wLB, bLB, bLA],
            [wRA, wRB, bRB, bRA],
          ]) {
            traceProjectedPoly(ctx, edgeQuad, this.camera)
            ctx.fillStyle = sideShade
            ctx.fill()
          }

          // 2. Top riding surface quad
          const topQuad = [wLA, wRA, wRB, wLB]
          traceProjectedPoly(ctx, topQuad, this.camera)
          ctx.fillStyle = shadeSurfaceColor(obj.material, surfNormal, this.camera)
          ctx.fill()
          if (isAcrylic) {
            ctx.lineWidth = 0.7
            ctx.strokeStyle = obj.material.edgeColor ?? 'rgba(195, 240, 255, 0.34)'
            ctx.stroke()
          }

          // 3. Optional raised 3D side rails/curbs
          if (wallH > 0) {
            const railMat: Material3D = obj.material.secondaryColor
              ? { kind: 'chrome', color: obj.material.secondaryColor }
              : isAcrylic
                ? { kind: 'chrome', color: '#c9ddf0' }
                : obj.material
            const topLA = add3(wLA, scale3(upA, wallH))
            const topLB = add3(wLB, scale3(upB, wallH))
            const topRA = add3(wRA, scale3(upA, wallH))
            const topRB = add3(wRB, scale3(upB, wallH))
            this.drawTubeSubsegment(ctx, railMat, topLA, topLB, wallR, wallR)
            this.drawTubeSubsegment(ctx, railMat, topRA, topRB, wallR, wallR)
          }
        },
      })
    }
  }

  private enqueueSphere(obj: Object3D, radius: number, queue: RenderItem3D[]): void {
    const wp = obj.worldPosition
    if (obj.clipMinZ !== undefined && wp.z + radius < obj.clipMinZ) return

    queue.push({
      layerBand: 1,
      depthKey: this.camera.depthKey(wp.x, wp.y, wp.z),
      draw: (ctx) => {
        const [sx, sy] = this.camera.project(wp)
        // Use Solenoid's ray-traced steel rasterizer for metallic/chrome/steel spheres when available
        if (
          this._steelDrawer &&
          (obj.material.kind === 'chrome' ||
            obj.material.kind === 'steel' ||
            obj.material.kind === 'metal') &&
          Math.abs(radius - 13.5) < 0.25
        ) {
          const q = obj.worldRotation
          const orientation: Orientation = { w: q.w, x: q.x, y: q.y, z: q.z }
          this._steelDrawer(
            ctx,
            {
              x: wp.x,
              y: wp.y,
              z: wp.z,
              vx: 0,
              vy: 0,
              vz: 0,
              wx: 0,
              wy: 0,
              wz: 0,
              orientation,
            },
            sx,
            sy,
            this.camera.sphereVerticalScale,
          )
          return
        }

        // General 3D physical sphere shader (supports any radius & any Material3D)
        const base = parseColor(obj.material.color)
        const grad = ctx.createRadialGradient(
          sx - radius * 0.34,
          sy - radius * 0.36,
          radius * 0.08,
          sx,
          sy,
          radius,
        )
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)')
        grad.addColorStop(0.32, formatRgba(base.r * 1.15, base.g * 1.15, base.b * 1.15, base.a))
        grad.addColorStop(0.78, formatRgba(base.r * 0.65, base.g * 0.65, base.b * 0.68, base.a))
        grad.addColorStop(1, formatRgba(base.r * 0.28, base.g * 0.3, base.b * 0.36, base.a))
        ctx.beginPath()
        ctx.arc(sx, sy, radius, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.fill()
        ctx.lineWidth = 1
        ctx.strokeStyle = 'rgba(235, 245, 255, 0.5)'
        ctx.stroke()
      },
    })
  }

  private drawDecalObject(
    ctx: CanvasRenderingContext2D,
    obj: Object3D,
    geom: DecalGeometry3D,
  ): void {
    const hw = geom.width * 0.5
    const hh = geom.height * 0.5
    const alpha = clampScalar(obj.material.opacity ?? 1, 0, 1)
    ctx.save()
    ctx.globalAlpha *= alpha

    const traceLocal2D = (pts: readonly Vec2[]) => {
      if (pts.length === 0) return
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        const wp = obj.pointToWorld({ x: pts[i].x, y: pts[i].y, z: 0 })
        const [sx, sy] = this.camera.project(wp)
        if (i === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      }
      ctx.closePath()
    }

    switch (geom.shape) {
      case 'rect': {
        traceLocal2D([
          { x: -hw, y: -hh },
          { x: hw, y: -hh },
          { x: hw, y: hh },
          { x: -hw, y: hh },
        ])
        ctx.fillStyle = obj.material.color
        ctx.fill()
        if (obj.material.edgeColor) {
          ctx.lineWidth = geom.lineWidth ?? 1.2
          ctx.strokeStyle = obj.material.edgeColor
          ctx.stroke()
        }
        break
      }
      case 'diamond': {
        traceLocal2D([
          { x: 0, y: -hh },
          { x: hw, y: 0 },
          { x: 0, y: hh },
          { x: -hw, y: 0 },
        ])
        ctx.fillStyle = obj.material.color
        ctx.fill()
        if (obj.material.edgeColor) {
          ctx.lineWidth = geom.lineWidth ?? 1.2
          ctx.strokeStyle = obj.material.edgeColor
          ctx.stroke()
        }
        break
      }
      case 'arrow': {
        traceLocal2D([
          { x: 0, y: -hh },
          { x: hw, y: hh * 0.35 },
          { x: hw * 0.38, y: hh * 0.35 },
          { x: hw * 0.38, y: hh },
          { x: -hw * 0.38, y: hh },
          { x: -hw * 0.38, y: hh * 0.35 },
          { x: -hw, y: hh * 0.35 },
        ])
        ctx.fillStyle = obj.material.color
        ctx.fill()
        if (obj.material.edgeColor) {
          ctx.lineWidth = geom.lineWidth ?? 1.2
          ctx.strokeStyle = obj.material.edgeColor
          ctx.stroke()
        }
        break
      }
      case 'polygon': {
        if (geom.vertices && geom.vertices.length >= 3) {
          traceLocal2D(geom.vertices)
          ctx.fillStyle = obj.material.color
          ctx.fill()
          if (obj.material.edgeColor) {
            ctx.lineWidth = geom.lineWidth ?? 1.2
            ctx.strokeStyle = obj.material.edgeColor
            ctx.stroke()
          }
        }
        break
      }
      case 'circle':
      case 'ring': {
        const [sx, sy] = this.camera.project(obj.worldPosition)
        const r = Math.min(hw, hh)
        ctx.beginPath()
        ctx.arc(sx, sy, r, 0, Math.PI * 2)
        if (geom.shape === 'circle') {
          ctx.fillStyle = obj.material.color
          ctx.fill()
        }
        ctx.lineWidth = geom.lineWidth ?? 2
        ctx.strokeStyle = obj.material.edgeColor ?? obj.material.color
        ctx.stroke()
        break
      }
      case 'text': {
        if (geom.text) {
          const [sx, sy] = this.camera.project(obj.worldPosition)
          ctx.font = geom.font ?? '600 11px ui-monospace, SFMono-Regular, monospace'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillStyle = obj.material.color
          ctx.fillText(geom.text, sx, sy)
        }
        break
      }
    }
    ctx.restore()
  }

  private drawLightObject(
    ctx: CanvasRenderingContext2D,
    obj: Object3D,
    geom: PointLightGeometry3D,
  ): void {
    const intensity = clampScalar(
      obj.material.emissiveIntensity ?? geom.intensity,
      0,
      2,
    )
    const [sx, sy] = this.camera.project(obj.worldPosition)
    const base = parseColor(obj.material.emissiveColor ?? obj.material.color)
    const r = Math.max(2, geom.radius)

    ctx.save()
    // Unlit bezel housing
    ctx.beginPath()
    if (geom.shape === 'diamond') {
      ctx.moveTo(sx, sy - r)
      ctx.lineTo(sx + r * 0.82, sy)
      ctx.lineTo(sx, sy + r)
      ctx.lineTo(sx - r * 0.82, sy)
      ctx.closePath()
    } else if (geom.shape === 'arrow') {
      const ang = geom.angle ?? -Math.PI * 0.5
      const c = Math.cos(ang),
        s = Math.sin(ang)
      const rot = (lx: number, ly: number): [number, number] => [
        sx + lx * c - ly * s,
        sy + lx * s + ly * c,
      ]
      const pts = [
        rot(r, 0),
        rot(-r * 0.65, -r * 0.72),
        rot(-r * 0.35, 0),
        rot(-r * 0.65, r * 0.72),
      ]
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
      ctx.closePath()
    } else {
      ctx.arc(sx, sy, r, 0, Math.PI * 2)
    }

    ctx.fillStyle = formatRgba(
      base.r * (0.22 + 0.78 * Math.min(1, intensity)),
      base.g * (0.22 + 0.78 * Math.min(1, intensity)),
      base.b * (0.22 + 0.78 * Math.min(1, intensity)),
      0.88,
    )
    ctx.fill()
    ctx.lineWidth = 1.1
    ctx.strokeStyle = 'rgba(8, 16, 28, 0.75)'
    ctx.stroke()

    if (intensity > 0.05) {
      const bloomR = r * (1.8 + intensity * 1.1)
      const glow = ctx.createRadialGradient(sx, sy, r * 0.15, sx, sy, bloomR)
      glow.addColorStop(0, formatRgba(255, 255, 255, Math.min(0.92, intensity * 0.85)))
      glow.addColorStop(0.35, formatRgba(base.r, base.g, base.b, Math.min(0.62, intensity * 0.55)))
      glow.addColorStop(1, formatRgba(base.r, base.g, base.b, 0))
      ctx.beginPath()
      ctx.arc(sx, sy, bloomR, 0, Math.PI * 2)
      ctx.fillStyle = glow
      ctx.fill()
    }
    ctx.restore()
  }
}

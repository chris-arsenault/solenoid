import { chromium } from 'playwright'
import { createServer } from 'vite'
import { describe, expect, it } from 'vitest'
import { Renderer3D } from '../src/engine/renderer3d'
import {
  World3D,
  loftRibbonAlongPath3D,
  quatFromAxisAngle,
  vec3,
} from '../src/engine/world3d'

describe('Renderer3D — continuous 3D depth sorting, materials & live browser <canvas> occlusion', () => {
  it('renders continuous multi-elevation 3D occlusion, createSteel spheres, clipMinZ & 3D rotation in headless Chromium', async () => {
    const server = await createServer({
      server: { host: '127.0.0.1', port: 0 },
      logLevel: 'silent',
      plugins: [
        {
          name: 'renderer3d-test-harness',
          configureServer(srv) {
            srv.middlewares.use('/__renderer3d_test__', (_req, res) => {
              res.statusCode = 200
              res.setHeader('Content-Type', 'text/html')
              res.end('<!doctype html><html><body></body></html>')
            })
          },
        },
      ],
    })
    await server.listen()
    const addr = server.httpServer!.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0
    const browser = await chromium.launch()

    try {
      const page = await browser.newPage()
      await page.goto(`http://127.0.0.1:${port}/__renderer3d_test__`, { waitUntil: 'domcontentloaded' })

      const report = await page.evaluate(async () => {
        const dynImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>
        const worldMod = await dynImport('/src/engine/world3d.ts')
        const renderMod = await dynImport('/src/engine/renderer3d.ts')
        const { World3D, loftRibbonAlongPath3D, quatFromAxisAngle, vec3 } = worldMod
        const { Camera3D, Renderer3D } = renderMod

        const canvas = document.createElement('canvas')
        canvas.width = 400
        canvas.height = 500
        const ctx = canvas.getContext('2d')!

        const world = new World3D({ width: 400, length: 500, backgroundColor: '#070f1c' })
        const camera = new Camera3D({ lift: 0.66 })
        const renderer = new Renderer3D({ camera })

        // 1. Bright green floor decal at z = 0.2, centered at screen pixel (200, 250)
        world.spawn({
          id: 'floor_decal',
          position: vec3(200, 250, 0.2),
          geometry: { kind: 'decal', shape: 'circle', width: 48, height: 48 },
          material: { kind: 'emissive', color: '#00ff44', emissiveIntensity: 1 },
        })

        // 2. Deck sphere at z = 13.5 positioned so its projected center lands at (200, 250):
        // y - 0.66 * 13.5 = 250 => y = 258.91
        const deckBall = world.spawn({
          id: 'deck_ball',
          mobility: 'dynamic',
          position: vec3(200, 258.91, 13.5),
          geometry: { kind: 'sphere', radius: 13.5 },
          material: { kind: 'chrome', color: '#e4eef8' },
        })

        renderer.render(ctx, world)
        const pxBallOverDecal = Array.from(ctx.getImageData(200, 250, 1, 1).data)

        // 3. Add a vivid red opaque 3D bridge at z = 50 crossing over screen (200, 250):
        // y - 0.66 * 50 = 250 => y = 283
        const bridgePath = [vec3(120, 283, 50), vec3(200, 283, 50), vec3(280, 283, 50)]
        world.spawn({
          id: 'mid_bridge',
          geometry: {
            kind: 'ribbonSurface',
            sections: loftRibbonAlongPath3D(bridgePath, 38),
            thickness: 5,
          },
          material: { kind: 'plastic', color: '#ee1122', roughness: 0.5 },
        })

        renderer.render(ctx, world)
        const pxBridgeOverDeckBall = Array.from(ctx.getImageData(200, 250, 1, 1).data)

        // 4. Add a bright gold sphere riding ON TOP of the z = 50 bridge (z = 63.5) at screen (200, 250):
        // y - 0.66 * 63.5 = 250 => y = 291.91
        world.spawn({
          id: 'upper_ball',
          mobility: 'dynamic',
          position: vec3(200, 291.91, 63.5),
          geometry: { kind: 'sphere', radius: 13.5 },
          material: { kind: 'plastic', color: '#ffcc00' },
        })
        renderer.render(ctx, world)
        const pxUpperBallOverBridge = Array.from(ctx.getImageData(200, 250, 1, 1).data)

        // 5. Add a cyan sky-overpass at z = 105 crossing ABOVE the upper ball at screen (200, 250):
        // y - 0.66 * 105 = 250 => y = 319.3
        const skyPath = [vec3(140, 319.3, 105), vec3(200, 319.3, 105), vec3(260, 319.3, 105)]
        world.spawn({
          id: 'sky_overpass',
          geometry: {
            kind: 'ribbonSurface',
            sections: loftRibbonAlongPath3D(skyPath, 34),
            thickness: 5,
          },
          material: { kind: 'plastic', color: '#00ccff', roughness: 0.4 },
        })
        renderer.render(ctx, world)
        const pxSkyOverUpperBall = Array.from(ctx.getImageData(200, 250, 1, 1).data)

        // 6. Test clipMinZ = 0 floor retraction at (80, 120): magenta block sinks to z = -30
        const dropBlock = world.spawn({
          id: 'sinking_block',
          mobility: 'kinematic',
          clipMinZ: 0,
          position: vec3(80, 120, 14),
          geometry: { kind: 'box', halfExtents: vec3(14, 8, 14) },
          material: { kind: 'emissive', color: '#ff00dd', emissiveIntensity: 1 },
        })
        const [bx, by] = camera.project(vec3(80, 120, 14))
        renderer.render(ctx, world)
        const pxBlockUp = Array.from(ctx.getImageData(Math.round(bx), Math.round(by), 1, 1).data)

        dropBlock.setPosition(80, 120, -16) // Top is now at -16 + 14 = -2 <= clipMinZ (0)!
        renderer.render(ctx, world)
        const pxBlockSunk = Array.from(ctx.getImageData(Math.round(bx), Math.round(by), 1, 1).data)

        // 7. Test 3D horizontal-axis spinner plate foreshortening at (320, 120, 25)
        const spinner = world.spawn({
          id: 'spinner_3d',
          mobility: 'kinematic',
          position: vec3(320, 120, 25),
          geometry: { kind: 'box', halfExtents: vec3(16, 1.2, 16) },
          material: { kind: 'emissive', color: '#ff8800', emissiveIntensity: 1 },
        })
        const countOrangePixels = () => {
          const img = ctx.getImageData(295, 80, 50, 55).data
          let count = 0
          for (let i = 0; i < img.length; i += 4) {
            if (img[i] > 180 && img[i + 1] > 80 && img[i + 2] < 60) count++
          }
          return count
        }
        // Rotate around X: +(PI/2 - viewPitch) faces plate normal straight into camera viewDir;
        // -viewPitch turns plate normal perpendicular (edge-on) to camera viewDir!
        const viewPitch = Math.atan(0.66)
        spinner.setRotation(quatFromAxisAngle(vec3(1, 0, 0), Math.PI / 2 - viewPitch))
        renderer.render(ctx, world)
        const uprightArea = countOrangePixels()

        spinner.setRotation(quatFromAxisAngle(vec3(1, 0, 0), -viewPitch))
        renderer.render(ctx, world)
        const edgeOnArea = countOrangePixels()

        void deckBall
        return {
          pxBallOverDecal,
          pxBridgeOverDeckBall,
          pxUpperBallOverBridge,
          pxSkyOverUpperBall,
          pxBlockUp,
          pxBlockSunk,
          uprightArea,
          edgeOnArea,
        }
      })

      // 1. Chrome deck ball occluded the pure #00ff44 floor decal
      expect(report.pxBallOverDecal[0]).toBeGreaterThan(25)
      expect(report.pxBallOverDecal[2]).toBeGreaterThan(45)

      // 2. Red mid-bridge (z=50) occluded the deck ball (z=13.5): R >> G, B
      expect(report.pxBridgeOverDeckBall[0]).toBeGreaterThan(140)
      expect(report.pxBridgeOverDeckBall[0]).toBeGreaterThan(report.pxBridgeOverDeckBall[1] * 3)

      // 3. Gold upper ball (z=63.5) occluded the red mid-bridge (z=50): high R and high G!
      expect(report.pxUpperBallOverBridge[0]).toBeGreaterThan(170)
      expect(report.pxUpperBallOverBridge[1]).toBeGreaterThan(120)

      // 4. Cyan sky-overpass (z=105) occluded the gold upper ball (z=63.5): B > R!
      expect(report.pxSkyOverUpperBall[2]).toBeGreaterThan(150)
      expect(report.pxSkyOverUpperBall[2]).toBeGreaterThan(report.pxSkyOverUpperBall[0] * 2)

      // 5. Sinking block was bright magenta when z = 0..28, and vanished into background when z < 0!
      expect(report.pxBlockUp[0]).toBeGreaterThan(180)
      expect(report.pxBlockSunk[0]).toBeLessThan(30)

      // 6. 3D spinner foreshortens dramatically when rotated edge-on to camera view ray
      expect(report.uprightArea).toBeGreaterThan(report.edgeOnArea * 2.5)
    } finally {
      await browser.close()
      await server.close()
    }
  }, 25000)

  it('also renders cleanly in headless non-DOM mock canvas environments', () => {
    const world = new World3D({ width: 300, length: 400 })
    world.spawn({
      position: vec3(150, 200, 13.5),
      geometry: { kind: 'sphere', radius: 13.5 },
      material: { kind: 'chrome', color: '#dde7f2' },
    })
    world.spawn({
      position: vec3(150, 220, 45),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), 0.3),
      geometry: {
        kind: 'ribbonSurface',
        sections: loftRibbonAlongPath3D([vec3(-40, 0, 0), vec3(40, 0, 0)], 32),
        thickness: 4,
      },
      material: { kind: 'acrylic', color: '#66d9ff', opacity: 0.45 },
    })

    const calls: string[] = []
    const gradientStub = { addColorStop: () => {} }
    const mockCtx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => calls.push('fillRect'),
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      arc: () => {},
      fill: () => calls.push('fill'),
      stroke: () => calls.push('stroke'),
      createRadialGradient: () => gradientStub,
      fillText: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D

    const renderer = new Renderer3D()
    renderer.render(mockCtx, world)
    expect(calls).toContain('fillRect')
    expect(calls.filter((c) => c === 'fill').length).toBeGreaterThan(3)
  })
})

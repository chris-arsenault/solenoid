// Exercise the actual production bundle at its deployment depth, offline.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const browser = await chromium.launch()
const site = await preview({ base: '/solenoid/', preview: { host: '127.0.0.1', port: 0 } })
try {
  const page = await browser.newPage({ hasTouch: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  // Observe the actual output of the Voltaflora worklet before the cabinet mix.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...rest) {
      if (destination instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        window.audible = () => {
          const samples = new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(samples)
          return samples.some((x) => Math.abs(x) > 0.001)
        }
      }
      if (this instanceof AudioWorkletNode && !window.meter) {
        window.meter = this.context.createAnalyser()
        connect.call(this, window.meter)
      }
      return connect.call(this, destination, ...rest)
    }
  })
  await page.goto(site.resolvedUrls.local[0])
  await page.waitForSelector('#goal:not(:empty)')
  const prompt = await page.textContent('#goal')
  assert.match(prompt, /PLUNGE/)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => document.querySelector('#hint').textContent === '100%')
  await page.keyboard.up('Space')
  await page.waitForFunction(
    () => {
      const meter = window.meter
      if (!meter) return false
      const samples = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(samples)
      return samples.some((x) => Math.abs(x) > 0.001)
    },
    null,
    { timeout: 8000 },
  )
  await page.waitForFunction(() => Number(document.querySelector('#score').textContent) >= 75000, null, {
    timeout: 6000,
  })
  // Space throws the actual diverter between Launch and Core capture.
  await page.waitForFunction(() => document.querySelector('#verb').textContent === 'Gate')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => document.querySelector('#goal').textContent === 'RIGHT RAMP TO UPPER')
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('ArrowLeft')
  assert.equal(await page.locator('.banks .active').count(), 2)
  await page.keyboard.up('ArrowLeft')
  await page.keyboard.up('ArrowRight')
  await page.waitForFunction(() => window.audible())
  await page.keyboard.press('p')
  await page.waitForFunction(() => !window.audible())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.tap('#resume')
  await page.waitForFunction(() => window.audible())
  await page.tap('#audio')
  await page.waitForFunction(() => !window.audible())
  await page.tap('#rules')
  assert.ok(await page.locator('dialog').isVisible())
  await page.tap('dialog button')
  await page.locator('.covered').waitFor({ state: 'hidden' })
  await page.reload()
  await page.waitForSelector('#goal:not(:empty)')
  assert.equal(await page.textContent('#audio span'), 'Sound off')
  // Spring travel is meaningful even on touchscreens. A tap can fall short.
  assert.equal(await page.textContent('#hint'), 'Hold to pull')
  await page.tap('#launch')
  await page.waitForFunction(
    () => document.querySelector('#goal').textContent === 'HOLD LONGER TO LAUNCH',
    null,
    { timeout: 4000 },
  )
  await page.waitForFunction(() => !document.querySelector('#launch').disabled)
  assert.equal(Number(await page.textContent('#score')), 0)
  const rect = await page.locator('#field').boundingBox()
  const session = await page.context().newCDPSession(page)
  const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const point = (x, y, id = 1) => ({ x: rect.x + x * rect.width, y: rect.y + y * rect.height, id })
  await touch('touchStart', [point(0.95, 0.82)])
  await touch('touchMove', [point(0.95, 0.97)])
  await page.waitForFunction(() => document.querySelector('#goal').textContent === 'POWER 100%')
  await touch('touchEnd', [])
  await page.waitForFunction(() => Number(document.querySelector('#score').textContent) > 0, null, {
    timeout: 6000,
  })
  await page.waitForFunction(() => document.querySelector('#verb').textContent === 'Gate')
  await page.tap('#launch')
  await page.waitForFunction(() => document.querySelector('#goal').textContent === 'RIGHT RAMP TO UPPER')
  const left = point(0.29, 0.76)
  const right = point(0.71, 0.74, 2)
  await touch('touchStart', [left])
  await touch('touchStart', [left, right])
  assert.equal(await page.locator('.banks .active').count(), 2)
  await touch('touchEnd', [])
  await page.locator('.banks .active').first().waitFor({ state: 'hidden' })
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [768, 1024],
    [500, 400],
    [501, 400],
    [568, 320],
    [844, 390],
    [1024, 768],
    [1280, 720],
    [1280, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    const field = await page.locator('#field').boundingBox()
    assert.ok(Math.abs(field.x + field.width / 2 - width / 2) < 1)
    if (width / height > 9 / 8) assert.ok(field.height > height * 0.98)
    assert.ok((await page.locator('#rules').boundingBox()).height >= 32)
    const clipped = await page.evaluate(() =>
      ['#field', '.controls', '.stats', '#readout', '#goal', '#rules', '#launch'].filter((selector) => {
        const el = document.querySelector(selector)
        const r = el.getBoundingClientRect()
        return (
          r.left < -1 ||
          r.top < -1 ||
          r.bottom > innerHeight + 1 ||
          r.right > innerWidth + 1 ||
          el.scrollWidth > el.clientWidth + 1
        )
      }),
    )
    assert.deepEqual(clipped, [], width + ' × ' + height + ' layout')
  }
  // A slow startup can queue both input edges before the first draw.
  // The spring should still travel the intended distance to the middle star.
  await page.reload()
  await page.waitForSelector('#goal:not(:empty)')
  await page.keyboard.press('ArrowRight')
  await page.evaluate(() => {
    const end = performance.now()
    for (const type of ['keydown', 'keyup']) {
      const event = new KeyboardEvent(type, { code: 'Space' })
      Object.defineProperty(event, 'timeStamp', { value: type === 'keydown' ? end - 580 : end })
      window.dispatchEvent(event)
    }
  })
  await page.waitForFunction(
    () => document.querySelector('#readout').textContent === 'SKILL SHOT 75K',
    null,
    { timeout: 6000 },
  )
  assert.deepEqual(errors, [])
  console.log('Production browser check passed')
} finally {
  await browser.close()
  await site.close()
}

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
      if (this instanceof AudioWorkletNode && !window.meter) {
        window.meter = this.context.createAnalyser()
        connect.call(this, window.meter)
      }
      return connect.call(this, destination, ...rest)
    }
  })
  await page.goto(site.resolvedUrls.local[0])
  await page.waitForSelector('#goal:not(:empty)')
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
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('ArrowLeft')
  assert.equal(await page.locator('.banks .active').count(), 2)
  await page.keyboard.up('ArrowLeft')
  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('p')
  await page.waitForFunction(() => window.meter.context.state === 'suspended')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.tap('#resume')
  await page.waitForFunction(() => window.meter.context.state === 'running')
  await page.tap('#audio')
  await page.tap('#rules')
  assert.ok(await page.locator('dialog').isVisible())
  await page.tap('dialog button')
  await page.locator('.covered').waitFor({ state: 'hidden' })
  await page.reload()
  await page.waitForSelector('#goal:not(:empty)')
  assert.equal(await page.textContent('#audio span'), 'Sound off')
  await page.tap('#launch')
  await page.waitForFunction(() => Number(document.querySelector('#score').textContent) > 0, null, {
    timeout: 6000,
  })
  assert.deepEqual(errors, [])
  console.log('Production browser check passed')
} finally {
  await browser.close()
  await site.close()
}

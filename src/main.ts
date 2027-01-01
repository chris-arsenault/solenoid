import './style.css'
import { Game } from './game'
import { Sound } from './audio'
import { readout, skyline, celebrate } from './display'
import { createView, flash } from './render'

const canvas = document.querySelector<HTMLCanvasElement>('#field')!
const dialog = document.querySelector('dialog')!
const cover = document.querySelector<HTMLElement>('.covered')!
const sound = new Sound()
let clock = 0
const game = new Game((cue, strength, pan, index) => {
  flash(cue, index)
  celebrate(cue, clock)
  sound.play(cue, strength, pan, index)
})

function read(key: string) {
  try {
    return Number(localStorage.getItem('solenoid:' + key)) || 0
  } catch {
    return 0
  }
}
function write(key: string, value: number) {
  try {
    localStorage.setItem('solenoid:' + key, String(value))
  } catch {
    /* A private browser can still play. */
  }
}
let best = read('best')
let muted = !!read('muted')
let paused = false
let last = performance.now()
let remainder = 0
let spring = 0
let pullStart = 0
// Both flipper buttons wind the spring before play. Dragging the real
// shooter bypasses the timed pull and follows the hand directly.
let pulling: 'both' | 'shooter' | null = null
const drawMs = 1400
let drag: number | null = null
const held = new Map<string, string>()
const controls = [...document.querySelectorAll<HTMLButtonElement>('[data-action]')]

function label(selector: string, value: string) {
  const element = document.querySelector(selector)!
  if (element.textContent !== value) element.textContent = value
}
function updateSoundButton() {
  sound.setMuted(muted)
  label('#audio span', muted ? 'Sound off' : 'Sound on')
  document
    .querySelector('#wave')!
    .setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8m3-11q7 7 0 14')
}
function unlock() {
  if (!muted) void sound.unlock().catch((e) => console.error('Sound start failed', e))
}

// Advance to each input edge, including taps shorter than a display frame.
function advance(now: number) {
  const ms = Math.max(0, Math.min(100, now - last))
  last = Math.max(last, now)
  if (paused) return
  remainder += ms
  const ticks = Math.floor(remainder)
  remainder -= ticks
  clock += ticks
  // The player holds a real spring through missed frames. Limit catch-up
  // for physics, but measure the pull between the actual input timestamps.
  if (pulling && drag === null) spring = Math.min(1, Math.max(0, now - pullStart) / drawMs)
  for (let i = 0; i < ticks; i++) game.step(0.001)
}
function action(source: string, name: string, down: boolean, at = performance.now()) {
  if (paused || dialog.open) return
  advance(at)
  if (down) {
    if (held.has(source)) return
    unlock()
    if (name === 'shooter') {
      if (game.gameOver) game.start()
      if (!game.physics.ready || pulling) return
    }
    held.set(source, name)
  } else {
    if (!held.delete(source) || [...held.values()].includes(name)) return
  }
  const flipper = name === 'left' || name === 'right'
  if (flipper) {
    if (down && game.gameOver && game[name === 'left' ? 'right' : 'left']) {
      game.start()
      // Restore the first held switch across the game reset.
      game.flip(name === 'left' ? 'right' : 'left', true)
    }
    game.flip(name, down)
  }
  const handle = flipper ? 'both' : name === 'shooter' ? 'shooter' : null
  if (
    down &&
    !pulling &&
    game.physics.ready &&
    (name === 'shooter' || (flipper && game.left && game.right))
  ) {
    pulling = handle
    pullStart = at
    spring = 0
  }
  if (!down && pulling && handle === pulling) {
    game.launch(spring)
    spring = 0
    drag = null
    pulling = null
  }
  if (down && name.startsWith('nudge')) {
    game.nudge(name === 'nudgeL' ? -1 : name === 'nudgeR' ? 1 : 0)
    if (!game.physics.ready) canvas.animate([{ translate: '0 -4px' }, { translate: '0 0' }], 140)
  }
  for (const btn of controls) if (btn.dataset.action === name) btn.classList.toggle('active', down)
}
function pause(value: boolean) {
  held.clear()
  controls.forEach((el) => el.classList.remove('active'))
  game.flip('left', false)
  game.flip('right', false)
  pulling = null
  drag = null
  spring = 0
  paused = value
  cover.hidden = !value
  sound.setPaused(value)
  last = performance.now()
  label('#pause span', value ? 'Resume' : 'Pause')
  document.querySelector('#pause-icon')!.setAttribute('d', value ? 'M7 5v14l10-7z' : 'M7 5v14M16 5v14')
}
const keys: Record<string, string> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ShiftLeft: 'left',
  ShiftRight: 'right',
  KeyA: 'left',
  KeyD: 'right',
  ArrowDown: 'shooter',
  ArrowUp: 'nudge',
  KeyZ: 'nudgeL',
  KeyX: 'nudgeR',
}
window.addEventListener('keydown', (event) => {
  if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
  const name = keys[event.code]
  if (name) event.preventDefault()
  if (event.repeat) return
  if (event.code === 'KeyP' || event.code === 'Escape') pause(!paused)
  else if (name) action(event.code, name, true, event.timeStamp)
})
window.addEventListener('keyup', (e) => {
  if (held.has(e.code)) action(e.code, held.get(e.code)!, false, e.timeStamp)
})
for (const el of [...controls, canvas]) {
  el.addEventListener('contextmenu', (e) => e.preventDefault())
  el.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    const x = e.offsetX / el.clientWidth
    const name =
      el.dataset.action ??
      (x > 0.89 && (game.physics.ready || game.gameOver) ? 'shooter' : x < 0.5 ? 'left' : 'right')
    action(String(e.pointerId), name, true, e.timeStamp)
    if (el === canvas && name === 'shooter' && pulling && held.has(String(e.pointerId))) drag = e.clientY
  }
  el.onpointermove = (e) => {
    // A single mouse pointer can depress both cabinet switches.
    if (e.pointerType === 'mouse') {
      const side = held.get(String(e.pointerId))
      const both = e.buttons === 3
      if ((side === 'left' || side === 'right') && both !== held.has('secondary'))
        action('secondary', side === 'left' ? 'right' : 'left', both, e.timeStamp)
    }
    if (drag !== null && held.get(String(e.pointerId)) === 'shooter') {
      spring = Math.min(1, Math.max(0, (e.clientY - drag) / (canvas.clientHeight * 0.11)))
    }
  }
  el.onpointerup = el.onlostpointercapture = (e) => {
    if (e.pointerType === 'mouse' && held.has('secondary'))
      action('secondary', held.get('secondary')!, false, e.timeStamp)
    const source = String(e.pointerId)
    if (held.has(source)) action(source, held.get(source)!, false, e.timeStamp)
  }
}
for (const el of controls)
  el.onclick = (e) => {
    if (e.detail === 0) {
      action('enter', el.dataset.action!, true)
      window.setTimeout(() => action('enter', el.dataset.action!, false), 75)
    }
  }
document.querySelector<HTMLButtonElement>('#audio')!.onclick = () => {
  muted = !muted
  write('muted', Number(muted))
  updateSoundButton()
  unlock()
}
document.querySelector<HTMLButtonElement>('#pause')!.onclick = () => pause(!paused)
document.querySelector<HTMLButtonElement>('#resume')!.onclick = () => pause(false)
document.querySelector<HTMLButtonElement>('#rules')!.onclick = () => {
  const previous = paused
  pause(true)
  dialog.showModal()
  dialog.onclose = () => pause(previous)
}
window.addEventListener('blur', () => {
  if (held.size || (!game.physics.ready && !game.gameOver)) pause(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(true)
})

const mode = { phase: 'IN PHASE', surge: 'SURGE', black: 'BLACK START', victory: 'VICTORY' }
function cabinetHint() {
  if (paused) return 'Play paused'
  if (game.gameOver) return 'Hold both to replay'
  if (game.tilted) return 'Tilt'
  if (pulling) return 'Release to plunge'
  if (game.physics.ready) return 'Hold both to plunge'
  if (game.physics.magnet) return 'Both flippers fire'
  if (game.mode === 'phase') return 'Pair the ramps'
  const exit = game.physics.upperRoute ? 'Upper' : 'Lower'
  if (!game.canSelectRoute) return 'Right ramp · ' + exit
  if (game.switchingRoute) return 'Switching ramp…'
  if (game.left && game.right) return 'Right ramp · ' + exit
  return exit + ' · Hold both to switch'
}
function display() {
  const p = game.physics
  if (game.gameOver && game.score > best) {
    best = game.score
    write('best', best)
  }
  label('#score', String(game.score).padStart(8, '0'))
  label('#ball', 'BALL ' + game.ball + '/3')
  label('#bonus', game.mode === 'single' ? 'BONUS ' + game.bonusX + 'X' : mode[game.mode])
  const timer = p.magnet
    ? 'FIRE ' + p.coreTime.toFixed(1)
    : game.pairTime
      ? 'PAIR ' + game.pairTime.toFixed(1)
      : game.lastChance
        ? 'LAST ' + game.lastChance.toFixed(1)
        : game.peakTime
          ? 'PEAK ' + game.peakTime.toFixed(1)
          : ''
  label('#best', timer || 'HI ' + String(Math.max(best, game.score)).padStart(6, '0'))
  const plunge = p.balls.find((b) => !b.auto && b.route === 'launch')
  label(
    '#goal',
    paused
      ? 'PAUSED'
      : pulling
        ? 'POWER ' + Math.round(spring * 100) + '%'
        : plunge
          ? plunge.vy > 0
            ? 'HOLD LONGER TO LAUNCH'
            : 'WATCH THE LIT LANE'
          : game.goal,
  )
  const target = ['LEFT   96-100%', 'MIDDLE   87-89%', 'RIGHT   75-81%']
  label(
    '#readout',
    paused ? game.goal : pulling && game.skill >= 0 ? 'STAR  ' + target[game.skill] : readout(game),
  )
  skyline(game, clock)
  label('#hint', cabinetHint())
  sound.update(game)
}
updateSoundButton()
const view = createView(canvas)
sound.prepare()
const draw = await view
function frame(now: number) {
  advance(now)
  display()
  if (!paused) draw(game, clock, spring)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

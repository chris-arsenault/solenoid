import './style.css'
import { Game } from './game'
import { Sound } from './audio'
import { createView, flash } from './render'

const canvas = document.querySelector('canvas')!
const dialog = document.querySelector('dialog')!
const cover = document.querySelector<HTMLElement>('.covered')!
const launchButton = document.querySelector<HTMLButtonElement>('#launch')!
const sound = new Sound()
const game = new Game((cue, strength, pan, index) => {
  flash(cue, index)
  sound.play(cue, strength, pan)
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
let clock = 0
let last = performance.now()
let remainder = 0
let spring = 0
let pulling = false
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
  if (pulling && drag === null) spring = Math.min(1, spring + ticks / 950)
  for (let i = 0; i < ticks; i++) game.step(0.001)
}
function action(source: string, name: string, down: boolean) {
  if (paused || dialog.open) return
  advance(performance.now())
  if (down) {
    if (held.has(source)) return
    unlock()
    if (name === 'launch') {
      if (game.gameOver) game.start()
      if (!game.physics.ready || pulling) return
      pulling = true
      spring = 0
    }
    held.set(source, name)
  } else {
    if (!held.delete(source) || [...held.values()].includes(name)) return
  }
  if (name === 'left' || name === 'right') game.flip(name, down)
  if (down && name.startsWith('nudge')) {
    game.nudge(name === 'nudgeL' ? -1 : name === 'nudgeR' ? 1 : 0)
    if (!game.physics.ready)
      canvas.animate([{ transform: 'translateY(-4px)' }, { transform: 'translateY(0)' }], 140)
  }
  if (!down && name === 'launch' && pulling) {
    game.launch(spring)
    spring = 0
    drag = null
    pulling = false
  }
  for (const btn of controls) if (btn.dataset.action === name) btn.classList.toggle('active', down)
}
function pause(value: boolean) {
  held.clear()
  controls.forEach((el) => el.classList.remove('active'))
  game.flip('left', false)
  game.flip('right', false)
  pulling = false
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
  Space: 'launch',
  ArrowDown: 'launch',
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
  else if (name) action(event.code, name, true)
})
window.addEventListener('keyup', (e) => {
  if (held.has(e.code)) action(e.code, held.get(e.code)!, false)
})
for (const el of [...controls, canvas]) {
  el.addEventListener('contextmenu', (e) => e.preventDefault())
  el.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    const x = e.offsetX / el.clientWidth
    const name =
      el.dataset.action ?? (x > 0.89 && game.physics.ready ? 'launch' : x < 0.5 ? 'left' : 'right')
    action(String(e.pointerId), name, true)
    if (el === canvas && name === 'launch') drag = e.clientY
  }
  el.onpointermove = (e) => {
    if (drag !== null && held.get(String(e.pointerId)) === 'launch') {
      spring = Math.min(1, Math.max(0, (e.clientY - drag) / (canvas.clientHeight * 0.11)))
    }
  }
  el.onlostpointercapture = (e) => {
    const source = String(e.pointerId)
    if (held.has(source)) action(source, held.get(source)!, false)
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

function display() {
  const p = game.physics
  if (game.gameOver && game.score > best) {
    best = game.score
    write('best', best)
  }
  label('#score', String(game.score).padStart(8, '0'))
  label('#ball', 'BALL ' + game.ball + '/3')
  label('#bonus', game.stage === 'surge' ? 'SURGE' : 'BONUS ' + game.bonusX + 'X')
  label('#best', 'HI ' + String(best).padStart(6, '0'))
  label(
    '#goal',
    paused
      ? 'PAUSED'
      : game.gameOver
        ? 'GAME OVER'
        : pulling
          ? 'POWER ' + Math.round(spring * 100) + '%'
          : game.message || game.goal,
  )
  launchButton.disabled = paused || (!p.ready && !game.gameOver)
  label('#verb', game.gameOver ? 'Replay' : pulling ? 'Release' : 'Launch')
  label(
    '#hint',
    pulling ? Math.round(spring * 100) + '%' : p.ready || game.gameOver ? 'Hold space' : 'In play',
  )
  const speed = Math.max(0, ...p.balls.map((b) => Math.hypot(b.vx, b.vy, b.vz)))
  sound.update(
    game.gameOver
      ? 'over'
      : p.ready
        ? 'idle'
        : game.stage === 'surge'
          ? 'surge'
          : game.stage === 'fuses'
            ? 'run'
            : 'lock',
    game.charge / 10,
    p.magnet,
    Math.min(1, speed / 3000),
  )
}
updateSoundButton()
const draw = await createView(canvas)
function frame(now: number) {
  advance(now)
  display()
  if (!paused) draw(game, clock, spring)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

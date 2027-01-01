// The cabinet operates the switches and plunger. Shot recognition, rules
// and the messages in the score window belong to the table.
interface Machine {
  readonly physics: { readonly ready: boolean }
  readonly gameOver: boolean
  readonly score: number
  readonly left: boolean
  readonly right: boolean
  start(): void
  flip(side: 'left' | 'right', down: boolean): void
  launch(power: number): void
  nudge(direction: number): void
  step(dt: number): void
}

interface AudioControls {
  unlock(): Promise<void>
  setMuted(value: boolean): void
  setPaused(value: boolean): void
  dispose?(): void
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

export function label(selector: string, value: string) {
  const element = document.querySelector(selector)!
  if (element.textContent !== value) element.textContent = value
}

export class Cabinet {
  clock = 0
  paused = false
  spring = 0
  pulling: 'both' | 'shooter' | null = null
  best = 0
  private stopHandle?: () => void
  private active = true

  constructor(
    readonly name: string,
    private readonly sharedPrefix = name,
  ) {}

  private read(key: string, shared = false) {
    try {
      return Number(localStorage.getItem((shared ? this.sharedPrefix : this.name) + ':' + key)) || 0
    } catch {
      return 0
    }
  }
  private write(key: string, value: number, shared = false) {
    try {
      localStorage.setItem((shared ? this.sharedPrefix : this.name) + ':' + key, String(value))
    } catch {
      /* A private browser can still play. */
    }
  }

  stop() {
    this.active = false
    this.stopHandle?.()
    this.stopHandle = undefined
  }

  async run<T extends Machine>(
    game: T,
    sound: AudioControls & { prepare(): void; update(game: T): void },
    createView: (canvas: HTMLCanvasElement) => Promise<(game: T, clock: number, spring: number) => void>,
    display: (game: T, cabinet: Cabinet) => void,
  ) {
    this.stop()
    this.active = true
    this.clock = 0
    this.paused = false
    this.spring = 0
    this.pulling = null
    const canvas = document.querySelector<HTMLCanvasElement>('#field')!
    this.best = this.read('best')
    const events = new AbortController()
    const advance = this.bindControls(game, sound, canvas, events.signal)
    const view = createView(canvas)
    sound.prepare()
    let raf = 0
    this.stopHandle = () => {
      cancelAnimationFrame(raf)
      events.abort()
      sound.dispose?.()
    }
    const draw = await view
    if (!this.active) return
    const frame = (now: number) => {
      if (!this.active) return
      advance(now)
      if (game.gameOver && game.score > this.best) {
        this.best = game.score
        this.write('best', this.best)
      }
      label('#score', String(game.score).padStart(8, '0'))
      display(game, this)
      sound.update(game)
      if (!this.paused) draw(game, this.clock, this.spring)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  private bindControls(
    game: Machine,
    sound: AudioControls,
    canvas: HTMLCanvasElement,
    signal: AbortSignal,
  ) {
    const dialog = document.querySelector('dialog')!
    const cover = document.querySelector<HTMLElement>('.covered')!
    cover.hidden = true
    let muted = !!this.read('muted', true)
    let last = performance.now()
    let remainder = 0
    let pullStart = 0
    // Both flipper buttons wind the spring before play. Dragging the real
    // shooter bypasses the timed pull and follows the hand directly.
    const drawMs = 1400
    let drag: number | null = null
    const held = new Map<string, string>()
    const controls = [...document.querySelectorAll<HTMLButtonElement>('[data-action]')]
    controls.forEach((el) => el.classList.remove('active'))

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
    const advance = (now: number) => {
      const ms = Math.max(0, Math.min(100, now - last))
      last = Math.max(last, now)
      if (this.paused) return
      remainder += ms
      const ticks = Math.floor(remainder)
      remainder -= ticks
      this.clock += ticks
      // The player holds a real spring through missed frames. Limit catch-up
      // for physics, but measure the pull between the actual input timestamps.
      if (this.pulling && drag === null) this.spring = Math.min(1, Math.max(0, now - pullStart) / drawMs)
      for (let i = 0; i < ticks; i++) game.step(0.001)
    }
    const action = (source: string, name: string, down: boolean, at = performance.now()) => {
      if (this.paused || dialog.open) return
      advance(at)
      if (down) {
        if (held.has(source)) return
        unlock()
        if (name === 'shooter') {
          if (game.gameOver) game.start()
          if (!game.physics.ready || this.pulling) return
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
        !this.pulling &&
        game.physics.ready &&
        (name === 'shooter' || (flipper && game.left && game.right))
      ) {
        this.pulling = handle
        pullStart = at
        this.spring = 0
      }
      if (!down && this.pulling && handle === this.pulling) {
        game.launch(this.spring)
        this.spring = 0
        drag = null
        this.pulling = null
      }
      if (down && name.startsWith('nudge')) {
        game.nudge(name === 'nudgeL' ? -1 : name === 'nudgeR' ? 1 : 0)
        if (!game.physics.ready) canvas.animate([{ translate: '0 -4px' }, { translate: '0 0' }], 140)
      }
      for (const btn of controls) if (btn.dataset.action === name) btn.classList.toggle('active', down)
    }
    const pause = (value: boolean) => {
      held.clear()
      controls.forEach((el) => el.classList.remove('active'))
      game.flip('left', false)
      game.flip('right', false)
      this.pulling = null
      drag = null
      this.spring = 0
      this.paused = value
      cover.hidden = !value
      sound.setPaused(value)
      last = performance.now()
      label('#pause span', value ? 'Resume' : 'Pause')
      document
        .querySelector('#pause-icon')!
        .setAttribute('d', value ? 'M7 5v14l10-7z' : 'M7 5v14M16 5v14')
    }
    window.addEventListener(
      'keydown',
      (event) => {
        if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
        const name = keys[event.code]
        if (name) event.preventDefault()
        if (event.repeat) return
        if (event.code === 'KeyP' || event.code === 'Escape') pause(!this.paused)
        else if (name) action(event.code, name, true, event.timeStamp)
      },
      { signal },
    )
    window.addEventListener(
      'keyup',
      (e) => {
        if (held.has(e.code)) action(e.code, held.get(e.code)!, false, e.timeStamp)
      },
      { signal },
    )
    const targets: HTMLElement[] = [...controls, canvas]
    for (const el of targets) {
      el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
      el.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button !== 0) return
          e.preventDefault()
          el.setPointerCapture(e.pointerId)
          const x = e.offsetX / el.clientWidth
          const name =
            el.dataset.action ??
            (x > 0.89 && (game.physics.ready || game.gameOver) ? 'shooter' : x < 0.5 ? 'left' : 'right')
          action(String(e.pointerId), name, true, e.timeStamp)
          if (el === canvas && name === 'shooter' && this.pulling && held.has(String(e.pointerId)))
            drag = e.clientY
        },
        { signal },
      )
      el.addEventListener(
        'pointermove',
        (e) => {
          // A single mouse pointer can depress both cabinet switches.
          if (e.pointerType === 'mouse') {
            const side = held.get(String(e.pointerId))
            const both = e.buttons === 3
            if ((side === 'left' || side === 'right') && both !== held.has('secondary'))
              action('secondary', side === 'left' ? 'right' : 'left', both, e.timeStamp)
          }
          if (drag !== null && held.get(String(e.pointerId)) === 'shooter') {
            this.spring = Math.min(1, Math.max(0, (e.clientY - drag) / (canvas.clientHeight * 0.11)))
          }
        },
        { signal },
      )
      const releasePointer = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && held.has('secondary'))
          action('secondary', held.get('secondary')!, false, e.timeStamp)
        const source = String(e.pointerId)
        if (held.has(source)) action(source, held.get(source)!, false, e.timeStamp)
      }
      el.addEventListener('pointerup', releasePointer, { signal })
      el.addEventListener('lostpointercapture', releasePointer, { signal })
    }
    for (const el of controls)
      el.addEventListener(
        'click',
        (e) => {
          if (e.detail === 0) {
            action('enter', el.dataset.action!, true)
            window.setTimeout(() => action('enter', el.dataset.action!, false), 75)
          }
        },
        { signal },
      )
    document.querySelector<HTMLButtonElement>('#audio')!.addEventListener(
      'click',
      () => {
        muted = !muted
        this.write('muted', Number(muted), true)
        updateSoundButton()
        unlock()
      },
      { signal },
    )
    document
      .querySelector<HTMLButtonElement>('#pause')!
      .addEventListener('click', () => pause(!this.paused), { signal })
    document
      .querySelector<HTMLButtonElement>('#resume')!
      .addEventListener('click', () => pause(false), { signal })
    document.querySelector<HTMLButtonElement>('#rules')!.addEventListener(
      'click',
      () => {
        const previous = this.paused
        pause(true)
        dialog.showModal()
        dialog.onclose = () => pause(previous)
      },
      { signal },
    )
    window.addEventListener(
      'blur',
      () => {
        if (held.size || (!game.physics.ready && !game.gameOver)) pause(true)
      },
      { signal },
    )
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) pause(true)
      },
      { signal },
    )

    label('#pause span', 'Pause')
    document.querySelector('#pause-icon')!.setAttribute('d', 'M7 5v14M16 5v14')
    updateSoundButton()
    return advance
  }
}

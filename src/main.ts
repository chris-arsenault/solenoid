import './style.css'
import { Cabinet, label } from './engine/cabinet'
import { Game as SolenoidGame } from './tables/solenoid/game'
import { Sound as SolenoidSound } from './tables/solenoid/audio'
import { display as solenoidDisplay, celebrate as solenoidCelebrate } from './tables/solenoid/display'
import { createView as solenoidView, flash as solenoidFlash } from './tables/solenoid/render'
import { Game as BergGame } from './tables/aurora-berg/game'
import { Sound as BergSound } from './tables/aurora-berg/audio'
import { display as bergDisplay, celebrate as bergCelebrate } from './tables/aurora-berg/display'
import { createView as bergView, flash as bergFlash } from './tables/aurora-berg/render'
import { auroraBergRules } from './tables/aurora-berg/rules'

type TableId = 'solenoid' | 'aurora-berg'

const rulesBody = document.querySelector<HTMLElement>('#rules-body')!
const solenoidRules = rulesBody.innerHTML
const canvas = document.querySelector<HTMLCanvasElement>('#field')!
const matrix = document.querySelector<HTMLCanvasElement>('#matrix')!
const tableButton = document.querySelector<HTMLButtonElement>('#table')!

let currentCabinet: Cabinet | null = null
let activeId: TableId =
  new URLSearchParams(window.location.search).get('table') === 'aurora-berg'
    ? 'aurora-berg'
    : 'solenoid'

async function mount(id: TableId) {
  currentCabinet?.stop()
  activeId = id
  document.body.dataset.table = id
  document.title = id === 'aurora-berg' ? 'Aurora Berg · Solenoid Pinball' : 'Solenoid Pinball'
  rulesBody.innerHTML = id === 'aurora-berg' ? auroraBergRules : solenoidRules
  label('#table span', id === 'aurora-berg' ? 'Solenoid' : 'Aurora Berg')
  canvas.width = id === 'aurora-berg' ? 990 : 939
  canvas.height = id === 'aurora-berg' ? 1860 : 1770
  canvas.getContext('2d')?.setTransform(1, 0, 0, 1, 0, 0)
  matrix.getContext('2d')?.clearRect(0, 0, matrix.width, matrix.height)

  if (id === 'aurora-berg') {
    const sound = new BergSound()
    const cabinet = new Cabinet('solenoid:aurora-berg', 'solenoid')
    currentCabinet = cabinet
    const game = new BergGame((cue, strength, pan, index) => {
      bergFlash(cue, index)
      bergCelebrate(cue, cabinet.clock)
      sound.play(cue, strength, pan, index)
    })
    await cabinet.run(game, sound, bergView, bergDisplay)
  } else {
    const sound = new SolenoidSound()
    const cabinet = new Cabinet('solenoid')
    currentCabinet = cabinet
    const game = new SolenoidGame((cue, strength, pan, index) => {
      solenoidFlash(cue, index)
      solenoidCelebrate(cue, cabinet.clock)
      sound.play(cue, strength, pan, index)
    })
    await cabinet.run(game, sound, solenoidView, solenoidDisplay)
  }
}

tableButton.addEventListener('click', () => {
  const next: TableId = activeId === 'solenoid' ? 'aurora-berg' : 'solenoid'
  const url = new URL(window.location.href)
  if (next === 'solenoid') url.searchParams.delete('table')
  else url.searchParams.set('table', next)
  window.history.replaceState(null, '', url)
  void mount(next)
})

await mount(activeId)

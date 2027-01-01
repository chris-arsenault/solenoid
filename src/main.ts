import './style.css'
import { Cabinet } from './engine/cabinet'
import { Game } from './tables/solenoid/game'
import { Sound } from './tables/solenoid/audio'
import { display, celebrate } from './tables/solenoid/display'
import { createView, flash } from './tables/solenoid/render'

const sound = new Sound()
const cabinet = new Cabinet('solenoid')
const game = new Game((cue, strength, pan, index) => {
  flash(cue, index)
  celebrate(cue, cabinet.clock)
  sound.play(cue, strength, pan, index)
})

await cabinet.run(game, sound, createView, display)

# Solenoid Pinball

A lightning storm has knocked out the power station. Repair Hydro, Relay and Grid, take a gold jackpot in Surge, then use the magnetic Core to bring the city back online.

A game has three paid turns and can earn one reserve ball. Restored sectors, progress on unfinished repairs, locked balls and lit protection carry over. The machine keeps your high score and sound preference in this browser.

Follow the numbered lamps above the slings. **4 seals in any order → Shoot Core → Restore power.** The four badges show which repairs you’ve made. The flashing shot and display suggest where to aim next.

## Controls

| Action | Keyboard | Touch or mouse |
| --- | --- | --- |
| Pull the spring | Hold both flippers or ↓, then release | Hold both flippers or drag down the shooter |
| Left / right flippers | ← / →, Shift keys or A / D | Press either side of the table or the cabinet buttons |
| Choose the right ramp exit | Hold both for ½ second before shooting | Hold both sides for ½ second before shooting |
| Fire the Core | Press both flippers | Press both sides together |
| Nudge | ↑, Z for left, X for right | Press Nudge |
| Pause | P or Escape | Press Pause |
| New game after game over | Hold both flippers, then release | Hold both flippers, then release |

With a mouse, hold a flipper and add the second mouse button to press both. Right controls both right flippers. Catch a slow return by holding up the receiving bat. Release to let the ball roll toward the tip, then flip again to shoot. Nudge sparingly. A tilt disables the coils and forfeits the turn bonus. Opening the rules pauses play.

## Opening shots

Before the plunge, flip to move the skill star. Hit its lane for 75,000. The chosen lane also changes the machine, even if you miss the star. Use these draw percentages as a guide for a clean plunge. A weak pull can roll back to the spring. Let the rod settle before trying again.

| Power | Destination | Setup |
| --- | --- | --- |
| 62–73% | Upper right flipper | Shoot across to Dispatch for Relay |
| 75–81% | Right lane | Send the next right ramp to the upper flipper |
| 87–89% | Center lane | Arm the left outlane kickback |
| 96–100% | Left lane | Add four jet charges |

For a controlled start, pull to about 65%. As the ball rolls almost halfway down the upper flipper, press right. Hold through the shot to Dispatch and catch its kickout on the lower right flipper. Now you can choose when to release for your first ramp shot.

In play, flipping shifts the lit A-M-P letters across the top lanes. Completing the set advances the turn bonus up to 5×. The first ten seconds of a turn protect one drain. Watch the Shoot Again lamp.

## Choose your route

| Seal | How to light it | Advantage in Surge |
| --- | --- | --- |
| Hydro | Alternate ramps four times. Start on either side. | Right ramp can collect the right jackpot. |
| Relay | Feed the upper right flipper and flip across to Dispatch twice. A miss into the left bank earns half a delivery. | Left orbit can collect the left jackpot. |
| Grid | Fire the Core into each side bank, or light all four letters on each side. | Dispatch substitutes for one missing jackpot per pair. |
| Surge | Drop three fuses and put two balls into the open rack. Shoot the Core, then collect a gold jackpot. | With all four seals lit, the next single-ball Core shot starts Black Start. |

**Hydro.** A ramp normally feeds the lower flipper on its own side. Use it to shoot the other ramp. A quick transfer earns a rising combo. After four transfers, cash Peak Load on the right orbit before the value falls. Further transfers buy time and raise the award.

**Relay.** Feed the high right flipper from the left orbit or the right ramp. Flip right as the ball reaches the high bat to shoot across to Dispatch. Dispatch kicks the ball toward the lower right flipper.

**Right ramp shot.** Hold the right flipper up to catch a slow return and let the ball settle. Release and tap again as the ball reaches the amber stripe just short of halfway along the bat. From a left cradle use the stripe near the tip. On a moving left return, flip earlier as the ball enters the outer third of the bat.

**Right ramp gate.** Amber LOWER returns to the right inlane. Cyan UPPER feeds the high flipper once, then resets to LOWER. Both exits count for Hydro. The right lane on the plunge, a complete right orbit and powering the right Grid each select UPPER. To override that route, hold both flippers for half a second before shooting. Release either flipper and take as long as you like to aim. The selection survives misses and rollbacks until the next right ramp crest. Hold both again to change it. The blade locks until the ball clears it. In Phase keeps the gate on LOWER. When the Core holds a ball, press both flippers to fire.

**Grid.** Tap the right flipper to move the lit letters on both banks one step along G → R → I → D → G. Tap left to reverse. If the ball keeps hitting the same target, shift an unlit letter into its path. Completing all four on a side powers that bank. The lightning bolts keep track of powered banks.

For a shortcut, watch the Core sweep. It resumes where the previous shot left it. It fires automatically on the third reversal if you wait. Fire as the barrel lines up with the bank you want. An automatic ejection can hit a letter but only a manual shot can power a whole side. Power left for kickback and right for UPPER.

### Two different multiballs

**In Phase** is an optional two-ball mode. The eight lamps below the jets show charge. Each jet hit adds one, the left plunge lane adds four, and powering right Grid or an already protected left Grid adds two. At eight, take the flashing right orbit through a top lane, then shoot Dispatch. This spends the charge. STORED means the next shot will wait for regular single-ball play with a spare available. Consider taking it before your second lock. With two balls in play, shoot one ramp to park its ball at the magnet. A hard shot can carry through the field. Get the other ball over the opposite ramp in six seconds. A drain, timeout or same-side shot frees the first ball. Pair twice in one run to earn the reserve. A previously locked ball stays in the rack.

**Surge** starts when the Core releases the two locks. The left ramp and right orbit pay from the start. Repairs open the additional shots above, even during multiball. Collect one jackpot per side, then shoot the Core and fire at the side you collected last for a triple Super. A hit relights both sides. If multiball ends with a survivor and no jackpot, take a gold shot within ten seconds for Last Chance.

### Black Start

Shoot the Core with all four seals lit. Ground both side banks. Take the flashing ramp on the side grounded last, or make an upper-flipper delivery to Dispatch. Shoot the Core and fire at the flashing bank opposite the selected ramp. A single ball can finish the job. Losing the turn keeps your place. Restoring the city opens another cycle.

## Run and verify

Use Node 24 and pnpm 10. Sound starts on the first input on localhost or HTTPS.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

```sh
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:browser
```

The browser check serves the production build under `/solenoid/` and checks actual Voltaflora output, scoring, keyboard, multitouch, pause, mute persistence and layout. The Frontier Arcana workflow publishes only `dist/` on a push to main. Keep resource paths relative and browser storage keys prefixed with `solenoid:`.

## Inside the cabinet

[main.ts](src/main.ts) wires Solenoid to the [cabinet](src/engine/cabinet.ts), which handles input timing, the fixed simulation step, pause and local records. The [shared audio code](src/engine/audio.ts) manages the Voltaflora Rig and cabinet sounds. Solenoid selects cues and controls the arrangement.

A second table can import parts directly from [src/engine](src/engine) and assemble them in TypeScript. For example, the [bumper](src/engine/mechanisms.ts) handles rebound and coil recovery. [Solenoid](src/tables/solenoid/physics.ts) uses the table layout to place each bumper, decides when it has power and sends the switch to its own rules. The same split applies to [rail clearance](src/engine/rails.ts), [ramp surfaces](src/engine/ramps.ts) and [magnetic forces](src/engine/magnet.ts). Solenoid owns the fork, locks, Core and shot sequences.

### Solenoid

- [Table geometry](src/tables/solenoid/table.ts) and [elevated tracks](src/tables/solenoid/ramps.ts) supply both collision and drawing data. Coordinates are millimetres, X right, Y downhill and Z normal to a 6.5° deck. The fixed camera looks down over the flippers. Ramps, supports, flippers and their shadows use projected heights.
- The [steel renderer](src/engine/steel.ts) shades a sphere from the cabinet lights and a reflection of the static playfield. The engraved bands follow the ball’s [physical rotation](src/engine/orientation.ts), including skids and changes of axis.
- [Physics](src/tables/solenoid/physics.ts) advances one millisecond at a time. [Contact impulses](src/engine/contact.ts) account for spin, surface motion and friction. The flippers accelerate through their stroke. Raised runs use sloping surfaces, guard wires, gravity, speed-sensitive brakes and a physical fork.
- [Flippers](src/engine/flipper.ts) model the rotating inertia of each bat and linkage, coil current, hold torque, return spring and end stops. Impact changes the bat’s angular velocity and the steel’s motion and spin. The [plunger](src/engine/plunger.ts) accelerates a 105 g shaft into an 80 g ball. A weak return can compress the spring again.
- [Deck contact](src/engine/deck.ts) includes rolling resistance, a shallow bow in the wood and local slopes at four lamp inserts. A ramp magnet pulls on the moving ball as its coil energizes. The ball can escape, get knocked loose or settle and roll away when current decays.
- These are tuned models. The Core still centers and seats a slow ball, the blade switches between two positions, and the kickback and ejectors set outgoing velocities.
- [Rules](src/tables/solenoid/game.ts) receive ball-specific switches. Three balls share the trough, shooter, field, locks and temporary holds. The [playfield](src/tables/solenoid/render.ts) and [backbox](src/tables/solenoid/display.ts) show live hardware and scoring state.
- The [original score](src/tables/solenoid/audio/induction.vf) runs through the [Voltaflora Rig](src/tables/solenoid/audio.ts) in the browser. Eight bars of syncopated lead in F♯ Dorian give way to longer notes over a half-time beat in A major. Both phrases return a whole step higher. The Core sweeps the lead across the stereo field. Charge and speed open the bass filter while easing back its level. Cabinet impulses and the Rig share the same output.
- See the [production comparison](docs/production.md), [scaled layout study](docs/layout-study.md), [progression study](docs/progression-study.md), [playtesting results](docs/playtesting.md) and [original cabinet illustrations](ART.md). The studies record the design before physical calibration.

# Solenoid Pinball

A single-player pinball machine set in a hydroelectric station during a lightning storm. Use the backbox for the next objective and the lit inserts to pick a shot. Each game starts with three balls. High score and mute preference stay in the browser.

## Play

Hold Space or the Launch button to compress the spring, then release. You can also drag down along the plunger. A full plunge reaches the left skill lane. Try a shorter pull as the flashing lane moves across the top on later balls.

- Use the left and right arrows, Shift keys, A and D, or the two sides of the playfield to flip. Hold a flipper up to cradle a slow return. The flippers also rotate the lit top lanes.
- Nudge with the up arrow or Z and X. Repeated nudging trips the tilt switch. P or Escape pauses the machine.
- Drop all four fuses, shoot the magnetic core, climb the right ramp and return to the core. The first lock is credited electronically and the magnet ejects the ball. The second starts three-ball Surge.
- During Surge, chase the orbit and ramp jackpots in order, then shoot the core for triple the pot. Fuses add 25,000 each. The jackpot sequence repeats until one ball remains.
- Ten bumper hits light the core for double scoring. Alternate orbit and ramp within six seconds to score combos. Three combos earn an extra ball once per game. Completing the top lanes raises the end-of-ball multiplier up to 5×.

## Run and verify

Use Node 24 and pnpm 10. On localhost or HTTPS the first game input starts audio.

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

The browser check starts a temporary local server for the built game at `/solenoid/` and checks the Voltaflora worklet, scoring, controls and mute persistence. A push to main sends only `dist/` to Frontier Arcana through the reusable publishing workflow.

## Table and sound

`src/table.ts` defines the inclined deck in millimetres. X goes right, Y goes toward the drain, and Z is distance above the deck. The fixed camera projects this geometry onto a canvas. `src/physics.ts` steps every millisecond, resolving spin, surface friction, moving flippers and ball contacts. The ramp uses the same cross sections for collision and drawing. Weak shots can reverse direction, and balls on the return can pass above other balls.

Switch events drive `src/game.ts`. `src/audio/induction.vf` is the original Voltaflora project. Its Rig moves between idle, play, lock, Surge and game-over sections. Ball velocity and accumulated charge open the bass filter, the magnet adds a layer and switches trigger tuned bells. Cabinet impacts use synthesized buffers in the same audio context.

The cabinet illustrations and generation prompts are documented in [ART.md](ART.md).

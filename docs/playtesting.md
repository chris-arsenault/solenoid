# Playing the production table

These results come from scripted input, including two runs in the browser from a fresh game. The tests exercise timing, reachability and reliability. Human learning time, reaction to the sound mix and play on physical phones remain open.

## Flipper controls and physical mechanisms

Two fresh production runs in Chromium used only the left and right flipper keys, including pulling the shooter and firing the Core. Both used a controlled clock. A desktop run restored the city with 12,972,250 points and matched 46 score checkpoints. A portrait run started In Phase three times, earned a reserve and matched all 54 Chromium reference scores. The [shorter automated replay](../tests/play.test.ts) links a soft plunge, an upper delivery, a cradle, four alternating ramp shots and a fired bank.

The long portrait run first diverged from the Node reference at score checkpoint 50. Running the simulation alone in both engines with identical controls showed small floating-point differences in steel velocity before the trajectories separated. The two engines reached different scores. For the portrait retry, the reference came from the isolated simulation running in Chromium. Cross-engine frame-exact replay is not guaranteed.

- The [flipper tests](../tests/flipper.test.ts) check coil rise and hold, recoil, angular momentum and backspin. A sweep from each inlane at 575 mm/s found shots for both ramps, both orbits, the Core, drops and the jet passage.
- The [plunger tests](../tests/plunger.test.ts) check stroke time, spring work, recoil, automatic feeds and marginal shots. All 1,401 integer millisecond holds from zero to full draw either entered play or returned to the shooter. The power guide is approximate.
- The [ramp tests](../tests/ramps.test.ts) send the same approach down either branch by holding a flipper during the climb. The [magnet tests](../tests/magnets.test.ts) exercise field buildup, escape, knockout and simultaneous arrivals. A sweep of 2,100 entries included 1,640 captures, 391 escapes and 69 shots that never reached the magnet. After release, each ball that reached the field passed its inlane with one ramp credit.
- All 600 simulated games reached game over. The run included 200 games with no flips and two groups of 200 with randomized reactions. In Phase started in 140 games and Surge in 33. Six games reached Black Start and two restored the city. These are automated stress results.

## Earlier cabinet tests

The remaining results describe the preceding mechanical model and controls. They provide a baseline for comparison. The endurance run predates the flipper, shooter, magnet and deck changes.

## How often did the action open up?

Two batches of simulated games used real ball positions and controls. A player polled every 12 ms and pressed for 84 ms after a randomized delay. One waited for the ball to get close to the bat. Another reacted from farther upfield with more delay. Both fired the Core after a random wait. A third stressed tilt and the passive return of steel with frequent nudges. Each game had a 900-second ceiling. All 12,300 reached game over, covering 332.68 hours on the simulation clock.

| Inputs | Games | Median duration | Median score | Both ramps | Any repair | Either multiball |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Close, 6–59 ms | 4,900 | 99.54 s | 1,104,500 | 3,037 | 2,301 | 1,808 |
| Earlier, 6–175 ms | 4,900 | 103.17 s | 1,226,250 | 3,148 | 2,587 | 1,744 |
| Tilt stress | 2,500 | 28.30 s | 160,750 | 90 | 15 | 16 |

Of the 9,800 games without deliberate nudging, 3,027 started In Phase and 972 started Surge. Some games reached both. 937 collected a jackpot, 169 collected a Super, 130 reached Black Start and 30 restored the city.

In a separate comparison, six strategies used the same 150 launch seeds. The reactive players sampled every 16 ms and waited 110–210 ms to flip. Aiming the Core at either bank completed Grid in 80 games. Following the called bank completed it in 134. Their respective median scores were 1,842,750 and 2,085,375. Rhythmic flipping of both bats scored a median 1,014,500. That comparison stopped at 480 seconds, which cut one rhythmic game short.

## What broke during testing

- Two balls could jam behind the Core during Super. The replacement V-shaped backrest leaves incoming steel on the open side of the magnet. The [collision regression](../tests/physics.test.ts) replays the incident, its mirror and another arrival while the socket is occupied. The table then cleared 6,000 paired approaches and the games above.
- The green sight could point to the wrong side for Super. The sight and display now share a bank call. A sweep with the upper bat resting, raised or moving fired 1,467 green shots. All hit the indicated bank.
- The first sound unlock could steal time from the plunger. Loading the Rig during artwork preparation and measuring the actual input timestamps brought all twelve cold keyboard and touch pulls within 1 ms of the intended duration.
- The original Rig startup accepted state changes while repeating the initial pattern. Starting the worklet and then loading the Bench sequence retained the pattern bank. The browser tests and separate stereo captures checked actual output, including the pulse indicating which ramp will complete a pair.

## Browser checks

The packaged site ran under `/solenoid/` on headless Linux with an audio sink. Chromium, Firefox and WebKit produced Voltaflora worklet output after user interaction, registered simultaneous flips and handled pause, resize, resume and the rules dialog. Chromium also exercised a short plunge, a spring drag, a delayed pair of input events and two fingers on the table. See the [production browser check](../tests/browser.mjs).

During a short 1536 × 864 desktop run with sound, Chromium averaged 60 fps, Firefox 58 and WebKit 23. The lower WebKit frame rate can make precise shots harder. These figures depend on the host and rendering backend. They do not measure iPhone or Mac performance.

### Continuous play

A 150-minute Chromium run on the real animation clock switched between desktop and phone viewports about every six minutes. The test observed the balls and Core angle to choose keyboard presses, varied the reaction delay, nudged occasionally and restarted games after the final ball. It recorded 539,851 frames and 41 completed games. Across the session it observed 32 In Phase starts, 19 Surges, 16 Supers and seven city restorations. There were no detected stalls, escaped balls or browser errors.

All 300 reporting windows contained signal from the Voltaflora worklet and the combined output. Median frame rate was 60 fps and the lowest window averaged 58.4. Sampled JavaScript heap usage ranged from 8 to 20 MiB. This run used a test build that exposed game state for observation. The shipping bundle has no such access.

### Pause and resume

A WebKit retest after the continuous run exposed a freeze when closing the rules and resuming a suspended audio context. Removing the blur alone still reproduced the freeze. The final pause handler freezes the playfield and silences the master output while the Rig keeps time. A separate test opened and closed the rules 50 times per browser in Chromium, Firefox and WebKit. Each run included 25 cycles with sound enabled and 25 muted. All 150 cycles returned to play. The production browser test now measures output at the destination as well as at the worklet.

# Playing the production table

These results come from scripted input, including two runs in the browser from a fresh game. The tests exercise timing, reachability and reliability. Human learning time, reaction to the sound mix and play on physical phones remain open.

## Right ramp, Core and score

The right ramp entrance flares from 48 mm to 86 mm at the lip. In a sweep of 2,665 left inlane feeds and flip timings, the previous 70 mm entrance accepted 65 shots and the new one accepted 101. The adjacent Jets and orbit shots remained open. A short tap from a settled right cradle worked 582–678 ms after release. Holding the button also moves the upper flipper and narrows the window. The amber bands account for the height difference between the ball center and the flipper cap. Across 15 return speeds per side, all 270 simulated shots from a settled cradle made the ramp with 0, 8 or 17 ms of delay after visual alignment and presses of 78, 120 or 400 ms.

In 160 matched games with the reactive controller described below, right ramps rose from 1.55 to 2.39 per minute and Hydro completions from 60 games to 84. Surge starts fell from 25 games to 18. All 160 games finished on both tables. These comparisons include the effects of moving the insert contours and changing the Core.

The [Core tests](../tests/physics.test.ts) cover three successive timeouts and a manual shot partway through a sweep. Automatic shots now alternate banks if left alone. After a manual shot the motor resumes from that angle, with 3 to 4.5 seconds until automatic release. In Chromium the desktop replay matched all 56 score checks and restored the city with three Supers and 15,466,250 points. The portrait replay matched 47 checks, made four In Phase pairs and reached 3,724,320. Both sent flipper keys on a controlled clock.

The score draws on [Koji Kondo’s discussion of contrasting motifs and responses to game events](https://lcweb2.loc.gov/static/programs/national-recording-preservation-board/documents/koji-kondo-interview.pdf#page=3). A real-time capture of the Chromium output with staged game states checked the eight-bar sections. The first downbeats moved through F♯ Dorian, A major, G♯ Dorian and B major. Claiming a seal and locking a ball changed the accompaniment without restarting the tune. The [audio tests](../tests/audio.test.ts) check the key of every instrument, including the switch bells.

## Previous shot flow, instructions and perspective

The numbered lamps in the middle show the long goal. Read across the four badges to see which repairs are still open. A pulsing arrow and the first display line call a useful shot. The second line reports progress or a limited-time opportunity. This division draws on the [seven modes around the Enterprise on Williams’ 1993 playfield](https://pinballrebel.com/game/pins/sttng2/star_trek_the_next_generation_pinball_2.htm) and [Sega’s 1997 beginner instructions, page 1](https://www.pinballrebel.com/pinball/cards/Sega/Sega_Starship_Troopers_755-5159-XX.pdf#page=1), which point players toward flashing shots and the dot display. The three steps are Solenoid’s own wording.

The [cabinet replay](../tests/play.test.ts) selects Upper from a right cradle by holding both buttons for 600 ms. It releases the left button, waits a second, releases the right and shoots the left ramp before taking the right one. The [fork tests](../tests/ramps.test.ts) also check a rollback, traffic below the blade and the motor interlock. Keyboard and two-finger selection run against the built site in the [browser test](../tests/browser.mjs).

### Matched games

The same 160 seeds ran on the previous table and this revision. The controller sampled ball positions every 12 ms, scheduled flipper presses with a random 6–175 ms delay and held for about 84 ms. It fired the Core after a random wait. All games finished. Rates use total simulated minutes, since the two runs lasted 366.2 and 313.7 minutes respectively.

| Event per minute | Before | Current |
| --- | ---: | ---: |
| Left Dispatch catch | 5.68 | 2.57 |
| Core catch | 3.32 | 2.11 |
| Sling kick | 25.53 | 11.15 |
| Left lower bat contact | 11.49 | 20.03 |
| Right lower bat contact | 19.28 | 20.60 |

Median game length fell from 129 to 106 seconds. Hydro completions rose from 39 to 60 games and Surge starts from 9 to 25. Fewer games completed Relay (14 to 10) or Grid (82 to 52), and In Phase starts fell from 68 games to 14. These are untargeted reactions. The controller never held both flippers long enough to preselect a ramp.

### Ramp poles and rolling steel

Of 5,330 inlane feed and flip combinations, 136 made the opposite ramp with In Phase magnets enabled. On the west ramp 13 of 71 continued past the pole. On the east ramp 7 of 65 continued. The [magnet tests](../tests/magnets.test.ts) reproduce a catch and an escape from the same feed on each side. Across 1,470 staged two-ball trials, both shots scored their ramp once each. All 270 controlled approaches in the 2.2–2.6 m/s group paired. On 30 simultaneous or staggered 3.6 m/s approaches both balls ran through without a pair.

The [rotation tests](../tests/steel.test.ts) cover sliding, airborne spin and changes of axis. In a staged Chromium frame a stationary sphere changed 399 red-channel samples by more than ten levels after a quarter turn, and zero after a full turn. Visual review checked ten positions at 1440 × 900 and 390 × 844, including steel under the wireforms. Only the structure directly across the ball fades.

### Cabinet replays

The first desktop attempt using a Node-generated trajectory diverged at the fifth score check. The production runs below use reference controls found in Chromium with the same two-button plunge as the cabinet. The search can look ahead and choose millisecond inputs. The replays send only flipper key events on a controlled clock. Audio runs separately in the real-time browser test.

The desktop game matched 47 score checks and reached City Restored at 9,592,000 after Surge and a Super Jackpot. The portrait game matched 56 checks, started In Phase four times, made six pairs and earned the reserve ball. Its final checkpoint was 4,003,880 with the ball still live.

## Previous flipper and plunger pass

The following results predate route preselection, the narrower pole faces and the new sling geometry.

Two fresh production runs in Chromium used only the left and right flipper keys, including pulling the shooter and firing the Core. Both used a controlled clock. A desktop run restored the city with 12,972,250 points and matched 46 score checkpoints. A portrait run started In Phase three times, earned a reserve and matched all 54 Chromium reference scores. The [shorter automated replay](../tests/play.test.ts) links a soft plunge, an upper delivery, a cradle, four alternating ramp shots and a fired bank.

The long portrait run first diverged from the Node reference at score checkpoint 50. Running the simulation alone in both engines with identical controls showed small floating-point differences in steel velocity before the trajectories separated. The two engines reached different scores. For the portrait retry, the reference came from the isolated simulation running in Chromium. Cross-engine frame-exact replay is not guaranteed.

- The [flipper tests](../tests/flipper.test.ts) check coil rise and hold, recoil, angular momentum and backspin. A sweep from each inlane at 575 mm/s found shots for both ramps, both orbits, the Core, drops and the jet passage.
- The [plunger tests](../tests/plunger.test.ts) check stroke time, spring work, recoil, automatic feeds and marginal shots. All 1,401 integer millisecond holds from zero to full draw either entered play or returned to the shooter. The power guide is approximate.
- The previous ramp tests selected a branch during the climb. Magnet checks covered field buildup, escape, knockout and simultaneous arrivals. A sweep of 2,100 entries included 1,640 captures, 391 escapes and 69 shots that never reached the magnet. After release, each ball that reached the field passed its inlane with one ramp credit.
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

# Solenoid • Rules and player decisions

Design proposal for the storm station. The historical examples describe published games. The equipment, values and timings below are proposals for Solenoid. Verify shot windows, feed speeds and scoring against real play before treating any numbers as final.

## What the references show

In the first supplied image (20-56-02-390Z), two ladders of round inserts fan out toward the ramps. Short lists flank them. Triangular arrows point at actual openings. The center can report several kinds of progress without pulling the eye up to the display. In the second (20-56-25-060Z), a ring of indicators leaves room for a ball to cross the central artwork. Lamps pick out entrances to lanes that disappear under structures. In the third (20-56-46-384Z), letter banks track local progress at the edges, elevated rails cross live play and Shoot Again sits above the drain. The third is useful as a density reference from a later era. The other two principles worth carrying through all three are clear space between the flippers and the targets and a visible relationship between a switch and its award.

A close look at the rules explains why all that hardware earns its space.

| Game and supporting material | Player decision | Consequence for Solenoid |
| --- | --- | --- |
| **Terminator 2** (1991), [September 1991 Play Meter, p. 138](https://elibrary.arcade-museum.com/Play-Meter/1991-September/138) and [Kineticist strategy guide](https://www.kineticist.com/news/terminator-2-pinball-tutorial) | Alternating ramps leads to a timed scoring run. Repeated right loops can build an independent award and pay during that run. The trigger learned on the plunge comes back on the swinging cannon. Locking balls temporarily during multiball makes a more valuable shot possible at the cost of time. | Support a whole game built around clean returns, a riskier one around aiming the Core and a scoring advantage for combining them. Teach the launch control twice. |
| **Black Rose** (1992), Bally manual [rules A–B](https://www.coinoperatorshop.com/media/products/manual/pinball/Bally_1992_Black_Rose_Manual.pdf#page=6), [E–F](https://www.coinoperatorshop.com/media/products/manual/pinball/Bally_1992_Black_Rose_Manual.pdf#page=10) and [J–K](https://www.coinoperatorshop.com/media/products/manual/pinball/Bally_1992_Black_Rose_Manual.pdf#page=15) | A good plunge, target banks or a side-flipper sequence can open the same mechanism. Both a fired ball and flashing multiball ramps contribute to a long-term objective. Locking once starts two-ball play. Capturing both balls during that event brings in the third. A standup changes jobs when flashing. | Offer a slower route for a player struggling with a precise shot. Give two balls a job requiring two individual balls. A lit lock and a ball physically in a lock are different facts. |
| **White Water** (1993), [Kineticist strategy guide](https://www.kineticist.com/news/white-water-pinball-tutorial) | Dangerous standups and safer lit inlanes both advance River Class. A completed bank can rearm the kickback or advance a hazard if already armed. A bumper-selected fivefold playfield award can dominate scoring when combined with multiball. | A redundant protection award should do something useful. Keep the value of a good stack local to the routes involved so that no single timed multiplier dominates every strategy. |
| **Demolition Man** (1994), Williams manual [rules, p. ii](https://www.coinoperatorshop.com/media/products/manual/pinball/Williams_1994_Demolition_Man_English_Manual.pdf#page=6) and [lamp matrix, p. 3-4](https://www.coinoperatorshop.com/media/products/manual/pinball/Williams_1994_Demolition_Man_English_Manual.pdf#page=108) | A diverter puts the ramp shot in a player-controlled mechanism. Later multiballs offer more jackpot locations. Right ramp alone has distinct lamps for jackpot (21), arrow (33), explode (41) and car chase (42). Freeze count and multiball start are separate. | Separate the return route, the current task and the jackpot on the same shot. Display the real state of a gate. The player should be able to predict which bat receives a ball before shooting. |
| **Medieval Madness** (1997), [Kineticist strategy guide](https://www.kineticist.com/news/medieval-madness-tutorial) | Starting a multiball now competes with banking more qualifications for stronger shots and more balls. A concurrent objective can upgrade a multiball already in play. Repeating a qualification can open a decreasing payout and a choice to risk building it further. | Let a player stage repairs before releasing the locks or complete a repair during Surge and benefit immediately. Keep finished routes useful. Give the player a reason to postpone cashing in. |

The manuals establish mechanisms and rules. The retrospective guides add strategy and interactions. Software revisions and operator adjustments can affect details. The sample illustrates several solutions to recurring design problems.

## Why replace the existing progression

In the starting version of [game.ts](../src/game.ts) at `94a0721`, the four drops, Core, single ramp and Core again form one ordered sequence. The first lock is electronic. The same ball leaves the magnet and the other two appear later from the launcher. Surge repeats orbit, ramp and Core in order. A six-second combo, ten-hit playfield multiplier and top-lane bonus offer side scores. The ordinary shots rarely alter what equipment will do on the next return. A skilled ramp player and a player hunting locks eventually have to play the same route.

The new table lets either player restore part of the station from the first flip. A repair changes which shots can win the multiball. A lock gives up a spare that could have powered a two-ball event. The dramatic finish tests the player on choices learned along the way.

## Apron card

> **KEEP THE LIGHTS ON**<br>
> Alternate ramps for **HYDRO**. Feed the upper bat and shoot **DISPATCH** for **RELAY**.<br>
> Fire the **CORE** at both target banks for **GRID**. Press Launch to fire.<br>
> Drop the fuses. Lock two. Shoot **CORE** for **SURGE**. Take a gold jackpot.<br>
> Four seals light **BLACK START** at the Core.
>
> **IN PHASE** • Fill the jets, take the east orbit, shoot Dispatch.<br>
> Hold one ball on a ramp. Beat the clock with the other on the opposite ramp.

West is left, east is right. The west scoop is Dispatch. The central machine is the Core. Use the same names on plastic, in audio cues and on the display.

## First plunge and the two return decisions

Each paid turn and earned extra ball gets one skill attempt. Pull strength chooses among three top lanes. While the ball is in the shooter, the flippers rotate a flashing skill star independently of the lane letters. Freeze the star on release. A matching passage pays 75,000. The first physical lane reached gives the listed setup even on a miss. A failed plunge rolling back down the shooter keeps the attempt. Leaving the upper area without a lane cancels it. Automatic feeds, locked-ball replacements and saved balls cannot earn this setup again.

| Lane reached on the opening plunge | Player advantage |
| --- | --- |
| West • JETS | Four of eight jet segments. A good bumper visit can prime a two-ball game immediately. |
| Center • RETURN | Arm the west outlane kickback. If already armed, increase the end-of-ball multiplier one step. |
| East • UPPER | Route the next completed east ramp to the upper right bat. One ramp can start Hydro and set up Relay. |

On the playfield, each fresh flipper press rotates the lit A-M-P letters. All three top lanes count wherever the ball arrived from. A set clears the letters and raises the bonus multiplier by one up to 5×. At the cap, a set pays 50,000. Keep the lane letters and skill star visually distinct. The star is only for the opening plunge.

The first **west orbit** teaches the fast route to the upper bat and Dispatch. A complete **east orbit** feeds the lower left bat with an immediate decision. Shoot the east ramp from that bat for the upper feed, repeat the orbit to collect a lit hurry-up, or catch the ball and attack the fuses. With a full jet meter, the next east orbit visibly changes destination to the jet alley. The west orbit stays available for Dispatch.

| Equipment | Resting path | Active path and reset |
| --- | --- | --- |
| West orbit + spinner | Through to upper right bat | Keep this feed available during every mode. Spinner ticks pay immediately, even on a rollback. A relay attempt needs a through shot. |
| East orbit | Through to lower left bat | A through shot sets UPPER on the east ramp. At full charge in eligible single-ball play, divert the next east entry into top lanes and jets. The actual spill lights Dispatch, then restores through travel. |
| West ramp | West lower inlane | Hold just beyond its summit only during In Phase. On release let gravity return it to the same lane. |
| East ramp | East lower inlane | UPPER is a single use, held until the ball passes the fork. That ball drops to the upper right bat. A weak rollback leaves UPPER intact. A crest hold is upstream of the fork. |
| Dispatch | Brief scoop, eject to lower bat | Credit the incoming shot before changing modes. Serve a spare only if In Phase starts. |
| West outlane | Drain | RETURN ejects the first descending ball with a real coil impulse. Consume on firing, even if the ball falls back. Lamp goes out when it fires. |
| Lock | Three raised fuse drops guard two pockets | Clearing all three exposes the lock. Once full, close entry. During multiball, bar new captures and let a completed bank reset when clear. |
| Core | Receive one ball, sweep and fire | A fresh Launch press fires the held ball. Busy cup stays physically closed to another. |

A single shared top gate must honor the direction of entry. Keep it clear for west through traffic, including a west shot already crossing when east diversion lights. Use the shooter passage to open the plunge path. Never move a gate through a ball. Light the actual fork and the upcoming destination at the mouth. Queue a change until clear. Credit whichever route the ball actually took.

**What UPPER costs.** Hydro scores at the crest on both paths. An upper feed gives up the easy lower-right return for the next transfer. Announce `UPPER NEXT • DISPATCH` when armed and light a bent arrow beside the straight return. In Phase forces the straight return on both ramps to support pairing. Keep any armed UPPER in reserve until the magnets are off and the rail is clear after the event. The lamp at the fork always reports the motor's actual position. Leave both flipper buttons available for ball control.

## Three repairs in parallel

Each track stores progress through drains. Its large seal stays lit through the current restoration cycle. During either multiball each legal shot keeps building these tracks and can also collect a lit award. A bank can be finished at any time. Short timed bonuses expire on a lost turn, leaving the repair itself intact.

### Hydro • controlled transfers

Four alternating ramp completions light the seal. Start on either side. A second shot to the same side pays the ramp value and leaves the next required insert alone. Completion means crossing the summit in the correct direction after entering at the bottom. Score each traversal once. No completion for backing out, sliding off a hold or crossing underneath. A ball on the opposite ramp in multiball can make the next transfer.

Each correct change of side within six seconds pays a fast transfer worth 50,000, 100,000 or 150,000 for consecutive links. A timeout breaks only that premium. A fourth step pays 200,000 and starts **Peak Load**. Light the east orbit for 15 seconds at 400,000, decreasing to 100,000. Another correct alternating transfer adds 100,000, up to 700,000 total remaining, and puts three seconds back on the clock up to 15. Take the east shot to collect now or risk another transfer. A deliberately diverted east orbit also collects on its spill switch. After collection or expiry, another four transfers can start a fresh run. Four transfers while the award is still running build that award and never restart it.

The Hydro seal adds the east ramp to the east jackpot options in Surge.

### Relay • upper bat and crossfield rescue

Fill four lamps at the upper right bat. A confirmed west orbit through feed or an east ramp diverted to UPPER gives that ball one crossfield attempt. A hit off the upper bat into Dispatch lights two lamps and pays 125,000. Catching an adjacent west GRID target off the upper bat lights one lamp and advances that target. The first of those contacts counts. Cancel on the next lower flipper, unrelated major shot, drain or four seconds from the feed. Unrelated balls cannot cash another ball's pass.

Two clean deliveries, four near misses at the adjacent bank, or a combination restore Relay for 200,000. Completing the track again lights one **RETURN** at the west outlane or pays 150,000 if already lit. Dispatch itself can start In Phase regardless of how the ball arrived. A clean upper delivery can therefore repair Relay and start two-ball play on the same physical shot.

The Relay seal adds the west orbit to the west jackpot options in Surge.

### Grid • aim or take the risk at the banks

Each side has four standups and a large transformer lamp. Complete four distinct targets on a side to power its transformer. A faster route is to shoot the Core, wait for its barrel to align, then press Launch to fire into that side. An actual hit on any target in that bank powers the transformer in one stroke. A slow sweep, a fixed sight on the barrel and a short light chase along the corresponding bank teach the shot. The selected angle never awards a hit.

Hold at most four seconds, enough for a complete sweep in both directions. Auto-fire at timeout to return the ball to play. An automatic release receives ordinary target credit. For a manual shot, remember the specific ball until its first bank contact, another scoring shot, a flipper hit, drain or expiry of a short flight window measured from the table. Permit a designed guide-wall bank. A second ball bumping a target cannot spend the aimed shot.

- **West** arms RETURN. When already armed it adds two charge segments instead.
- **East** arms UPPER and adds two charge segments.
- Each powered side pays 100,000 and clears its four small targets for the next set. The two large transformer lamps persist. Powering both lights Grid for another 200,000. Further completions keep their equipment benefits.

The Grid seal lights Dispatch as a substitute for one still-dark collection in each Surge pair. If both are available it fills the west side first. Mark that assignment on the scoop with a west or east arrow. An aimed Super can also finish a transformer.

## IN PHASE • a two-ball timing game

Eight actual jet hits or credited charge segments fill the meter. Do not accumulate a second charge behind a full meter. In single-ball play with a spare, the next east orbit spills to the top lanes and changes the meter to **DISPATCH READY**. The west orbit gives an immediate upper feed. An armed east ramp gives another. The charge stays ready until the scoop takes it. With two parked balls or an active multiball, preserve charge or readiness, keep the east orbit through and suppress the start arrow. Release this restriction on return to eligible single-ball play. Show `NO SPARE · CORE` when two locks are the reason. This makes taking the second lock a real choice.

1. Eject from Dispatch and auto-plunge one actual trough ball. A prior parked ball stays parked. Give six seconds of multiball save from the second ball entering play. Suppress new locks. A bank already cleared stays available when the event ends.
2. With both balls on the field, the first completed ramp catches its ball with a brake magnet just beyond the crest. Start **6.0 seconds** at confirmed hold. Pulse the opposite ramp arrow, show six remaining ticks by the magnet and keep `EAST RAMP 5.8` or its west equivalent visible. The other ball remains fully playable.
3. That other ball crossing the opposite summit by the deadline completes a pair. Release the first immediately, let the second continue and block both magnets until the previous balls clear their capture zones. A same-side approach cuts the magnet before contact, releases both down the rail and scores no pair. A timeout also releases. A weak rollback never starts a timer.
4. Pair one pays 300,000. Pair two pays 500,000 and earns one **RESERVE** extra ball, once per game. Subsequent pairs pay 400,000. Continue until fewer than two live or saved balls remain. A fresh start needs a fresh charge. Hydro transfers still apply to the ramp crossings.

**Failure cases matter.** Never hold both balls. If both summits are crossed on the same simulation step, resolve by time of crossing then stable ball ID. Two opposite arrivals qualify together. A held ball remains in play. A drain cancels an unmatched hold immediately, even during save. A saved drain queues a replacement and blocks another hold until the second ball returns. An unsaved drain leaves the released ball playing alone. A tilt cuts both magnets and cancels the event. A collision that dislodges a held ball cancels its attempt. Do not stop the clock while the other ball sits in the Core or a scoop. A shooter awaiting a serve or a ball parked in the Lock can never be the second participant.

## SURGE • decide when to release the machine

Drop the three fuses in any order. Shoot the exposed lock twice. Confirm each **physical pocket** before lighting its numbered lock lamp. Each capture pays 50,000 and immediately serves one real replacement. Leave the bank down for the second lock. Show both visible balls in their pockets through subsequent drains. Two parked balls light **CORE FOR SURGE**. The player can still work the other three seals.

On Core capture, reserve the two releases. Fire the Core, then stagger the occupied pockets from the nearest exit inward to the lower left feed. A successful manual opening bank hit adds 100,000 to the pot. A miss or automatic shot still starts play. Reset the fuses only when the lane clears. Give eight seconds of save from the last release. A later bank clear during Surge raises the pot and resets the drops, with no lock captures.

| West jackpot | East jackpot | Additional option |
| --- | --- | --- |
| West ramp, plus west orbit with Relay | East orbit, plus east ramp with Hydro | With Grid, Dispatch takes one outstanding side per pair |

Start with 300,000 plus 50,000 per already restored repair. Add 25,000 per fallen fuse and 50,000 on a new repair or a paid jackpot, up to 900,000. Qualifying a repair mid-event lights its corresponding option immediately. Each side pays the current pot once. Any first paid jackpot lights the fourth seal, **SURGE**. Both sides together light the Core **SUPER**. The side collected last selects the transformer to aim at, giving a player with a preferred firing angle a reason to choose the order.

Capture another ball at the Core and fire at the designated bank while the other ball or balls remain live. A confirmed hit pays triple pot and relights both sides for a new pair. A miss leaves Super available. A ball in the Core still counts as live. If a drain leaves it alone, return it to play with the ordinary Core behavior. End Surge at one remaining live or saved ball. If no jackpot was taken and a ball survives, keep the eligible gold shots lit for one ten-second **LAST CHANCE** at the frozen pot. A hit earns the seal and closes the window. No extra balls are served. An unsaved drain, tilt or timeout ends the offer.

## BLACK START • restore the city

All four seals light the Core when ordinary single-ball play resumes. Keep the lights visible if qualification happened during multiball. Announce the finale when it is actually playable. Stop accepting new locks with all four seals lit. Any already parked balls are part of the upcoming release. A charged Dispatch can wait.

Shoot Core to start. Dim the station in three visible districts, retaining the live ball highlights, flippers and all actionable lamps. Fire the Core and bring the other two balls into play from occupied locks first, then the trough. Start an eight-second save on the last release. This time the player is rebuilding a circuit.

1. **Ground both sides.** Hit one west and one east GRID target. The opening Core shot counts if it really hits. Each side relights part of the station and scores 200,000. The second side selects the next required ramp.
2. **Spin up.** Complete that ramp or take the west orbit to the upper bat and cross to Dispatch. Completion lights the station machinery, pays 500,000 and chooses the transformer opposite the selected ramp for the final strike.
3. **Close the circuit.** Shoot Core and fire at that flashing transformer. A hit restores the skyline, pays 1,500,000 plus 250,000 per additional ball still live, and completes the cycle. A miss leaves the shot lit.

A single surviving ball can finish any step. If the turn ends first, resume that step on the next paid or reserve ball with no fresh multiball grant or repeat points for finished steps. On victory, give the player the remaining live balls as a victory run until one remains. Clear seals, sector progress and unused jackpot qualifications for the next cycle. Keep the earned reserve. Reopen ordinary locks when the lane is clear. A second cycle can be completed in the same game.

## Scoring, stacking and recoveries

- Base awards keep the relative scale of the existing machine. Use 250 per sling, 1,500 per pop, 2,500 per spinner tick, 5,000 per lane, 10,000 per distinct drop or standup hit, 15,000 per scoop or Core, 25,000 per through orbit or confirmed spill and 30,000 per ramp. A single traversal can collect its base once and any live, independently earned awards. Register repeated target hits only after separation.
- Each scored physical switch adds 500 to end-of-ball bonus before its multiplier. Award once after the last unsaved ball of that turn. Carry outstanding repairs, locked balls, dropped fuses, charge, lane letters and kickback between turns. Reset bonus, multiplier, fast-link timer, Peak Load, Last Chance and unused UPPER on a new paid or reserve ball. A reserve consumes no paid turn. Tilt forfeits the bonus and outstanding timed awards.
- Peak Load, upper relay attempts, GRID repairs and Hydro progression continue through both ordinary multiballs. In Phase, Surge and Black Start are mutually exclusive owners of the spare balls. Last Chance temporarily keeps the east orbit through and defers In Phase. Black Start replaces ordinary task scoring while active and clears any short timers at entry. Continue base scoring, kickback and lane bonus. During a victory run resume ordinary scoring but defer all new starts and lock captures until one ball remains.
- Turn starts get a single-use ten-second save on entering play. Entering multiball replaces that save. Multiball saves cover all drains within the stated window, including simultaneous drains. No save resets a skill shot or awards another save window. A tilt cancels queued launches and suppresses rewards. Release transient holds and drop active balls to the trough, leaving prior occupied locks parked. Reset retained locks safely when the game ends.
- Reconcile inventory after handling all contacts and drains for a step. Exactly three physical balls exist across trough, reserved serves, shooter, play, temporary holds and occupied locks. A held ball belongs to one place. Count confirmed locks separately from live play. A saved or pending serve keeps its mode alive. Process a paid turn change only after the last live ball, held ball and pending serve are gone. Pause all game clocks with simulation time.

**Example of a stack.** With Relay lit, a player takes the second lock, completes Hydro on the east ramp, then fires the Core for Surge. The east orbit can cash what remains of Peak Load and the east jackpot on one pass. The resulting lower-left return points at an armed east ramp. Take it high to try Dispatch, or transfer to the other bat and shoot the west ramp. If the player finished Hydro after releasing the locks, the same east-ramp jackpot option would have lit in the middle of multiball.

## Show the player what the hardware will do

| Physical place | Persistent read | Immediate instruction |
| --- | --- | --- |
| Central fan above flippers | Four large HYDRO, RELAY, GRID and SURGE seals. Small local inserts show partial steps. | Chase inward to Core when all four are lit. Keep score and timer legible without covering the ball. |
| Both ramp mouths | Four alternating Hydro steps shared across the two entrances. Separate gold jackpot disc on each. | A triangle points to the next ramp. At the east fork, a distinct UPPER arrow shows the armed path. The magnet ticks count down above the captured ball. |
| West and east orbits | Separate jackpot discs and arrows. Spinner visibly turns on the west side. | West points up to the upper bat. East alternates a through arrow with a bending JETS arrow. Show Peak Load amount on the display during the hurry-up. |
| Upper bat, west scoop and west targets | Four Relay pips, DISPATCH label, a two-ball symbol and a separate jackpot disc. | A brief chase links feed, bat and catch. Light two-ball only with charge and a spare. |
| Standup banks and Core | Four small target lamps per side, one large powered indicator per transformer. | Pulse the required bank for Super or the final strike. Show `LAUNCH TO FIRE` above an active countdown. A missed shot cannot light the bank. |
| Lock and drops | Three live fuses, two occupied-pocket indicators. | Flash a hollow lock outline for an available capture and solidify it on occupancy. Aim a separate arrow at the Core when full. |
| Lower lanes and drain | RETURN in the west outlane, SHOOT AGAIN between the bats, distinct RESERVE star. | Show the active kickback and remaining save window. Extinguish when spent, even during a celebration. |
| Jets and top lanes | Eight charge segments beside the pop cluster. Three AMP letters. | Show independent plunge star, then the JETS route, then the Dispatch two-ball lamp. |

Use solid lamps for earned progress, slow pulses for the next available shot and short running chases for timed movement. Distinguish shapes as well as colors. Reserve a stable display line for the current verb and a second for score or active timers. When tasks overlap, display the immediate hazard or firing window first, followed by the magnet deadline, then jackpot or repair. Keep any other running clock visible on its own inserts or a compact numeric strip. An award animation must leave the shot instruction readable. During a pause or a quiet cradle, cycle through missing seals, parked balls and bonus. Sound should identify the side, ramp crest, gate throw, rising charge, lock pawl, magnet hold and release. Use distinct Voltaflora sections or layers for the two-ball pulse, Surge and the returning districts, with pitch or cadence carrying urgency.

## Checks before calling it playable

1. Trace weak, medium and full plunges. Confirm the realized lane distribution, one skill attempt per turn, automatic services and a soft return to the plunger. Observe three different meaningful openings without using a test switch.
2. Play each repair first in separate games. For Hydro, verify success and rollback. For Relay, measure the extent of useful upper-bat timing on both feeds and show a near miss contributing. For Grid, physically hit either bank from Core and test manual misses, auto-release and a distracting second ball.
3. Check both gate positions under incoming traffic. An east spill must really reach the lanes. A diverter cannot consume UPPER before the ball passes. A crossing under a raised rail must leave every elevated switch untouched.
4. Start In Phase with zero and one prior lock. Check no spare with two. Try two opposite summits, two same-side arrivals, timeout, failed braking, collision, second-ball drain during save, drain after save, tilt and a ball sitting in the cup. A held ball must come home on every escape path.
5. Lock two separate balls, lose the turn with both parked, then release them. Watch all three identities and save two simultaneous drains. Win each jackpot in either order, including a seal earned during Surge, a missed Super and a final successful aimed hit. Fail the first jackpot and recover via Last Chance.
6. Earn the fourth seal in multiball. Start Black Start only when the next Core capture is available. Test both ground orders, both second-stage routes, one-ball finish, inter-turn resume and victory with multiple balls left.
7. Record ordinary play as well as controlled shot tests. Compare first repair, first lock, multiball reach, jackpot reach, score by source, drain lane and time with a controllable ball. If an opening is dominant, examine its return geometry, protection and scoring together. If a required shot only works from a seeded ball or a single physics tick, redesign its feed and geometry. Passing switch-level tests alone does not demonstrate a playable table.

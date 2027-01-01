# Solenoid · mechanical layout study

[Open the scaled drawing](./layout-study.svg). This is the design proposal. The built table in [table.ts](../src/tables/solenoid/table.ts) and [ramps.ts](../src/tables/solenoid/ramps.ts) owns final dimensions after shot and clearance testing. SVG local units inside the deck group are millimetres. Print at actual size for 1∶4. The projection along the deck normal shows overlapping layers, including mutually exclusive ball positions in trough, shooter and locks.

## What changes the next flip

The lower bats can aim at seven separate entrances. From the right flipper, shoot the west orbit through a spinner to set up the upper right cross shot, the west ramp to feed the left flipper, the three drops and their lock throat, or the center Core. The left flipper can reach the Core, the passage under the east jet, the east ramp to feed the right flipper, and the east orbit to feed the left. Both side banks are live on misses and from the Core. Keep the lower third legible with insert groups that can be read while the ball is coming down.

- The west orbit and a switched east ramp share the upper bat. A right-button flip across the width reaches Dispatch. The kick returns to the lower right, making the next west orbit a repeatable choice. Let a pass drop through for the lower flippers. An early or late flip can find rubber or standups.
- The east orbit changes the **next** east ramp's descent. When a spill is lit, the open bridge and end stop direct an east entry into one of three rollovers and a bounded jet chamber. A full loop and a spill have different switches. Neither scores on an entrance rollback. The same spill geometry gives the shooter a genuine strength-dependent lane choice.
- The center cup physically retains one ball. The player times a rotating ejector firing at either of two banks with four separately readable contacts apiece. Its timeout sends the ball toward a bank. A second ball must rebound from the captured one.
- The three drops guard one physical alley. Park the first ball at the back and the second in front of it. Eject front first so neither has to pass through the other. Under the elevated runs, the normal deck stays live.
- A magnet immediately beyond either summit can hold the first ball for the two-ball race. The east fork sits **after** the magnet. A release must roll away from rest. The alternating ramp repeat, the orbit setup and the upper shot therefore share hardware while demanding distinct flips.

The production precedent for alternating ramps, a player-triggered device and different results at opposite ends of a loop is [Play Meter, September 1991, p. 138](https://elibrary.arcade-museum.com/Play-Meter/1991-September/138). The return selector and staged upper feed draw on the [Williams operator's guide for The Addams Family, pp. B–D](https://arcarc.xmission.com/Pinball/PDF%20Pinball%20Manuals%20and%20Schematics/Addams%20Family%20Operations%20Manual.pdf#page=6). The [Mission Pinball layout notes](https://missionpinball.org/latest/physical_building/layout_considerations/) emphasize the frequency of the feed relative to the difficulty of an upper shot. See [production comparison](./production.md) for the image study and other examples.

## Envelope and clearance

The proposed oversize deck is 626 × 1180 mm with x increasing to the right, y downhill, z normal to wood. Its 6.5° pitch gives 1111 mm/s² downhill gravity and 9747 mm/s² toward the surface before contact response. The playing center is x288. A 27 mm ball leaves only 9 mm for its center between 3 mm radius rails spaced 42 mm apart. Check swept clearances at bends and angled approaches. Glass sits at +138. Lower pivots (187,1002), (389,1002) keep the previous 78 mm arms and 26° to −36° throw, with room in front of the tips for staging. The right upper pivot (500,568) runs a steeper arm from 80° to 13° toward the left.

| Proposed feature | Center or opening in mm | Design constraint |
| --- | --- | --- |
| Orbit returns | (81,470), (495,470) | Guide toward bats, keep west scoop lip and upper pivot out of the path |
| Ramp lips | x115–185 and 391–461, y465 | Share edges with adjacent mouths. Accept oblique shots from the opposing lower bat |
| Top turns | West (84,193,+76), east (491,128,+86) | Captive through negative curvature. Maintain open sightlines over orbits |
| Wire descent | x22 and 554 near y600 | Clear the side banks. Keep at least 32 mm under elevated runs across live routes |
| Inlane axes | x109 and 467 | Brake and narrow at discharge. Aim inside dividers while preserving outlane access |
| Alternate return | (517,406,+37) | Exit heading down-left. Allow gravity through a free fall to the upper flipper |
| Lock | x187–246, y455 | Centers near (216,353) and (216,395), spacing 42 |
| Core | (288,460) | Rear shell radius 42. Keep open toward both banks |
| Jets | (225,210), (344,210), (269,287) | Feed from rollovers, leave a lower exit between x320 and 376 |
| Dispatch | (49,570) | Flare jaws to y503–623. Expose the opening from the upper bat |
| Shooter | (592,1054) | One-way merge below the rear bend. A weak attempt returns to the spring |

## First-pass feasibility and checks for the build

These estimates isolate contact, with the surrounding machine absent. They guide calibration. They do not establish a successful live return.

1. With the earlier 1 ms impulse model, set a rolling ball at (495,470) with vx = −0.32 vy. Give the upper coil 1000 rad/s². A sweep sent the center across x80, y528–620 while clearing y525 at midfield on button delays of 168–200 ms at vy650, 108–136 ms at vy950 and 68–90 ms at vy1350. Check both physical feeds, a held button released and re-pressed, and the ability to miss on either side.
2. From rest in the Core, an impulse of 2150 mm/s aimed approximately −48°, −43°, −37.5°, −32°, +29°, +33°, +37°, +41.5° from downhill toward the east reached the eight proposed contacts. The western scoop jaw and upper bat at rest were included. Repeat with real hardware, rotations, target spacing and switch debounce.
3. A normal kick from Dispatch at (915,1100) mm/s reached x350 at y1000 in the isolated floor test. Verify a real catch, upper clearance and a live rebound when occupied.
4. West rise above the launch lip in world coordinates is approximately 106 mm. East rise is 124 mm. For ideal rolling of a solid sphere the starting speeds are at least √(10gΔh/7), about 1220 and 1320 mm/s respectively. Test weak reversals, airborne transitions, fast containment, collisions on distinct heights and a simultaneous descending ball at an occupied inlane.
5. Test strength windows and weak rollback independently of lamp rotation. Exercise every throat with shots from actual return feeds, including misses and repeat attacks. Run a tilted multiball to completion, inspect every exit and account for all three physical balls.

## Results from the first assembled table

The proposal above records the initial dimensions. During commissioning, the east return narrowed at the upper flipper, Dispatch moved to (52,570), and its eject impulse changed to (680,600) mm/s. The raised right bat can now settle a catch. The east bank starts at (503,694), giving the upper tip clearance. The final jet centers are (228,200), (348,205) and (261,271), with 23 mm radii and room for the ball to pass outside each coil even on tilt. The bridge withdraws when a collision stalls the loop. A second ball can continue beneath a raised return, and clear guards at the sides and over the climbs deflect flying balls.

A sweep of 951 spring settings at 1 ms intervals produced the following contiguous bands. Values between the bands can yield different rollovers after rebounds. The same launches took a median 3.61 s and a 99th percentile 9.36 s to return to the spring or cross y460 downhill. These are timing estimates in the simulation, excluding input and display latency.

| Hold time in ms | Result |
| --- | --- |
| 0–74 | Return to shooter |
| 75–277 | Enter onto the upper bat |
| 280–428 | East rollover |
| 541–618 | Center rollover |
| 745–950 | West rollover |

[Mechanical regression tests](../tests/physics.test.ts) exercise all seven lower destinations, real upper feeds from the soft plunge, west orbit and east diverter, and the right-hand catch after Dispatch. [Ramp tests](../tests/ramps.test.ts) include an uninterrupted four-ramp sequence. A separate multiball sweep sent pairs into glancing collisions at four speeds and 38 approach angles from 14 starting heights on each side. The struck ball cleared after tilt in all 4,256 cases. Those sweeps test the mechanism and leave human difficulty and long-game balance to playtesting.

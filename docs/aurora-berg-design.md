# Aurora Berg · Widebody Zero-Magnet Mechanical & Campaign Spec

Ground-up `660 × 1240 mm` widebody 4-flipper pinball table set in *The Ice Remembers* canon (`tsonu-canon/worlds/ice-remembers`), built to match *3D Pinball: Space Cadet*’s mechanical and campaign complexity (~42 distinct physical switches, 6 target banks, 4+1 bumpers, 6-light chute, 5-step escalating chute, upgradeable spinners, 9 ranks, 17 multi-stage missions, 8-step wizard gauntlet) with **zero magnetic traps** and **zero reused Solenoid layout**.

## 1. Deck Envelope & Zero-Magnet Invariant

- Dimensions: `width = 660`, `length = 1240`, `glass = 144`, `6.5°` pitch, `R = 13.5 mm`, play center `x = 304`, shooter `(626, 1105)`.
- **Zero Magnetic Traps:** Neither `driveMagnet` nor magnetic `seat()` suction sockets are used anywhere on the table. All locks use a sloped physical trough with a mechanical gravity release bar; the Omega Obelisk is a solid 3-face bash monolith; the Fire-Core Forge uses a real physical captive steel ball.

## 2. Four Asymmetric Flippers

| Index | Name | Button | Pivot (mm) | Length | Side | Rest → Raised | Primary Shots |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| 0 | Lower Left | `left` | `(198, 1054)` | 80 | `+1` | `26° → -36°` | Right Heat-Vein Chute, Forge Drops, Veil Vents Cavern, Omega Obelisk |
| 1 | Lower Right | `right` | `(410, 1054)` | 80 | `-1` | `26° → -36°` | Diagonal Aurora Bridge Ramp, Captive Fire-Core, Chronicle Bank, Abyssal Chute |
| 2 | Upper-Right Terrace | `right` | `(524, 420)` | 76 | `-1` | `74° → 8°` | Snowdrift Drops / Gravity Lock, Omega Obelisk, Upper-Left Abyssal Chute, Resonator Alcove |
| 3 | Mid-Left Shelf | `left` | `(72, 668)` | 74 | `+1` | `74° → 10°` | 4-Bumper Veil Vents Cavern, Forge Booster Drops, Right Heat-Vein Chute |

## 3. Complete Hardware & Switch Map (~42 Switches)

1. **Top 3 `I-C-E` Rollovers (`lane 0..2`)**: `x = 244, 304, 364`, `y = 108` → upgrades the 4 Veil Vents Bumpers through 4 tiers (`Ice → Emerald → Violet → Prism White`) & bumps end-of-ball bonus (`1× → 5×`).
2. **4 Veil Vents Thermal Bumpers (`pop 0..3`)**: Mid-right cavern `(434, 535)`, `(508, 535)`, `(438, 612)`, `(512, 612)`, `r = 20`.
3. **1 Isolated Harp Resonator Bumper (`resonator 0`)**: Upper-left prism alcove `(116, 152)`, `r = 21`.
4. **Solid 3-Face Omega Obelisk Bash Monolith (`obelisk 0..2`)**: Upper-center hexagonal solid bash toy centered at `(304, 315)`, `r = 32` — pure kinetic rebound on 3 directional faces (Aurora left, Fire right, Pressure bottom).
5. **Physical Captive Steel Ball (`captive 0`)**: Real captive steel ball trapped inside a diagonal forged channel from `(34, 608)` to `(96, 526)`, smashing upward into the Forge Core impact target `(94, 528)`.
6. **Diagonal Aurora Bridge 3D Cross-Ramp (`bridge 0..2`)**: Mouth `x = 165..245, y = 520`, climbs diagonally left → right over the Obelisk (`z = 84 mm` crest) to drop steel directly onto the **Upper-Right Terrace Flipper** `(524, 420)`. Three staged prism switches along the climb; accepts selected mission at crest (`bridge 2`).
7. **Right 6-Light Heat-Vein Chute (`chute 0..5`)**: Steep outer-right vertical lane (`x = 552..594`) with **Vent Spinner (`spinner 1`)** at `(573, 730)` and 6 sequential rollovers at `y = 690, 630, 570, 510, 450, 390`, looping over the top arch into the `I-C-E` lanes & Resonator alcove.
8. **Upper-Left 5-Step Abyssal Pressure Chute (`abyssChute 0`)**: Fast 1-way pass-through lane along far left (`x = 16..64`, entry `y = 435`, 1-way gate `y = 260`, exit down into Mid-Left Flipper lane). Climbs a 5-step ladder (`15k → 30k → 60k → 100k → 150k BREACH` + triggers **Abyss Collapse 3-Ball Multiball**).
9. **6 Distinct Target Banks (18 physical targets):**
   - `drop 0..2`: **Snowdrift Multiplier Drops** (`x = 132..192, y = 335`) → live **2× → 3× → 5× → 10×** field multiplier & opens **Mechanical Gravity Lock Alley** (`lock 0..1` at `(162, 248)` & `(162, 288)`, held by physical gate bar `y = 315` — zero magnets!).
   - `drop 3..5`: **Forge Booster Drops** (`(445, 682) → (505, 732)`) → upgrades both Spinners (`1k → 2.5k → 5k/spin`) & powers Fire-Core.
   - `bank 0..2`: **Spire Ward Hazards** (`(80, 445) → (118, 515)`) → re-arms Left Outlane Kickback.
   - `bank 3..5`: **Accord Mission Select** (`(58, 755) → (108, 825)`) → selects mission slot 1/2/3 or all 3 = ★ Special Mission.
   - `bank 6..8`: **Chronicle Commendations** (`(185, 575) → (152, 648)`) → Commendation Level 1 (100k), Level 2 (Center Post), **Level 3 (Extra Ball)**.
   - `bank 9..11`: **Shelf Collapse Hazards** (`(538, 760) → (504, 835)`) → re-arms Right Outlane Kickback.
10. **Dual Upgradeable Spinners (`spinner 0..1`)**: Left **Harp Spinner** `(36, 720)` & Right **Vent Spinner** `(573, 730)`.
11. **Active Saves**: Deployable **Center Post** `(304, 1082, r = 10)` + **Left/Right Outlane Kickbacks** (`(66, 925)` & `(542, 925)`) + lit outlane Extra Ball.

## 4. Triad Alignment Gauge, 9 Ranks, 17 Multi-Step Missions & 3 Multiballs

- **Triad Gauge (`(304, 800)`)**: Barycentric `(aurora, fire, pressure)` resonator. Missions require holding a target zone (`aurora`, `fire`, `pressure`, or `center`); stability drains outside the zone and refills on aligned shots or Heat-Vein Chute rollovers. Canon excess (>0.72) penalizes single-source spam (Aurora glare halves Aurora switch scores, Fire overburn accelerates stability drain, Pressure surge increases bumper/obelisk turbulence) — zero magnetic traps! Center equilibrium triggers **Triad Convergence** (+100k, +1× multiplier, raises Center Post).
- **9 Ranks** (*Quarry Hand → Keeper of the Berg*) with **17 distinct missions** across 4 tiers including genuine **2-phase missions** and an **8-step 3-ball Maelstrom finale (THE TRANSITION)**.
- **3 Multiballs**: **Flipper Accord (2-ball via gravity lock)**, **Abyss Collapse Tide (3-ball via 5-step Abyssal Chute)**, **The Transition (3-ball 8-step finale)**.

## 5. Audio (`berg.vf`)

Original **3/4** glacial expedition Voltaflora soundtrack (sub-sine whale/pressure bass, bowed crystal pad/arps, volcanic anvil pulse, resonant floor-tom & ice-crack percussion) with distinct steel-on-steel captive clacks, heavy stone Obelisk thuds, and steam-vent bursts.

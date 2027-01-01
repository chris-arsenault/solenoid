# Aurora Berg · Widebody 3-Ramp ~50-Mechanism Pinball Architecture

Ground-up `660 × 1240 mm` widebody 4-flipper pinball machine set in *The Ice Remembers* canon (`tsonu-canon/worlds/ice-remembers`), engineered to surpass `Solenoid` and match *3D Pinball: Space Cadet*’s full ~50-portion mechanical and campaign complexity with **3 elevated 3D ramps, 2 overhead chrome/copper wireforms, 2 motorized diverter blades, 7 3D pop-bumper towers across 3 zones, 2 crisp non-magnetic solenoid kickout scoops, a 2-ball Newton’s-cradle captive steel forge, a 3D Omega Obelisk bash monolith with 3 retractable shield drops, a 2-ball mechanical gravity lock bay, 7 target banks (21 targets), 3 3D rotating spinners, a 6-gate Heat-Vein Chute, a 5-step Abyssal Pressure Orbit, deployable Center Post, dual copper-coil outlane kickbacks, 9 ranks, 17 multi-phase missions, and 3 multiballs** — with **zero magnetic traps**.

## 1. Deck Envelope & Zero-Magnetic-Trap Invariant

- Dimensions: `width = 660`, `length = 1240`, `glass = 156`, `6.5°` pitch, `R = 13.5 mm`, play center `x = 304`, shooter `(626, 1105)`.
- **Zero Magnetic Traps:** `driveMagnet` is never used anywhere on the table. There are zero wide-range suction traps or multi-second magnetic holds.
  - Locks use physical recessed pockets behind dual mechanical gravity pawls (`lockGate`).
  - The two scoops (`Archive Scoop` & `Drowned Ledge Scoop`) are small physical `r = 12.5 mm` hooded steel pockets with zero external attraction field that fire a crisp `0.22 s` solenoid plunger kickout along clean flipper feed lines.
  - The Fire-Core Forge uses **two real 27 mm captive steel balls** in a Newton’s-cradle forged iron channel.
  - The Omega Obelisk (`M7-6HH39N`) is a tall 3D extruded hexagonal bash tower guarded by **3 retractable Obelisk Shield Drop Targets**.

## 2. Four Asymmetric Flippers (Verified Non-Blocking Ray Fan)

| Index | Name | Button | Pivot (mm) | Length | Side | Rest → Raised | Primary Shots |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| 0 | Lower Left | `left` | `(196, 1054)` | 80 | `+1` | `26° → -36°` | Sky-Bridge Ramp, Obelisk & Shield Drops, East Fire-Vein Ramp, 6-Gate Heat-Vein Chute, Drowned Ledge Scoop, Forge Drops, Chronicle & Right Hazard Banks |
| 1 | Lower Right | `right` | `(412, 1054)` | 80 | `-1` | `26° → -36°` | Outer-Left 5-Step Abyssal Orbit, West Prism Ramp, Snowdrift Drops & 2-Ball Lock, Sky-Bridge Ramp, Obelisk, 2-Ball Newton Captive Forge, Spire Ward & Accord Banks |
| 2 | Upper-Right Stack Terrace | `right` | `(524, 452)` | 74 | `-1` | `74° → 8°` | Archive Kickout Scoop, Upper-Left Abyssal Chute, Snowdrift Drops / Lock, Omega Obelisk |
| 3 | Mid-Left Nightfall Shelf | `left` | `(46, 706)` | 70 | `+1` | `74° → 8°` | Veil-Vent Bumpers, Drowned Ledge Scoop, Forge Booster Drops, Chronicle & Right Hazard Banks, 6-Gate Heat-Vein Chute |

Note: Mounting Mid-Left Shelf at `(46, 706)` keeps it `120+ mm` clear below the Lower-Right Flipper’s firing ray to the Outer-Left Abyssal Orbit mouth `(42, 505)` and West Prism Ramp mouth `(114, 490)`.

## 3. Three Elevated 3D Ramps, Two Overhead Wireforms & Two Motorized Diverters

1. **Ramp 1 — West Aurora Prism 3D Ramp (`prism 0..2`) + Motorized Prism Diverter (`divert 0`) + West Wireform**
   - Mouth: `x = 82..148, y = 490` (`66 mm` flared bolted bracket).
   - Climbs `y = 490 → 205` (`z = 0 → 82 mm`), turns 180° left around `(74, 175)` to `(38, 220, z = 78 mm)` above the outer-left orbit.
   - **Prism Diverter Blade `(38, 280, z = 75 mm)`**:
     - When `divertWest = true` (`westShelfRoute`): routes steel down an elevated Shelf Chute `(38, 280) → (42, 635, z = 26 mm)` with passive speed brake directly onto the **Mid-Left Nightfall Shelf Flipper `(46, 706)`**!
     - When `divertWest = false`: routes steel down the **West Overhead Chrome Wireform** `(38, 280) → (26, 735) → (114, 868, z = 38 mm)` into the **Lower-Left Inlane `(114, 922)`**!

2. **Ramp 2 — Center-Diagonal Aurora Sky-Bridge 3D Overpass (`bridge 0..2`)**
   - Mouth: `x = 224..292, y = 490` (`68 mm` wide, between Lock Bay and Obelisk).
   - Climbs diagonally up-and-right `(258, 490, z = 0) → (312, 345, z = 78) → (428, 265, z = 96 mm)` — vaulting cleanly **OVER** the East Fire-Vein Ramp (`z_low <= 28 mm` vs `z_high = 96 mm`, disjoint `RampTrack` Z-patches!) — turns around `(514, 285, z = 84 mm)` and settles onto the **Upper-Right Stack Terrace Flipper `(524, 452)`**. Accepts queued missions at summit (`bridge 2`).

3. **Ramp 3 — East Volcanic Fire-Vein 3D Ramp (`vein 0..2`) + Motorized Vein Diverter (`divert 1`) + East Wireform**
   - Mouth: `x = 386..454, y = 490` (`68 mm` flared bolted bracket).
   - Climbs `(420, 490, z = 0)` gently (`z <= 24 mm` under the Sky-Bridge crossing at `y ≈ 310..265`? Or climbs `z = 0 → 22 mm` through `y = 380`, then rises `z = 22 → 84 mm` past `y = 250 → 175` so at the crossing `y ≈ 315`, `z_vein ≈ 20 mm` and `z_bridge ≈ 94 mm` — >70 mm vertical separation!), turns 180° right around `(502, 175)` to `(562, 215, z = 80 mm)` above the Heat-Vein Chute.
   - **Vein Diverter Blade `(562, 275, z = 76 mm)`**:
     - When `divertEast = true` (`eastTerraceRoute`): drops `(562, 275) → (526, 378, z = 26 mm)` onto the **Upper-Right Stack Terrace Flipper `(524, 452)`**!
     - When `divertEast = false`: runs down the **East Overhead Copper/Chrome Wireform** `(562, 275) → (582, 720) → (494, 868, z = 38 mm)` into the **Lower-Right Inlane `(494, 922)`**!

## 4. Complete ~50-Portion Mechanical Inventory (~54 Switches)

- **3 Bumper Zones (7 3D 38 mm Bumper Towers):**
  - `pop 0..3`: **4 Aurora Crystal Attack Bumpers** below `I-C-E` lanes `(242, 180), (366, 180), (268, 240), (340, 240)` (4 upgrade tiers: `1.5K → 3K → 5K → 8K`).
  - `pop 4..5`: **2 Volcanic Veil-Vent Thermal Bumpers** in mid-right cavern `(482, 548), (518, 596)`.
  - `resonator 0`: **1 Isolated Harp Resonator Bumper** in upper-left prism alcove `(114, 144)`.
- **2 Crisp Non-Magnetic Solenoid Kickout Scoops (`scoop 0..1`):**
  - `scoop 0`: **Promenade Archive Scoop `(132, 268)`** — shot from Upper-Right Terrace Flipper; `0.22 s` solenoid eject down-right; awards Archive Mystery / collects lit Relic / scores Multiball Jackpot.
  - `scoop 1`: **Drowned Ledge Scoop `(508, 650)`** — shot from Mid-Left Shelf or Lower-Left Flipper; `0.22 s` solenoid eject down-left toward Lower-Left feed; banks Fire-Core Stash / scores Multiball Jackpot.
- **2-Ball Newton’s-Cradle Captive Steel Forge (`captive 0`):**
  - Two physical 27 mm captive steel balls (`outer` at `(114, 610)`, `inner` at `(94, 588)`) inside a bolted cast-iron & copper-coil channel hammering the **Forge Anvil Plunger `(52, 538)`**.
- **3D Omega Obelisk Monolith (`obelisk 0..2`) + 3 Retractable Shield Drops (`drop 3..5`):**
  - Unobstructed center-right hexagonal tower at `(338, 422, r = 28)` with 3 directional bash faces (Aurora left, Fire right, Pressure front), guarded at `y = 476` by **3 Obelisk Shield Drops (`drop 3..5`)**. Dropping all 3 exposes **Obelisk Breach** (2× Obelisk awards + +15% Triad Stability + qualifies Accord Multiball start).
- **7 Distinct 3D Target Banks (21 Physical Targets):**
  - `drop 0..2`: **3 Snowdrift Multiplier Drops** (`x = 156..214, y = 468`) → Field Multiplier `1× → 2× → 3× → 5× → 10×` & exposes **2-Ball Lens-Cathedral Mechanical Gravity Lock (`lock 0..1` at `(185, 370)` & `(185, 414)`)**.
  - `drop 3..5`: **3 Obelisk Retractable Shield Drops** (`x = 309..367, y = 476`) → exposes Obelisk Breach (+50K).
  - `drop 6..8`: **3 Forge Booster Drops** (`(464, 688) → (512, 742)`) → upgrades all **3 Spinners** (`1K → 2.5K → 5K/spin`).
  - `bank 0..2`: **3 Spire Ward Left-Hazard Standups** (`(124, 530) → (154, 592)`) → re-arms Left Outlane Kickback.
  - `bank 3..5`: **3 Accord Ledger Mission-Select Standups** (`(56, 782) → (104, 846)`) → selects mission 1/2/3 or all 3 = ★ Special.
  - `bank 6..8`: **3 Chronicle Commendation Standups** (`(434, 534) → (464, 596)`) → Tier 1 (100K), Tier 2 (Center Post 20s), **Tier 3 (Extra Ball)**.
  - `bank 9..11`: **3 Shelf Collapse Right-Hazard Standups** (`(546, 766) → (504, 842)`) → re-arms Right Outlane Kickback.
- **3 3D Rotating Spinners (`spinner 0..2`):**
  - `0`: **West Aurora-Harp Orbit Spinner `(41, 430)`**
  - `1`: **East Veil-Vent Chute Spinner `(573, 545)`**
  - `2`: **Center Fissure Spinner `(304, 296)`**
- **Chutes, Orbits, Lanes & Active Saves:**
  - **6-Gate Right Heat-Vein Chute (`chute 0..5` at `x = 573, y = 505..230`)** with flared `y = 555..595` funnel entrance, refills mission stability (+12%/gate, 6/6 lights Outlane Extra Ball).
  - **5-Step Outer-Left Abyssal Pressure Orbit (`abyssChute 0`, `x = 14..68`)** with 1-way sloped gate (`15K → 30K → 60K → 100K → 150K BREACH` + **Abyss Collapse 3-Ball Multiball**).
  - **Top 3 `I-C-E` Rollover Lanes (`lane 0..2` at `x = 244, 304, 364, y = 108`)** + skill-shot star + soft-plunge terrace feed (`upper 0`).
  - **Deployable Hearth-Seal Center Post `(304, 1082, r = 10)`**, **2 3D Slingshots**, **Dual Inlanes & Outlanes**, **Left & Right Copper-Coil Outlane Kickbacks**, and **Coiled-Spring Plunger**.

# StarCraft: Tabletop Miniatures Game — Visual Dice Arena & Command Center

**Live PC & Phone Web App (GitHub Pages PWA):** [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)

An interactive, offline-capable PC & Phone PWA **StarCraft: Tabletop Miniatures Game (Archon Studio)** HD-2D Visual Dice Arena, Three-Pool Surge Math Calculator, Command Center Army Builder, Tools of War Map/Mission Editor, Live Phone-to-Phone Tabletop Scoreboard, **Real-Time `sc.starcraft-tmg.com` Auto-Sync**, and **Live `thrifthammer.com` Model & Army Cost Tracker**.

## Key Features

- **⚔️ Official StarCraft TMG Three-Pool Combat & Dice Engine (`engine/sc-dice-engine.js`)**:
  - Full implementation of Archon Studio's Core Rules (Parts 3, 5, 6, 7, 8, 10, 11): **Attack Pool → Surge / Critical Hit / Dodge Bypass → Armour Pool / Tough → Conditional Evade / Anti-Evade → PIERCE / Shields / Damage / Casualties / Dynamic Supply Drop**.
  - Supports every official weapon & unit keyword (`PIERCE [Tag] (X)`, `CRITICAL HIT (X)`, `PRECISION (X)`, `DODGE (X)`, `TOUGH (X)`, `ANTI-EVADE (X)`, `BURST FIRE Y" (X)`, `CONCENTRATED FIRE (X)`, `LONG RANGE (X)`, `INDIRECT FIRE`, `LOCKED IN (X)`, `SPECIALIST`, `SIDEARM`, `BULKY`, `PINPOINT`, `INSTANT`, `SIEGE MODE`, Template `BT`/`FT`, `IMPACT (X) Y+`, Protoss `SHLD`, `HIGH GROUND`, `BURROWED`, `HIDDEN`, `STATIONARY`).
  - **7 Combat Modes** (`Full Duel`, `Assault Duel`, `Combat Duel`, `Assault+Charge`, `Shoot to Wipe`, `Ranged`, `Melee`) + **9 Deep-Dive Analytics Tabs** (`D6 & Surge`, `8K Probability Chart`, `Three-Pool Funnel & Supply`, `7-Profile Canonical Benchmark`, `2–3v1 Focus Fire`, `Upgrade Comparator`, `3-Round Attrition`, `Resource ROI`, and `Charge Odds`).
- **🎮 60 FPS HD-2D Koprulu Battlefield Arena & 60 Unique Bespoke Sprites (`ui/arena.js`, `assets/sprites/*.png`)**:
  - **60 unique hand-inked HD-2D transparent 256px PNG sprites (0 duplicates!)** covering all **59 official units + Deployed Siege Tank (Siege Mode)** across Terran, Zerg & Protoss, scaled to true 32mm tabletop heights with official Archon Studio **Base Sizes (`25mm`–`150mm` / `40×100mm Oval`)** displayed on every card and proportional ground rings!
  - **12 Weapon & Ability-Matched Combat Animations**: C-14 Gauss bursts, Perdition Flamethrower fire cones, Siege/Bile Blast artillery craters, Hellfire missile salvos, Nova/Pinpoint sniper beams, Psionic Storm sky-lightning, Psi/Warp Blade melee slash arcs (Cyan / Emerald / Crimson), Plasma Disruptors, Reaver Scarab runs, Acid Spit, Hydralisk Needle Spines, Zerg Claw-Pounce rakes, IMPACT charge lunges, golden Surge arcs & Protoss Shield ripples!
  - **🧭 Beginner's Guide (`How to Play`) & 7-Step Live Spotlight Tour**: Full plain-English walkthrough of official StarCraft TMG gameplay (Army Setup, Pre-Game Draft & Reserves, Alternating Activations & First-to-Pass, All 4 Round Phases, Three-Pool Dice, and a playable Worked Round-1 Terran vs Zerg example) + live step-by-step UI tour!
- **📡 Real-Time Updates from `sc.starcraft-tmg.com` (`ui/live-feed.js`, `tools/sync_starcraft_tmg.py`)**:
  - Automatically checks `sc.starcraft-tmg.com` live `system_metadata/versions` directly in the browser on boot, on 1-click **📡 Live Sync**, or on a 60-second Live Watch loop — pulling updated **59 Official Units**, **12 Faction Cards**, **47 Tactical Cards**, **15-Part Rulebook + 76 Keywords**, **14 Missions**, **14 Deployments**, **59 Battlefield Maps**, **Global Ranking**, and **UNN Changelogs** with automatic Errata Diff detection!
  - Plus 6-hourly GitHub Actions auto-sync (`.github/workflows/sync-starcraft-tmg.yml`) and 1-click local `Sync-StarCraft-Now.bat`.
- **💰 Live Model & Army Retail Costs from `thrifthammer.com` (`tools/sync_thrifthammer_sc.py`, `data/sc-prices-thrifthammer.js`)**:
  - Synced across all **25 live StarCraft TMG SKUs** from `https://thrifthammer.com/products/?category=starcraft` with full multi-retailer comparison tables (`eBay`, `Warpfire Minis`, `Miniature Market`, `Frontline Gaming`, `Noble Knight Games`, `Archon Studio` MSRP, discount %, and stock status).
  - Includes unit-level box cost badges right on Dice Arena cards AND a **Smart Starter-Set Bundle Optimizer** in the Army Builder that automatically calculates when a Terran/Zerg/Protoss Starter Set saves extra cash over buying individual boxes!
- **🛡️ Command Center Army Builder, 🗺️ Tools of War & 🏆 Live Phone-to-Phone Scoreboard**:
  - Full legal Minerals / Vespene Gas / CP-BM-PE / 5-Slot mustering, Official Starter lists, Portable Seed Codes & Offline QR Share, Printable Tabletop Roster Cheat Sheet, Hobby Paint Tracker, Whole-Army Auditor, Interactive Map & Deployment Editor (`36"×36"`, `54"×36"`, `72"×36"`) with Inch Measure Ruler, 4-Phase Scoreboard with Dynamic Supply Pool & Sticky Mission Markers, Zero-Backend Live Phone-to-Phone Sync, Organised Play Priority Tiebreaker, and Tabletop Three-Pool Fast Dice Tray!

## Quick Start

- **PC & Phone Web Browser (Live HTTPS PWA)**: Open [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)
  - **Install on Phone**: Tap **`📲 Install`** (Android/Chrome/Edge) or Safari **Share → Add to Home Screen** (iPhone/iPad). Includes mobile bottom navigation bar & Screen Wake Lock (`💡`) for tabletop play!
- **Windows PC Local App Window**: Double-click `Start-StarCraft-Calculator.bat`
- **Local Wi-Fi Phone Server**: Double-click `Start-StarCraft-Phone-Server.bat`
- **Sync Latest Official Data & Prices**: Double-click `Sync-StarCraft-Now.bat`
- **Run Automated Test Suite**:
  ```bash
  node tests/engine.test.mjs
  ```

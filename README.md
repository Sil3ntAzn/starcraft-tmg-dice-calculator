# StarCraft: Tabletop Miniatures Game — Visual Dice Arena & Command Center

**Live PC & Phone Web App (GitHub Pages PWA):** [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)

An interactive, offline-capable PC & Phone PWA for **StarCraft: Tabletop Miniatures Game (Archon Studio)** featuring an HD-2D Visual Dice Arena, Official Three-Pool Surge Math Engine, Command Center Army Builder, Tools of War Map Editor & Solo Skirmish AI, 1v1 & 2v2 Live Phone-to-Phone Tabletop Scoreboard, Swiss Tournament Runner, **Real-Time `sc.starcraft-tmg.com` Auto-Sync**, and **Live `thrifthammer.com` US Model Pricing & Deal Alerts**.

## Key Features

- **⚔️ Official StarCraft TMG Three-Pool Combat & Dice Engine (`engine/sc-dice-engine.js`)**:
  - Full implementation of Archon Studio's Core Rules (Parts 2–11): **Attack Pool → Surge / Critical Hit / Dodge Bypass → Armour Pool / Tough → Conditional Evade / Anti-Evade → PIERCE / Protoss Shields / Damage / Casualties / Dynamic Supply Drop**.
  - **🧠 Live Combat Advisor ("Best Play Right Now")**: Compares Hold & Shoot vs Deploy Siege Mode vs Advance & Shoot vs Charge + Melee (+IMPACT) vs Shoot + Charge (respecting `FLYING` restrictions) and surfaces your #1 highest-impact Combat-Tag-legal Ability or Tactical Card spend with 1-click Apply/Activate buttons.
  - **7 Combat Modes** + **9 Deep-Dive Analytics Tabs** (`How Dice Roll`, `8K Kill-Curve & Breakpoints`, `Multi-Squad Focus Fire (2v1–4v1)`, `Charge Odds`, `Funnel & Supply`, `7-Profile Benchmark`, `Upgrade Compare`, `3-Round Attrition`, and `Resource ROI`) + **Best Counters Finder** + **1-Click `1200×630` Shareable Matchup Card PNG Exporter**.
- **🎮 60 FPS HD-2D Koprulu Battlefield Arena & 60 StarCraft II-Accurate Sprites (`ui/arena.js`, `assets/sprites/*.png`)**:
  - **60 unique transparent 256px HD-2D sprites (0 duplicates!)** covering all **59 official units + Deployed Siege Tank (Siege Mode)** across Terran, Zerg & Protoss, with official Archon Studio **Base Sizes (`25mm`–`150mm` / `40×100mm Oval`)** and an interactive True-to-Scale Base Size & `5×2mm` Magnet Guide.
  - **12 Weapon & Ability-Matched Animations & Procedural SFX** + **🎙️ Race Voice Announcer** (Adjutant / Overmind / Executor sci-fi comms DSP, System Voice Picker, plus local browser IndexedDB **Custom StarCraft Audio Pack Importer & 1-Click Live Capture**).
- **🧭 Beginner Academy (9 Chapters) & 🎓 10-Question Tabletop Judge Quiz (`ui/how-to-play.js`)**:
  - Complete plain-English walkthrough with interactive 7-step Playable 1st Turn, SVG Tabletop & 2D LoS diagrams, 18 essential keywords, 8 rookie mistakes, Race Picker, 60-second Guided Spotlight Tour, and a **10-Question Official Tabletop Judge Quiz** with instant rulebook citations and Rank Badges.
- **🛡️ Command Center Army Builder, Hobby Studio & Tournament Packet (`ui/army-builder.js`)**:
  - Legal Minerals / 10% Vespene Gas / 5-Slot mustering, Official Starter Lists, **Army List Doctor**, **Smart Upgrade Optimizer**, **12-Threat Tournament Matchup Heat Matrix**, **3-Unit Side-by-Side Comparator**, **Hobby Paint Tracker & `5×2mm` Magnet Calculator**, and **🏆 1-Click Complete Tournament Player Packet** (Official Cover Sheet + QR Seed + Unit Datacards + 28 Cut-Out Tokens + 1-Page Pocket Cheat Sheet).
- **💰 Live Model Prices, Cart Splitter & Target-Price Alerts from `thrifthammer.com` (`data/sc-prices-thrifthammer.js`)**:
  - Synced across all **25 live StarCraft TMG US SKUs** with multi-retailer tables, **Owned Boxes Collection**, **Smart Starter-Set & Budget Builder**, **Cheapest-Store Cart Splitter**, **🛒 Missing Boxes Shopping Checklist**, `🔥 HOT` Deals, **★ Wishlist**, and custom **🎯 Target-Price Alerts**.
- **🗺️ Tools of War: Map Editor, 2D LoS, Templates & Solo Skirmish AI (`ui/tactical-map.js`, `ui/skirmish-sandbox.js`)**:
  - Interactive `36"×36"` / `54"×36"` / `72"×36"` Map Editor with **2D Line-of-Sight & Cover Tester**, True-Scale Unit Base Dropper, **Blast (`BT`) & Flamer (`FT`) Template Hit Counters** (`Send to Arena`), all 14 Missions, 14 Deployments, 59 Maps, Custom Mission Creator, and **🤖 Solo Tabletop Skirmish (vs Rookie / Veteran / Brutal AI)** with custom army import and signature squad abilities.
- **🏆 1v1 & 2v2 Team Scoreboard, Phone-to-Phone QR Sync & Swiss Tournament Runner (`ui/scoreboard.js`, `ui/tournament.js`, `ui/fast-roller.js`)**:
  - Full 4-Phase companion with **1v1 / 2v2 Teams** (`2× Team Supply Pool` & Team Alpha vs Team Bravo markers), Live Card Hand (`Ready ↔ Exhausted`), unit status tokens, Game-Night Fullscreen Mode, zero-backend Phone-to-Phone QR Sync, **🏅 4–16 Player Swiss Tournament Runner**, **🎲 Three-Pool Dice Tray**, Global Ranking & UNN Changelogs, Career Battle Reports, and **Full PC↔Phone Profile Backup / Transfer Code (`SCTMG-BK1-...`)**.
- **📡 Real-Time Auto-Sync (`ui/live-feed.js`, `.github/workflows/sync-starcraft-tmg.yml`)**:
  - Live in-browser sync from `sc.starcraft-tmg.com` (Units, Cards, 15-Part Rulebook & 76 Keywords, Missions, Maps, Rankings, UNN Changelogs + Errata Diffs) plus 6-hourly GitHub Actions auto-sync and Dark / OLED / Light / Colorblind themes.

## Quick Start

- **PC & Phone Web Browser (Live HTTPS PWA)**: Open [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)
  - **Install on Phone**: Tap **`📲 Install`** (Android/Chrome/Edge) or Safari **Share → Add to Home Screen** (iPhone/iPad). Includes mobile bottom navigation bar & Screen Wake Lock (`💡`).
- **Windows PC Local App Window**: Double-click `Start-StarCraft-Calculator.bat`
- **Local Wi-Fi Phone Server**: Double-click `Start-StarCraft-Phone-Server.bat`
- **Sync Latest Official Data & Prices**: Double-click `Sync-StarCraft-Now.bat`
- **Run Automated Test Suite (57 Tests)**:
  ```bash
  node tests/engine.test.mjs
  ```

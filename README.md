# StarCraft: Tabletop Miniatures Game — Visual Dice Arena & Command Center

**Live PC & Phone Web App (GitHub Pages PWA):** [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)

An interactive, offline-capable PC & Phone PWA for **StarCraft: Tabletop Miniatures Game (Archon Studio)** featuring an HD-2D Visual Dice Arena, Official Three-Pool Surge Math Engine, Command Center Army Builder, Tools of War Map Editor & Solo Skirmish AI, 1v1 & 2v2 Live Phone-to-Phone Tabletop Scoreboard, Swiss Tournament Runner, **Real-Time `sc.starcraft-tmg.com` Auto-Sync**, and **Live `thrifthammer.com` US Model Pricing & Deal Alerts**.

## Key Features

- **⚔️ Official StarCraft TMG Three-Pool Combat & Dice Engine (`engine/sc-dice-engine.js`)**:
  - Full implementation of Archon Studio's Core Rules (Parts 2–11): **Attack Pool → Surge / Critical Hit / Dodge Bypass → Armour Pool / Tough → Conditional Evade / Anti-Evade → PIERCE / Protoss Shields / Damage / Casualties / Dynamic Supply Drop**.
  - **🧠 Live Combat Advisor ("Best Play Right Now")**: Compares Hold & Shoot vs Deploy Siege Mode vs Advance & Shoot vs Charge + Melee (+IMPACT) vs Shoot + Charge (respecting `FLYING` restrictions) and surfaces your #1 highest-impact Combat-Tag-legal Ability or Tactical Card spend with 1-click Apply/Activate buttons.
  - **7 Combat Modes** + **9 Deep-Dive Analytics Tabs** (`How Dice Roll`, `8K Kill-Curve & Breakpoints`, `Multi-Squad Focus Fire (2v1–4v1)`, `Charge Odds`, `Funnel & Supply`, `7-Profile Benchmark`, `Upgrade Compare`, `3-Round Attrition`, and `Resource ROI`) + **Best Counters Finder** + **1-Click `1200×630` Shareable Matchup Card PNG** & **🎬 Animated `.webm` Battle Replay Clip Exporter**.
- **🔍 Universal `Ctrl+K` Command Palette, 🖨️ True-Scale `1:1` Proxy Printer & 🧩 Commander Tactical Puzzles (`ui/command-hub.js`)**:
  - Press **`Ctrl+K`** (or tap `🔍 Search`) anywhere to jump directly to any of the 59 units, `"Unit A vs Unit B"` live matchups, 76 rules keywords, 59 cards, `$XX` ThriftHammer deals, or 14 missions.
  - **🖨️ True-Scale `1:1` Proxy Miniature & Template Print Studio**: Print millimeter-exact Archon Studio paper proxy cut-outs (`32mm`–`150mm` + `40×100mm Oval`, including a 1-click **Wave 3/4 Unreleased Pack** & Active Army loader) with authentic SC2 sprites, a `50mm` printer calibration bar, **3" Blast Template (`76.2mm`)**, **8" Flamer Template (`203.2mm`)**, **3" Control Ring**, and **6" Measuring Gauge**.
  - **🧩 6 StarCraft Commander Tactical Puzzles**: Playable official-rules scenarios with Commander Rank progression (`Recruit → Grand Admiral`) and 1-click live replay in the HD-2D Arena.
- **🎮 HD-2D Koprulu Battlefield Arena (`ui/arena.js`, `assets/sprites/*.png`)**
  - **62 transparent 256 px sprites** cover all **59 bundled units**, both deployed Siege Tanks, and the Winged Speedling. The app caches the artwork for offline play. [Sprite revisions and references](docs/sprite-review.md).
  - The interactive Base Size and Magnet Guide covers `25mm`–`150mm` round bases and the `40×100mm` oval.
  - Official card sheets and model references are linked from the roster. Use **Add art** on a unit card to upload a miniature photo or transparent sprite for that unit throughout the app. Custom images stay on the device and are included in JSON profile backups.
  - **Share & Backup** builds a repeatable Arena link with squad sizes, combat settings, rule overrides, data versions, and the dice seed. Open the link on the same versions to reproduce the battle and main Arena odds. **Roll a Battle** starts a new seed, and **Replay** reuses the current roll.
  - The Arena names the weapon and its target as it fires. The **Tank Mode** preset shows paired Twin Cannon shots, and the **Siege Mode** preset shows the elevated Shock Cannon and its blast. Health, shields, and model counts update on impact. [Archon Siege Tank reference](https://starcraft-tmg.com/news/rules/siege-tank-thunder-from-the-high-ground), [Blizzard StarCraft II reference](https://news.blizzard.com/en-gb/article/16280610/new-terran-tech-schematics).
  - **Weapon and ability animations, procedural sound effects, and a race voice announcer**. Use **Display & audio** to change the battlefield or adjust volume, voice, and custom sound packs.
- **Learn to play (`ui/how-to-play.js`)**
  - Follow a seven-step worked round from deployment through scoring, then try the Marine rifle attack in the Arena. Setup, dice, terrain, the rules quiz, and the official rulebook are available from the guide.
- **Table View** combines the active matchup, unit search, official references, and the physical-roll helper in a compact layout for playing on a phone.
  - In the Arena, **Roll at the table** prepares a weapon with its effective range, attack dice, and modifiers. Enter your real rolls in order and apply the result. If the defender survives, **Continue in Roll Helper** carries its remaining models and damage into the manual helper for the next volley.
  - **Explain this result** breaks down a recorded volley and links the relevant rules. Tap a unit name in the Arena to inspect its artwork, equipped weapons, and statuses.
- **🛡️ Command Center Army Builder, Hobby Studio & Tournament Packet (`ui/army-builder.js`)**:
  - Legal Minerals / 10% Vespene Gas / 5-Slot mustering, Official Starter Lists, **Army List Doctor**, **⚖️ Side-by-Side Army List A/B Tester**, **Smart Upgrade Optimizer**, **12-Threat Tournament Matchup Heat Matrix**, **3-Unit Side-by-Side Comparator**, **💼 Collection Value & "Pile of Shame" Hobby Portfolio + Citadel/Vallejo/Army Painter Shopping List**, **`5×2mm` Magnet Calculator**, and **🏆 1-Click Complete Tournament Player Packet** (Official Cover Sheet + QR Seed + Unit Datacards + 28 Cut-Out Tokens + 1-Page Pocket Cheat Sheet).
- **💰 Live Model Prices, Next-Buy Roadmap, Cart Splitter & Target-Price Alerts from `thrifthammer.com` (`data/sc-prices-thrifthammer.js`)**:
  - Synced across all **25 live StarCraft TMG US SKUs** with multi-retailer tables, **Owned Boxes Collection**, **🚀 "What Should I Buy Next?" Expansion Roadmap**, **Smart Starter-Set & Budget Builder**, **Cheapest-Store Cart Splitter**, **🛒 Missing Boxes Shopping Checklist**, `🔥 HOT` Deals, **★ Wishlist**, and custom **🎯 Target-Price Alerts**.
- **🗺️ Tools of War: Map Editor, 2D LoS, Templates & Solo Skirmish AI (`ui/tactical-map.js`, `ui/skirmish-sandbox.js`)**:
  - Interactive `36"×36"` / `54"×36"` / `72"×36"` Map Editor with **2D Line-of-Sight & Cover Tester**, True-Scale Unit Base Dropper, **Blast (`BT`) & Flamer (`FT`) Template Hit Counters** (`Send to Arena`), all 14 Missions, 14 Deployments, 59 Maps, Custom Mission Creator, and **🤖 Solo Tabletop Skirmish (vs Rookie / Veteran / Brutal AI)** with custom army import and signature squad abilities.
- **🏆 1v1 & 2v2 Team Scoreboard, Phone-to-Phone QR Sync & Swiss Tournament Runner (`ui/scoreboard.js`, `ui/tournament.js`, `ui/fast-roller.js`)**:
  - Full 4-Phase companion with **1v1 / 2v2 Teams** (`2× Team Supply Pool` & Team Alpha vs Team Bravo markers), **📺 Live OBS / Twitch / YouTube Stream Overlay Mode (`?v=overlay`)** (Transparent / Chroma-Green / Dark Studio), Live Card Hand (`Ready ↔ Exhausted`), unit status tokens, Game-Night Fullscreen Mode, zero-backend Phone-to-Phone QR Sync, **🏅 4–16 Player Swiss Tournament Runner**, **🎲 Three-Pool Dice Tray + 🎯 Physical Tabletop "Real-Roll Helper"**, Global Ranking & UNN Changelogs, Career Battle Reports, and **Full PC↔Phone Profile Backup / Transfer Code (`SCTMG-BK1-...`)**.
- **📡 Real-Time Auto-Sync (`ui/live-feed.js`, `.github/workflows/sync-starcraft-tmg.yml`)**:
  - Live in-browser sync from `sc.starcraft-tmg.com` (Units, Cards, 15-Part Rulebook & 76 Keywords, Missions, Maps, Rankings, UNN Changelogs + Errata Diffs) plus 6-hourly GitHub Actions auto-sync and Dark / OLED / Light / Colorblind themes.

## Quick Start

- **PC & Phone Web Browser (Live HTTPS PWA)**: Open [https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/](https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/)
  - **Install on Phone**: Tap **`📲 Install`** (Android/Chrome/Edge) or Safari **Share → Add to Home Screen** (iPhone/iPad). Includes mobile bottom navigation bar & Screen Wake Lock (`💡`).
- **Windows PC Local App Window**: Double-click `Start-StarCraft-Calculator.bat`
- **Local Wi-Fi Phone Server**: Double-click `Start-StarCraft-Phone-Server.bat`
- **Sync Latest Official Data & Prices**: Double-click `Sync-StarCraft-Now.bat`
- **Run the automated tests**
  ```bash
  node tests/engine.test.mjs
  ```

### Track tabletop rolls

- In Arena, pick an opening weapon and select **Roll at the table**. Table View keeps your current step and dice counts on this device, including offline. Select **Resume tabletop roll** after reopening the app.
- Expand **Tabletop roll history** for the last 50 results. **Undo last tabletop roll** restores the previous squad condition and roll inputs.
- In Live, use **Start attack** for the active side, **Attack from squad** on its roster, or **Resolve attack** on the defender’s roster. Confirm the weapon, measured distance, and cover. **Use last setup** loads the squad’s previous weapon setup for review before you roll fresh dice. **Enter hits and saves manually** works for attacks without a weapon profile.
- **Start attack** remembers the squads you picked, even before you enter dice. **Resume attack** on the defending squad’s row reopens a draft and lets you choose the attacker when several drafts are saved. The latest result offers **Correct roll**, **Undo attack**, and **Mark squad activated**. Use **Resume correction** in the timeline to pick up an edit after closing it or reloading offline. If a later attack used the squad’s updated condition, review that roll first.
- **Host Live Room** makes this device the scorekeeper. Share the QR code or viewer link for read-only scoring. The viewer pins the latest attack and its correction, offers **Large text** for across-table viewing, and keeps the last received score available offline. Use **Jump to latest** to see newer timeline entries after browsing older ones.
- **How to play → Practice a Round** includes dice exercises for Surge, cover, and shields. **Compare odds** in Arena compares one opening attack under two settings using the same seeded sample size.

<details>
<summary>Mar Sara backdrop artwork</summary>

The original [frontier refinery backdrop](assets/arena/frontier-refinery.webp) was made with the built-in ImageGen tool.

> Use case: stylized-concept. Create an original wide battlefield background for a sci-fi tabletop simulator. An abandoned mineral refinery sits in a red-rock desert at dusk, with distant cliffs, dim blue equipment lights, and a broad, flat clearing for the miniatures. Render as richly textured, realistic matte-painted environment art from a low three-quarter camera looking across the ground. Keep the horizon near the upper quarter and the middle and lower foreground empty, dark charcoal and muted rust, with restrained dust and a violet-blue dusk sky. Design for an approximately 4:1 center crop as a shallow panoramic viewport; keep the most useful horizon and open terrain in the central horizontal band. Put machinery at the distant edges, no buildings breaking into the center. No units, vehicles, game interface, text, branded designs, logos, or watermarks.

</details>

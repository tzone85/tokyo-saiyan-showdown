# Tokyo Saiyan Showdown

A 3D Saiyan-vs-boss and same-network LAN multiplayer showdown set in neon-lit nighttime Tokyo. Fly over street cover, charge your Ki gauge, unleash rapid Ki Orbs, clash in melee dash combos, transform into Super Saiyan Blue Overdrive, and finish the fight with a charged beam.

![Tokyo Saiyan Showdown — boss fight](screenshots/vegita-final-boss.jpg)

## Credits

**Author: Ahlumile.**

The game — its scenes, core systems, boss AI and combat, finishing blast, flying mechanic, expanded city environment, and HUD — was designed and built by Ahlumile on his dad's machine.

- **~90% Ahlumile** — the entire game: 3D scene, characters, boss AI, combat, finishing blast, flying, environment, HUD, tests. Every gameplay decision is his.
- **~10% production polish** (dad, [@tzone85](https://github.com/tzone85)) — title / pause / win-lose overlays, LAN multiplayer relay, bloom post-processing, .gitignore + CI + Vercel config, README, architecture diagram.

Percentages are net source lines from `git log`; the design and gameplay ideas are 100% Ahlumile's.

## Game Modes

1. **⚡ Solo vs. Vegita AI** — Face Prince Vegita in neon-lit Tokyo with full Ki charging, rapid Ki Orbs, Melee Rush combos, 3D flight over cover, and Finishing Blasts.
2. **🌐 LAN 1v1 Versus (Same Wi-Fi / Network)** — Host a room on your local network and share the generated LAN URL or 4-letter Room Code. Player 1 controls the Saiyan Hero; Player 2 takes full control of Prince Vegita from their own device and camera!
3. **🔥 LAN 2P Co-op Raid (Same Wi-Fi / Network)** — Team up with a friend on the same network as two Saiyan Warriors against an Awakened Raid Boss Vegita (260 HP).
4. **🎮 Same-Keyboard 2P Versus** — Instant two-player versus on one screen (`WASD` vs. `Arrow Keys`).

## Controls

### Player 1 (or Solo / LAN Client)

| Key | Action |
| --- | --- |
| `W` / `S` | move forward / back |
| `A` / `D` | rotate left / right |
| `Shift` | sprint |
| `Space` | jump |
| `F` (hold) | fly (clears cars & sakura trees in 3D!) |
| `J` | rapid Ki Orb projectile (15 DMG, soft homing) |
| `E` | melee dash strike + knockback (20 DMG) |
| `K` (hold) | charge Ki energy gauge |
| `G` | toggle Super Saiyan Blue Overdrive (`1.35x` DMG & speed boost) |
| `U` | Finishing Blast (50 DMG beam) |
| `C` | toggle camera view (3rd-person / 1st-person) |
| `T` | torch on / off |
| `M` | mute / unmute synthwave BGM & anime SFX |
| `Esc` | pause / resume |
| `Enter` | start / replay |

### Player 2 (Same-Keyboard Local 2P Mode)

| Key | Action |
| --- | --- |
| `Arrow Up` / `Down` | move forward / back |
| `Arrow Left` / `Right` | rotate left / right |
| `Right Shift` | sprint |
| `M` / `N` | jump / fly |
| `I` / `O` / `L` / `P` | Ki Orb / Melee Rush / Overdrive / Finishing Blast |

Add `?debug=1` to the URL to show hitbox wireframes.

## Run it locally & Play on Same Network (LAN)

```bash
npm install
npm run dev    # dev server + LAN WebSocket relay on http://0.0.0.0:5173
npm test       # unit tests across all pure game & multiplayer logic
npm run build  # production build → dist/
npm run lan    # serve production dist/ + LAN WebSocket relay on your Wi-Fi
```

### How to play Multiplayer on the same Wi-Fi:
1. Run `npm run dev` (or `npm run build && npm run lan`) on the Host computer.
2. On the title screen, select **🌐 LAN 1v1 Versus** or **🔥 LAN 2P Co-op Raid** and click **Host LAN Room**.
3. Copy the displayed LAN URL (e.g. `http://192.168.1.42:5173/?room=SAJN`) and open it on any other laptop, desktop, tablet, or phone on the same Wi-Fi (or open a second browser tab and enter the 4-letter Room Code).
4. Press **Enter / Start** to battle!

## Architecture

The core game logic is written as **pure functions** — each module takes `(state, input, dt)` and returns new state. The scene orchestrator does the impure work: WebGL rendering, Web Audio synthesis, DOM, input events, and the WebSocket / BroadcastChannel LAN transport.

See [`docs/architecture.svg`](docs/architecture.svg) for the full diagram.

![Architecture](docs/architecture.svg)

## Deploying

Vercel picks up `vercel.json` automatically:

```bash
npx vercel        # first-time link + preview deploy
npx vercel --prod # ship it
```

## Screenshots

| | |
| --- | --- |
| ![Daytime city](screenshots/daytime-city.jpg) | ![Grass and long street](screenshots/grass-long-street.jpg) |
| ![Boss fight](screenshots/vegita-ai-attack.jpg) | ![Finishing blast](screenshots/daytime-finishing-blast.jpg) |
| ![Boss under fire](screenshots/vegita-ai-finishing-blasts.jpg) | ![Vegita defeated](screenshots/vegita-final-boss-defeated.jpg) |

More in [`screenshots/`](./screenshots).

## Built with

- [Three.js](https://threejs.org/) — 3D scene and post-processing (`UnrealBloomPass`)
- [Vite](https://vitejs.dev/) — dev server, build, and embedded LAN WebSocket relay plugin
- [Vitest](https://vitest.dev/) — pure-logic unit tests
- Web Audio API — zero-dependency procedural anime SFX & cyberpunk synthwave BGM

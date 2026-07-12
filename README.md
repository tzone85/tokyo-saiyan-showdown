# Tokyo Saiyan Showdown

A 3D Saiyan-vs-boss showdown set in neon-lit nighttime Tokyo. Fly, dodge cover, and finish the fight with a charged blast.

![Tokyo Saiyan Showdown — boss fight](screenshots/vegita-final-boss.jpg)

## Credits

**Author: Ahlumile.**

The game — its scenes, core systems, boss AI and combat, finishing blast, flying mechanic, expanded city environment, and HUD — was designed and built by Ahlumile on his dad's machine.

- **~90% Ahlumile** — the entire game: 3D scene, characters, boss AI, combat, finishing blast, flying, environment, HUD, tests. Every gameplay decision is his.
- **~10% production polish** (dad, [@tzone85](https://github.com/tzone85)) — title / pause / win-lose overlays, hiding the debug wireframes, bloom post-processing, .gitignore + CI + Vercel config, README, architecture diagram.

Percentages are net source lines from `git log`; the design and gameplay ideas are 100% Ahlumile's.

## What to do

Vegita has landed in neon Tokyo. Power up to Super Saiyan, fly if you have to, dodge his energy blasts, and put him down with your own finishing blast.

## Controls

| Key | Action |
| --- | --- |
| `W` / `S` | move forward / back |
| `A` / `D` | rotate left / right |
| `Shift` | sprint |
| `Space` | jump |
| `F` (hold) | fly |
| `K` | ki burst |
| `U` | finishing blast |
| `C` | toggle camera view (3rd person / cinematic) |
| `T` | torch on / off |
| `Esc` | pause / resume |
| `Enter` | start / replay |

Add `?debug=1` to the URL to show hitbox wireframes.

## Run it locally

```bash
npm install
npm run dev    # dev server on http://127.0.0.1:5173
npm test       # 69 tests, all pure game logic
npm run build  # production build → dist/
```

## Architecture

The core game logic is written as **pure functions** — each module takes `(state, input, dt)` and returns new state. The scene orchestrator does the impure work: WebGL rendering, DOM, input events, RAF loop.

That boundary is intentional. See [`docs/architecture.svg`](docs/architecture.svg) for the full diagram. It doubles as the seam where server-authoritative netcode can slot in when Ahlumile wants online play with his friends.

![Architecture](docs/architecture.svg)

## Deploying

Vercel picks up `vercel.json` automatically:

```bash
npx vercel        # first-time link + preview deploy
npx vercel --prod # ship it
```

Or GitHub → Vercel dashboard → Import Project.

## Screenshots

| | |
| --- | --- |
| ![Daytime city](screenshots/daytime-city.jpg) | ![Grass and long street](screenshots/grass-long-street.jpg) |
| ![Boss fight](screenshots/vegita-ai-attack.jpg) | ![Finishing blast](screenshots/daytime-finishing-blast.jpg) |
| ![Boss under fire](screenshots/vegita-ai-finishing-blasts.jpg) | ![Vegita defeated](screenshots/vegita-final-boss-defeated.jpg) |

More in [`screenshots/`](./screenshots).

## Built with

- [Three.js](https://threejs.org/) — 3D scene and post-processing
- [Vite](https://vitejs.dev/) — dev server and build
- [Vitest](https://vitest.dev/) — pure-logic tests
- [Phaser](https://phaser.io/) — legacy 2D sandbox (Ahlumile's earlier iteration, kept for history)

## Future

- Online play (server-authoritative lockstep — the pure-logic seam is ready for it).
- Sound effects and music.
- More stages beyond neon Tokyo.

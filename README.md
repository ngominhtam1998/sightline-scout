# SIGHTLINE SCOUT — VALORANT Tactical Scouting, Utility Placement Vector Atlas & Operator Profiler

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** · **Category 1: VALORANT** + **Bonus: Best AI-Powered Workflow Story**  
> Built in **JetBrains WebStorm 2026.3.0.1** · **Zero external runtime dependencies** (native Node.js 24 `zlib.createZstdDecompress()`) · **100% `LICENSE.md` Compliant**

- **Live Web App (Synthetic Pro VALORANT Sandbox + Client-Side CSV Loader):** https://ngominhtam1998.github.io/sightline-scout/
- **Open-Source MIT Repository (with shared `.idea/` WebStorm configs):** https://github.com/ngominhtam1998/sightline-scout
- **AI & JetBrains Engineering Workflow Story:** [AI_SHOWCASE.md](./AI_SHOWCASE.md)

---

## Why SIGHTLINE SCOUT?

Professional VALORANT & Game Changers coaches (supporting **Cloud9** in VCT Americas and **Cloud9 GC** in Game Changers) need two actionable tactical layers before stepping on stage:

1. **Utility Placement & 3D Aim Vector Atlas (Blueprint #1):**
   - Joins official GRID `val/events_{seriesId}_grid.jsonl.zst` feeds with `val-ability-supplements/{seriesId}.jsonl.zst` on `grid_event_id == events[].id`.
   - Plots interactive **HTML5 Canvas 2D Tactical Map Radars** scaled dynamically to each map's exact real GRID `map.bounds` (`cm`), showing **interpolated cast coordinates `(x, y)`**, **3D aim direction rays `(view.x, view.y)`**, **spike plant zones**, and **4-phase round execute timing histograms** (`0–20s Early Info`, `20–45s Default`, `45–75s Site Hit`, `75s+ Late/Post-Plant`).
   - Strictly enforces every `val-ability-supplements/README.md` caveat: falls back to nearest frame (`min |offset_ms|`) whenever `quality === "gap_exceeded"` (never using `interpolated`), skips `missing_both`, and flags 1 Hz VCT Americas 2025 low-rate series (`interval >= 700ms`).
2. **Operator Tendency & Sniper Profiler (Blueprint #2):**
   - Tracks every **Operator (`operator`)** purchase at `round-ended-freezetime`, every **Operator kill sightline vector (`killer (x, y) → victim (x, y)`)**, opening **First Blood** duels, engagement distance (meters), **Attack vs Defense Op buy rate**, **Round Win Rate With vs Without Op**, **Op Survival Rate**, and **Sniper Threat Score (`0–100`)** with concrete `$4,700+` counter-economy coaching triggers.
3. **Bo3 / Bo5 Automated Map Veto & One-Click Markdown Coach Brief:**
   - Compares Attack/Defense WR, Pistol WR, Post-Plant conversion, top Agent Compositions, and Bayesian-smoothed map edges (`PICK EDGE` / `BAN TARGET` / `DECIDER`), and exports a complete Markdown scouting dossier in one click.

---

## Strict GRID `LICENSE.md` Compliance

- **Zero proprietary GRID files** (`.zst`, `.jsonl`, `meta/*.csv`, `series.csv`, or `.cache/` extracts) are committed to git or hosted publicly on GitHub Pages.
- The live GitHub Pages deployment boots cleanly on a labeled **Synthetic Pro VALORANT Sandbox** (`src/data/syntheticSandbox.js`) and includes a **100% client-side browser CSV loader** (`meta/games.csv` + `meta/rosters.csv`, zero server upload).
- Locally, point `STL_DATA_DIR` to your external clone of `cloud9esports/stl-hackathon-2026-grid-starter`:

```bash
# Requires Node.js 24+ (zero npm install needed!)
git clone https://github.com/ngominhtam1998/sightline-scout.git
cd sightline-scout

# 1. Run all 8 deterministic + live official GRID .jsonl.zst + ability-supplement tests
STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter npm test

# 2. Stream all 857 official GRID VALORANT feeds + 856 ability-aim supplements into gitignored .cache/
STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter npm run index:grid

# 3. Launch the local War Room on http://127.0.0.1:4174
STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter npm start
```

---

## Architecture

```text
sightline-scout/
├── .idea/                           # Shared JetBrains WebStorm 2026.3.0.1 configs & 3 npm Run Configs
├── index.html                       # 4-tab VALORANT Tactical War Room shell
├── styles.css                       # 1920x1080 broadcast dark telemetry stylesheet
├── src/
│   ├── engine/valorantEngine.js     # Pure isomorphic utility atlas, Op profiler, map veto & CSV builder
│   ├── etl/gridValParser.js         # Native Node 24 zstd streamer + supplement join + caveat guards
│   ├── etl/buildIndexCli.js         # Local gitignored .cache/val_tactical_index.json builder
│   ├── data/syntheticSandbox.js     # 100% fictional 6-squad sandbox for static GitHub Pages
│   ├── server/server.js             # Zero-dependency local HTTP server (/api/corpus, /api/health)
│   └── ui/app.js                    # Canvas 2D tactical radar, sightlines & interactive controller
└── tests/sightlineScout.test.mjs    # 8 automated unit + live official GRID zstd streaming tests
```

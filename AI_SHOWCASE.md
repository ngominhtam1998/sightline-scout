# AI-Powered Engineering Workflow Story — SIGHTLINE SCOUT (JetBrains WebStorm 2026.3.0.1)

> Submitted for the **Bonus Prize: Best AI-Powered Workflow Story** on **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 (Category 1: VALORANT)**.

## 1. Human + AI + JetBrains WebStorm Development Loop

**SIGHTLINE SCOUT** was engineered from scratch inside **JetBrains WebStorm 2026.3.0.1** (using committed `.idea/` workspace metadata, 3 shared npm Run Configurations, and `Project_Default.xml` static inspections) paired with an autonomous AI coding agent operating under strict fail-closed verification gates:

1. **Schema-First Real-Data Inspection Before Writing ETL Code:**
   - Rather than guessing VALORANT GRID event keys, we streamed live envelopes from both **2025 VCT Americas (`events_2748750` — Cloud9 vs G2 Esports)** and **2026 Game Changers NA (`events_2972936` — HIMMERS vs Cloud9 GC)** plus their paired `val-ability-supplements/*.jsonl.zst` files directly using Node.js 24's built-in `zlib.createZstdDecompress()`.
   - This immediately revealed a crucial real-data nuance: VALORANT GRID feeds do **not** emit `player-purchased-item` events for round buys (`Sample Buy: null`) — Operator buys live inside **`round-ended-freezetime`** (`player.inventory.items` containing `"operator"`), while Operator kills live inside **`player-killed-player`** (`actor.stateDelta.round.weaponKills.operator`) alongside exact killer and victim `(x, y)` coordinates!
2. **Systems Performance Engineering on a 160 GB Uncompressed Corpus:**
   - Uncompressed, the 857 VALORANT GRID feeds + 856 ability-aim supplements exceed **160 GB** of JSON Lines, with `player-damaged-player` and clock ticks accounting for over 70% of envelopes.
   - We paired a **zero-dependency raw-line substring pre-filter** (skipping non-tactical envelopes *before* `JSON.parse()`) with a **bounded concurrent worker pool** and **deterministic stride reservoir sampling** for map vectors, enabling full 857-series + 856-supplement streaming directly from `.zst` into a compact local `.cache/val_tactical_index.json` with zero external packages and zero disk decompression.
3. **Strict Implementation of Every Documented GRID & Supplement Caveat:**
   - **`val-ability-supplements` `gap_exceeded` Contract (`resolveSupplementPose`):** Per `val-ability-supplements/README.md`, whenever `quality === "gap_exceeded"`, `interpolated` is ignored and the nearest frame by `|offset_ms|` is selected; 1 Hz VCT Americas 2025 series (`interval >= 700ms`) are automatically flagged as `lowRate` in the War Room UI.
   - **Abandoned / Restarted Map Rollbacks:** Explicitly handles `series-!started-game` by purging rolled-back `gameId` accumulators, separates multi-session files at `grid-started-feed`, discards invalid sessions (`valid: false`), and keys teams strictly by GRID `teamId` so duplicate broadcast names (`Shopify Rebellion Gold`) never merge.
4. **JetBrains WebStorm 2026.3.0.1 Headless Static Inspections (`inspect.bat`) & Real Defects Resolved:**
   - Shared `.idea/runConfigurations/` (`Start Local GRID VALORANT War Room`, `Build Official GRID VALORANT Index`, `Run Deterministic & GRID Tests`) and `Project_Default.xml` inspections ran directly via `WebStorm/bin/inspect.bat`, catching and resolving **4 real warnings before release**:
     1. `JSUnusedGlobalSymbols` (`src/engine/valorantEngine.js:11`): removed unused exported constant `ABILITY_CATEGORIES`.
     2. `TrivialIfJS` (`src/engine/valorantEngine.js:395`): simplified redundant filter branch to direct boolean return.
     3. `JSCheckFunctionSignatures` (`src/etl/buildIndexCli.js:22`): added explicit JSDoc `@param` callback typing on `buildOfficialValCorpus`.
     4. `CssInvalidPseudoSelector` / `CssInvalidHtmlTagReference` (`src/ui/app.js:305`): replaced template-interpolated inline `style="width:${pct}%"` with clean `data-pct` + DOM `.style.width` assignment.
   - All **8/8** Node.js tests (`npm test`) pass — including Test #2 (supplement `gap_exceeded` + 1 Hz `lowRate` guard), Test #6 (strict `title=val` & `session_valid=True` CSV filtering), Test #7 (duplicate team name disambiguation), and Test #8 (live streaming join on real Cloud9 GC `events_2972936` + `val-ability-supplements/2972936`).
5. **Fail-Closed QA & Zero-Leakage License Enforcement:**
   - Every commit passes a `git diff --cached --name-only` license audit verifying **`0` GRID/cache files staged**.
   - Live headless browser QA verifies **`0` console errors, `0` uncaught exceptions, and `0` horizontal overflow** across both Local Official GRID mode and live GitHub Pages (`SYNTHETIC_SANDBOX`).

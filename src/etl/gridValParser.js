/**
 * SIGHTLINE SCOUT — Native Zero-Dependency Node.js 24 Zstd Streaming ETL for Official GRID VALORANT + Ability Supplements
 *
 * Streams all val/events_{seriesId}_grid.jsonl.zst AND joins val-ability-supplements/{seriesId}.jsonl.zst
 * directly via built-in node:zlib.createZstdDecompress() with ZERO external npm packages.
 *
 * Strictly enforces every documented GRID data caveat:
 *   1. Drops rolled-back abandoned maps (`series-!started-game` -> discards all events for that gameId)
 *   2. Separates multi-session feeds (`2855006`, `2890336`) at `grid-started-feed` and keeps ONLY valid sessions (`valid !== false`)
 *   3. Joins supplement casts via `grid_event_id == events[].id` and honors `gap_exceeded` & `lowRate` (1 Hz VCT Americas 2025)
 *   4. Keys teams by GRID `teamId` (prevents collision between duplicate names like "Shopify Rebellion Gold")
 *   5. Uses a fast raw-line substring pre-filter BEFORE JSON.parse() + bounded concurrency for ~10x speedup on 160 GB uncompressed JSONL!
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import {
  classifyAbilityCategory,
  formatSlug,
  parseCsvText,
  resolveSupplementPose,
} from "../engine/valorantEngine.js";

const RELEVANT_LINE_MARKERS = [
  "round-ended-freezetime",
  "player-killed-player",
  "player-used-ability",
  "player-completed-plantBomb",
  "team-won-round",
  "series-!started-game",
  "grid-started-feed",
  "series-ended-game",
  "\"includesFullState\":true",
];

function isLineRelevant(line) {
  for (let i = 0; i < RELEVANT_LINE_MARKERS.length; i++) {
    if (line.includes(RELEVANT_LINE_MARKERS[i])) return true;
  }
  return false;
}

/**
 * Stream a single .jsonl.zst file line by line without decompressing to disk.
 */
export async function streamZstLines(filePath, onLine) {
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath).pipe(zlib.createZstdDecompress()),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    if (line) onLine(line);
  }
}

/**
 * Load all in_grid ability-cast poses from val-ability-supplements/{seriesId}.jsonl.zst keyed by grid_event_id.
 */
export async function loadAbilitySupplementMap(suppPath) {
  const byEventId = new Map();
  if (!suppPath || !fs.existsSync(suppPath)) return byEventId;

  await streamZstLines(suppPath, (line) => {
    if (!line.includes("\"in_grid\":true")) return;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      return;
    }
    if (!rec.grid_event_id) return;
    const pose = resolveSupplementPose(rec);
    if (pose) {
      byEventId.set(rec.grid_event_id, {
        ability: rec.ability || "",
        slot: rec.slot || "",
        pose,
      });
    }
  });

  return byEventId;
}

/**
 * Stream and parse a single VALORANT GRID series + its optional ability supplement into structured per-game tactical records.
 */
export async function parseSingleValSeries(feedPath, suppPath = null, eventName = "") {
  const suppMap = await loadAbilitySupplementMap(suppPath);

  // Split sessions at grid-started-feed to cleanly handle multi-session files (e.g. 2855006, 2890336)
  let sessions = [];
  let cur = null;

  const startSession = () => {
    cur = {
      valid: true,
      rolledBackGames: new Set(),
      finalState: null,
      mapBounds: {},
      // Per-game live accumulators keyed by gameId
      games: new Map(),
      activeGameId: null,
      roundSeq: 0,
      roundStartMs: 0,
      roundOpHolders: new Map(), // teamId -> Set<playerId>
      roundPlayerInfo: new Map(), // playerId -> { name, teamId, side, agent }
      roundFirstBloodTaken: false,
      roundEvents: [], // buffered per-round casts & op kills until team-won-round tells us who won
    };
    sessions.push(cur);
  };

  const ensureGameAcc = (gameId, mapName = "") => {
    if (!cur.games.has(gameId)) {
      cur.games.set(gameId, {
        gameId,
        map: mapName ? String(mapName).toLowerCase() : "",
        roundsMeta: [],
        utilityCasts: [],
        plants: [],
        opVectors: [],
        playerRounds: new Map(),
      });
    }
    const g = cur.games.get(gameId);
    if (mapName && !g.map) g.map = String(mapName).toLowerCase();
    return g;
  };

  startSession();

  await streamZstLines(feedPath, (line) => {
    if (!isLineRelevant(line)) return;
    let env;
    try {
      env = JSON.parse(line);
    } catch {
      return;
    }
    const occurredMs = Date.parse(env.occurredAt || "") || 0;

    for (const ev of env.events || []) {
      const type = ev.type;

      if (type === "grid-started-feed" && cur.finalState !== null) {
        startSession();
      }

      if (ev.includesFullState && ev.seriesState) {
        cur.finalState = ev.seriesState;
        if (ev.seriesState.valid === false) cur.valid = false;
        for (const g of ev.seriesState.games || []) {
          if (g.map?.name && g.map?.bounds?.min && g.map?.bounds?.max) {
            cur.mapBounds[String(g.map.name).toLowerCase()] = g.map.bounds;
          }
          if (g.id && g.map?.name) ensureGameAcc(g.id, g.map.name);
        }
      }

      // Handle abandoned / restarted map rollback (GRID Data Caveat #2)
      if (type === "series-!started-game") {
        const rolledId = ev.target?.id || ev.seriesStateDelta?.games?.[0]?.id;
        if (rolledId) {
          cur.rolledBackGames.add(String(rolledId));
          cur.games.delete(String(rolledId));
        }
        continue;
      }

      if (type === "round-ended-freezetime") {
        const stateGames = ev.seriesState?.games || [];
        const liveGame = stateGames.find((g) => g.started && !g.finished) || stateGames[stateGames.length - 1];
        if (!liveGame || !liveGame.id || cur.rolledBackGames.has(String(liveGame.id))) continue;

        cur.activeGameId = String(liveGame.id);
        const mapName = String(liveGame.map?.name || "").toLowerCase();
        if (mapName && liveGame.map?.bounds?.min && liveGame.map?.bounds?.max) {
          cur.mapBounds[mapName] = liveGame.map.bounds;
        }
        const gAcc = ensureGameAcc(cur.activeGameId, mapName);
        const segs = liveGame.segments || [];
        cur.roundSeq = segs.length > 0 ? (segs[segs.length - 1].sequenceNumber || segs.length) : cur.roundSeq + 1;
        cur.roundStartMs = occurredMs;
        cur.roundOpHolders = new Map();
        cur.roundPlayerInfo = new Map();
        cur.roundFirstBloodTaken = false;
        cur.roundEvents = [];

        const teamSnapshots = [];
        for (const t of liveGame.teams || []) {
          const tid = String(t.id);
          const opHolders = new Set();
          let teamLoadout = 0;
          for (const p of t.players || []) {
            const pid = String(p.id);
            const items = (p.inventory?.items || []).map((it) => String(it.id || it.name || "").toLowerCase());
            const hasOp = items.includes("operator");
            if (hasOp) opHolders.add(pid);
            teamLoadout += Number(p.loadoutValue || 0);
            cur.roundPlayerInfo.set(pid, {
              id: pid,
              name: String(p.name || "").trim(),
              teamId: tid,
              side: t.side || "attacker",
              agent: String(p.character?.name || p.character?.id || "unknown").toLowerCase(),
              hasOp,
            });
            gAcc.playerRounds.set(pid, (gAcc.playerRounds.get(pid) || 0) + 1);
          }
          cur.roundOpHolders.set(tid, opHolders);
          teamSnapshots.push({
            teamId: tid,
            side: t.side || "attacker",
            hasOp: opHolders.size > 0,
            opPlayerIds: [...opHolders],
            loadout: teamLoadout,
          });
        }

        cur.pendingRound = {
          gameId: cur.activeGameId,
          seq: cur.roundSeq,
          teams: teamSnapshots,
          plantedByTeam: null,
          opFirstBloodTeam: null,
          opFirstBloodPlayer: null,
          opKilledPlayers: new Set(),
        };
        continue;
      }

      if (type === "player-used-ability" && cur.activeGameId && cur.pendingRound) {
        const sup = suppMap.get(ev.id);
        const actorId = String(ev.actor?.id || "");
        const pInfo = cur.roundPlayerInfo.get(actorId);
        const abilityId = String(sup?.ability || ev.target?.state?.id || ev.target?.state?.name || ev.target?.id || "").toLowerCase();
        if (!abilityId || !pInfo) continue;

        const sec = cur.roundStartMs > 0 ? Math.max(0, Math.min(180, (occurredMs - cur.roundStartMs) / 1000)) : 30;
        const cat = classifyAbilityCategory(abilityId);

        let pose = sup?.pose || null;
        let matchedSupplement = Boolean(pose);
        if (!pose) {
          const fallbackPos = ev.actor?.state?.game?.position;
          if (fallbackPos && typeof fallbackPos.x === "number" && typeof fallbackPos.y === "number") {
            pose = { x: Math.round(fallbackPos.x), y: Math.round(fallbackPos.y), vx: 0, vy: 0, quality: "grid_fallback", lowRate: false };
          }
        }

        cur.roundEvents.push({
          kind: "ability",
          teamId: pInfo.teamId,
          side: pInfo.side,
          playerId: actorId,
          player: pInfo.name,
          agent: pInfo.agent,
          ability: abilityId,
          cat,
          sec: Number(sec.toFixed(1)),
          matchedSupplement,
          pose,
        });
        continue;
      }

      if (type === "player-completed-plantBomb" && cur.activeGameId && cur.pendingRound) {
        const actorId = String(ev.actor?.id || "");
        const pInfo = cur.roundPlayerInfo.get(actorId);
        const pos = ev.actor?.state?.game?.position;
        if (pInfo) cur.pendingRound.plantedByTeam = pInfo.teamId;
        if (pos && typeof pos.x === "number" && typeof pos.y === "number" && pInfo) {
          const gAcc = ensureGameAcc(cur.activeGameId);
          gAcc.plants.push({ teamId: pInfo.teamId, x: Math.round(pos.x), y: Math.round(pos.y) });
        }
        continue;
      }

      if (type === "player-killed-player" && cur.activeGameId && cur.pendingRound) {
        const killerId = String(ev.actor?.id || "");
        const victimId = String(ev.target?.id || "");
        const kInfo = cur.roundPlayerInfo.get(killerId);
        const vInfo = cur.roundPlayerInfo.get(victimId);
        const isFirstBlood = !cur.roundFirstBloodTaken || Boolean(ev.actor?.state?.round?.firstKill);
        cur.roundFirstBloodTaken = true;

        if (vInfo?.hasOp) cur.pendingRound.opKilledPlayers.add(victimId);

        const wk = ev.actor?.stateDelta?.round?.weaponKills || ev.actor?.stateDelta?.game?.weaponKills || {};
        if (wk.operator && kInfo) {
          const kPos = ev.actor?.state?.game?.position;
          const vPos = ev.target?.state?.game?.position;
          const distM = kPos && vPos
            ? Number((Math.hypot(kPos.x - vPos.x, kPos.y - vPos.y) / 100).toFixed(1))
            : 22.0;

          if (isFirstBlood) {
            cur.pendingRound.opFirstBloodTeam = kInfo.teamId;
            cur.pendingRound.opFirstBloodPlayer = killerId;
          }

          cur.roundEvents.push({
            kind: "op_kill",
            teamId: kInfo.teamId,
            side: kInfo.side,
            killerId,
            killer: kInfo.name,
            agent: kInfo.agent,
            victim: vInfo?.name || String(ev.target?.state?.name || "").trim(),
            firstBlood: isFirstBlood,
            distM,
            kx: kPos ? Math.round(kPos.x) : null,
            ky: kPos ? Math.round(kPos.y) : null,
            vx2: vPos ? Math.round(vPos.x) : null,
            vy2: vPos ? Math.round(vPos.y) : null,
          });
        }
        continue;
      }

      if (type === "team-won-round" && cur.activeGameId && cur.pendingRound) {
        const winnerTeamId = String(ev.actor?.id || "");
        const gAcc = ensureGameAcc(cur.activeGameId);
        const pr = cur.pendingRound;

        const survivedOpPlayers = new Set();
        for (const ts of pr.teams) {
          for (const pid of ts.opPlayerIds) {
            if (!pr.opKilledPlayers.has(pid)) survivedOpPlayers.add(pid);
          }
        }

        gAcc.roundsMeta.push({
          seq: pr.seq,
          winnerTeamId,
          isPistol: pr.seq === 1 || pr.seq === 13,
          plantedByTeam: pr.plantedByTeam,
          opFirstBloodTeam: pr.opFirstBloodTeam,
          opFirstBloodPlayer: pr.opFirstBloodPlayer,
          teams: pr.teams.map((ts) => ({
            teamId: ts.teamId,
            side: ts.side,
            won: ts.teamId === winnerTeamId,
            hasOp: ts.hasOp,
            opPlayerIds: ts.opPlayerIds,
            opSurvived: ts.opPlayerIds.some((pid) => survivedOpPlayers.has(pid)),
          })),
        });

        for (const re of cur.roundEvents) {
          const won = re.teamId === winnerTeamId;
          if (re.kind === "ability") {
            gAcc.utilityCasts.push({ ...re, won });
          } else if (re.kind === "op_kill") {
            gAcc.opVectors.push({ ...re, won });
          }
        }

        cur.pendingRound = null;
        cur.roundEvents = [];
      }
    }
  });

  // Select the valid finished session with the most finished games
  const validSessions = sessions.filter((s) => s.valid && s.finalState && s.finalState.valid !== false && (s.finalState.games || []).length > 0);
  if (validSessions.length === 0) return null;

  validSessions.sort((a, b) => (b.finalState.games?.length || 0) - (a.finalState.games?.length || 0));
  const best = validSessions[0];
  const finishedGames = (best.finalState.games || []).filter(
    (g) => g.finished && !best.rolledBackGames.has(String(g.id)) && (g.teams || []).length === 2
  );
  if (finishedGames.length === 0) return null;

  const parsedGames = [];
  for (const g of finishedGames) {
    const gid = String(g.id);
    const mapName = String(g.map?.name || "unknown").toLowerCase();
    const gAcc = best.games.get(gid) || { roundsMeta: [], utilityCasts: [], plants: [], opVectors: [], playerRounds: new Map() };
    parsedGames.push({
      gameId: gid,
      map: mapName,
      event: eventName,
      teams: g.teams.map((t) => ({
        id: String(t.id),
        name: String(t.name || "").trim(),
        score: Number(t.score || 0),
        won: Boolean(t.won),
        players: (t.players || []).map((p) => ({
          id: String(p.id),
          name: String(p.name || "").trim(),
          agent: String(p.character?.name || p.character?.id || "unknown").toLowerCase(),
          kills: Number(p.kills || 0),
          deaths: Number(p.deaths || 0),
          rounds: gAcc.playerRounds.get(String(p.id)) || (Number(g.teams[0].score || 0) + Number(g.teams[1].score || 0)),
        })),
      })),
      roundsMeta: gAcc.roundsMeta,
      utilityCasts: gAcc.utilityCasts,
      plants: gAcc.plants,
      opVectors: gAcc.opVectors,
    });
  }

  return {
    seriesId: String(best.finalState.id || ""),
    event: eventName,
    mapBounds: best.mapBounds,
    games: parsedGames,
  };
}

function pushBounded(arr, item, limit, seenCount) {
  if (arr.length < limit) {
    arr.push(item);
    return;
  }
  // Deterministic stride reservoir sampling (reproducible across runs!)
  const idx = seenCount % limit;
  if (seenCount % Math.max(2, Math.floor(seenCount / limit)) === 0) {
    arr[idx] = item;
  }
}

/**
 * Stream ALL official GRID VALORANT series + ability supplements from STL_DATA_DIR into a compact aggregate corpus.
 * @param {string} dataDir
 * @param {{ maxSeries?: number, concurrency?: number, onProgress?: ((p: object) => void) | null }} [options]
 */
export async function buildOfficialValCorpus(dataDir, { maxSeries = Infinity, concurrency = Math.min(6, Math.max(2, os.cpus().length - 1)), onProgress = null } = {}) {
  const seriesCsvPath = path.join(dataDir, "val", "series.csv");
  if (!fs.existsSync(seriesCsvPath)) {
    throw new Error(`Missing val/series.csv under STL_DATA_DIR=${dataDir}`);
  }

  const seriesRows = parseCsvText(fs.readFileSync(seriesCsvPath, "utf8")).slice(0, maxSeries);

  // Load canonical team names from meta/teams.csv so renamed teams ("MIBR (2)") merge cleanly by teamId
  const canonicalTeams = new Map();
  const teamsCsvPath = path.join(dataDir, "meta", "teams.csv");
  if (fs.existsSync(teamsCsvPath)) {
    for (const r of parseCsvText(fs.readFileSync(teamsCsvPath, "utf8"))) {
      if (String(r.title || "").toLowerCase() === "val") {
        canonicalTeams.set(String(r.team_id), String(r.name || "").trim());
      }
    }
  }

  const teamStore = new Map();
  const mapBounds = {};
  const eventsSet = new Set();
  let validSeriesCount = 0;
  let totalGamesCount = 0;
  let totalRoundsCount = 0;
  let totalAbilityCasts = 0;
  let totalOpKills = 0;
  let processed = 0;

  const ensureTeam = (id, fallbackName, eventName) => {
    const tid = String(id);
    if (!teamStore.has(tid)) {
      const canonical = canonicalTeams.get(tid) || fallbackName || `Team ${tid}`;
      const region = /Game Changers/i.test(eventName)
        ? "Game Changers"
        : /Masters/i.test(eventName)
          ? "VCT Masters"
          : "VCT Americas";
      teamStore.set(tid, {
        id: tid,
        name: canonical,
        region,
        games: 0,
        wins: 0,
        rounds: 0,
        roundsWon: 0,
        atkRounds: 0,
        atkWins: 0,
        defRounds: 0,
        defWins: 0,
        pistolRounds: 0,
        pistolWins: 0,
        plantRounds: 0,
        postPlantWins: 0,
        opRounds: 0,
        opRoundWins: 0,
        opAtkRounds: 0,
        opDefRounds: 0,
        opKills: 0,
        opFirstBloods: 0,
        opFirstBloodWins: 0,
        opSurvivedRounds: 0,
        utilityTotal: 0,
        supplementMatched: 0,
        lowRateCasts: 0,
        abilityCounts: new Map(),
        maps: {},
        players: new Map(),
      });
    }
    return teamStore.get(tid);
  };

  const ensureMap = (teamObj, mapName) => {
    if (!teamObj.maps[mapName]) {
      teamObj.maps[mapName] = {
        games: 0,
        wins: 0,
        atkRounds: 0,
        atkWins: 0,
        defRounds: 0,
        defWins: 0,
        pistolRounds: 0,
        pistolWins: 0,
        plantRounds: 0,
        postPlantWins: 0,
        opRounds: 0,
        opKills: 0,
        compCounts: new Map(),
        utilitySeen: 0,
        utilityCasts: [],
        plantsSeen: 0,
        plants: [],
        opSeen: 0,
        opVectors: [],
      };
    }
    return teamObj.maps[mapName];
  };

  const ensurePlayer = (teamObj, pid, pname) => {
    const key = String(pid);
    if (!teamObj.players.has(key)) {
      teamObj.players.set(key, {
        id: key,
        name: pname || key,
        games: 0,
        rounds: 0,
        kills: 0,
        deaths: 0,
        opKills: 0,
        opRounds: 0,
        opRoundWins: 0,
        opFirstBloods: 0,
        opDistSumM: 0,
        agents: {},
      });
    }
    const p = teamObj.players.get(key);
    if (pname) p.name = pname;
    return p;
  };

  const mergeSeries = (parsed) => {
    if (!parsed) return;
    validSeriesCount++;
    if (parsed.event) eventsSet.add(parsed.event);
    for (const [m, b] of Object.entries(parsed.mapBounds || {})) {
      if (!mapBounds[m]) mapBounds[m] = b;
    }

    for (const g of parsed.games) {
      totalGamesCount++;
      const mapName = g.map;

      for (const gt of g.teams) {
        const tObj = ensureTeam(gt.id, gt.name, parsed.event);
        const mObj = ensureMap(tObj, mapName);
        tObj.games++;
        mObj.games++;
        if (gt.won) {
          tObj.wins++;
          mObj.wins++;
        }
        const compKey = gt.players.map((p) => formatSlug(p.agent)).sort().join(" · ");
        if (gt.players.length === 5) {
          mObj.compCounts.set(compKey, (mObj.compCounts.get(compKey) || 0) + 1);
        }
        for (const p of gt.players) {
          const pObj = ensurePlayer(tObj, p.id, p.name);
          pObj.games++;
          pObj.rounds += p.rounds;
          pObj.kills += p.kills;
          pObj.deaths += p.deaths;
          pObj.agents[p.agent] = (pObj.agents[p.agent] || 0) + 1;
        }
      }

      for (const rm of g.roundsMeta) {
        totalRoundsCount++;
        for (const rt of rm.teams) {
          const tObj = teamStore.get(rt.teamId);
          if (!tObj) continue;
          const mObj = ensureMap(tObj, mapName);
          tObj.rounds++;
          if (rt.won) tObj.roundsWon++;
          if (rt.side === "attacker") {
            tObj.atkRounds++;
            mObj.atkRounds++;
            if (rt.won) {
              tObj.atkWins++;
              mObj.atkWins++;
            }
          } else {
            tObj.defRounds++;
            mObj.defRounds++;
            if (rt.won) {
              tObj.defWins++;
              mObj.defWins++;
            }
          }
          if (rm.isPistol) {
            tObj.pistolRounds++;
            mObj.pistolRounds++;
            if (rt.won) {
              tObj.pistolWins++;
              mObj.pistolWins++;
            }
          }
          if (rm.plantedByTeam === rt.teamId) {
            tObj.plantRounds++;
            mObj.plantRounds++;
            if (rt.won) {
              tObj.postPlantWins++;
              mObj.postPlantWins++;
            }
          }
          if (rt.hasOp) {
            tObj.opRounds++;
            mObj.opRounds++;
            if (rt.won) tObj.opRoundWins++;
            if (rt.side === "attacker") tObj.opAtkRounds++;
            else tObj.opDefRounds++;
            if (rt.opSurvived) tObj.opSurvivedRounds++;
            for (const pid of rt.opPlayerIds) {
              const pObj = tObj.players.get(pid);
              if (pObj) {
                pObj.opRounds++;
                if (rt.won) pObj.opRoundWins++;
              }
            }
          }
          if (rm.opFirstBloodTeam === rt.teamId) {
            tObj.opFirstBloods++;
            if (rt.won) tObj.opFirstBloodWins++;
            const pObj = tObj.players.get(rm.opFirstBloodPlayer);
            if (pObj) pObj.opFirstBloods++;
          }
        }
      }

      for (const pl of g.plants) {
        const tObj = teamStore.get(pl.teamId);
        if (!tObj) continue;
        const mObj = ensureMap(tObj, mapName);
        mObj.plantsSeen++;
        pushBounded(mObj.plants, { x: pl.x, y: pl.y }, 70, mObj.plantsSeen);
      }

      for (const cast of g.utilityCasts) {
        const tObj = teamStore.get(cast.teamId);
        if (!tObj) continue;
        totalAbilityCasts++;
        tObj.utilityTotal++;
        if (cast.matchedSupplement) tObj.supplementMatched++;
        if (cast.pose?.lowRate) tObj.lowRateCasts++;
        tObj.abilityCounts.set(cast.ability, (tObj.abilityCounts.get(cast.ability) || 0) + 1);

        if (cast.pose) {
          const mObj = ensureMap(tObj, mapName);
          mObj.utilitySeen++;
          pushBounded(
            mObj.utilityCasts,
            {
              x: cast.pose.x,
              y: cast.pose.y,
              vx: cast.pose.vx,
              vy: cast.pose.vy,
              ability: cast.ability,
              cat: cast.cat,
              side: cast.side,
              player: cast.player,
              agent: cast.agent,
              sec: cast.sec,
              won: cast.won ? 1 : 0,
              lowRate: cast.pose.lowRate ? 1 : 0,
            },
            220,
            mObj.utilitySeen
          );
        }
      }

      for (const opk of g.opVectors) {
        const tObj = teamStore.get(opk.teamId);
        if (!tObj) continue;
        totalOpKills++;
        tObj.opKills++;
        const mObj = ensureMap(tObj, mapName);
        mObj.opKills++;
        const pObj = tObj.players.get(opk.killerId);
        if (pObj) {
          pObj.opKills++;
          pObj.opDistSumM += opk.distM || 0;
        }
        if (opk.kx !== null && opk.vx2 !== null) {
          mObj.opSeen++;
          pushBounded(
            mObj.opVectors,
            {
              kx: opk.kx,
              ky: opk.ky,
              vx2: opk.vx2,
              vy2: opk.vy2,
              killer: opk.killer,
              agent: opk.agent,
              victim: opk.victim,
              side: opk.side,
              distM: opk.distM,
              firstBlood: opk.firstBlood ? 1 : 0,
              won: opk.won ? 1 : 0,
            },
            100,
            mObj.opSeen
          );
        }
      }
    }
  };

  // Bounded concurrent streaming pool (0 dependencies, smooth memory profile)
  let nextIdx = 0;
  const worker = async () => {
    while (nextIdx < seriesRows.length) {
      const idx = nextIdx++;
      const row = seriesRows[idx];
      const feedPath = path.join(dataDir, row.file);
      const suppPath = row.ability_supplement ? path.join(dataDir, row.ability_supplement) : null;
      if (fs.existsSync(feedPath)) {
        try {
          const parsed = await parseSingleValSeries(feedPath, suppPath, row.event || "");
          mergeSeries(parsed);
        } catch {
          // Skip corrupt or truncated feed cleanly without aborting corpus build
        }
      }
      processed++;
      if (onProgress && (processed % 50 === 0 || processed === seriesRows.length)) {
        onProgress({ processed, total: seriesRows.length, validSeriesCount, totalGamesCount, totalAbilityCasts, totalOpKills });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, seriesRows.length) }, () => worker()));

  const teams = [...teamStore.values()]
    .filter((t) => t.games > 0)
    .map((t) => {
      const maps = {};
      for (const [m, ms] of Object.entries(t.maps)) {
        const topComps = [...ms.compCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([comp, count]) => ({ comp, count }));
        const { compCounts: _c, utilitySeen: _u, plantsSeen: _p, opSeen: _o, ...rest } = ms;
        maps[m] = { ...rest, topComps };
      }
      const abilitySummary = [...t.abilityCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([ability, count]) => ({ ability, cat: classifyAbilityCategory(ability), count }));
      const { abilityCounts: _ac, players: pMap, ...restTeam } = t;
      return {
        ...restTeam,
        abilitySummary,
        maps,
        players: [...pMap.values()].sort((a, b) => b.games - a.games),
      };
    });

  return {
    meta: {
      sourceMode: "OFFICIAL_GRID_LOCAL",
      generatedAt: new Date().toISOString(),
      seriesCount: validSeriesCount,
      gamesCount: totalGamesCount,
      roundsCount: totalRoundsCount,
      abilityCastsCount: totalAbilityCasts,
      opKillsCount: totalOpKills,
      events: [...eventsSet].sort(),
    },
    mapBounds,
    teams,
  };
}

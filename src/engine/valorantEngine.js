/**
 * SIGHTLINE SCOUT — Pure Isomorphic VALORANT Tactical Analytics Engine
 * Shared cleanly between Node.js 24 ETL/Server and Browser War Room (zero dependencies).
 * Implements:
 *   1. Utility Placement & Ability-Cast 3D Aim Vector Atlas (Blueprint #1)
 *   2. Operator Tendency, Sightline Vectors & Economic Buy/Save Profiler (Blueprint #2)
 *   3. Bo3/Bo5 Map Veto Advisor, Post-Plant/Pistol Macro & Markdown Coach Dossier
 *   4. Strict LICENSE.md client-side meta/*.csv loader (title=val, session_valid=True)
 */

export const CATEGORY_LABELS = {
  all: "All Utility",
  smokes: "Smokes & Vision",
  flash: "Flash & Blind",
  recon: "Recon & Info",
  damage: "Molly & Clear",
  mobility: "Mobility & Entry",
};

export const CATEGORY_COLORS = {
  smokes: "#38bdf8",
  flash: "#facc15",
  recon: "#a78bfa",
  damage: "#fb7185",
  mobility: "#34d399",
};

export const TIMING_BUCKETS = [
  { id: "early", label: "0–20s Early Info", min: 0, max: 20 },
  { id: "mid", label: "20–45s Default", min: 20, max: 45 },
  { id: "hit", label: "45–75s Site Hit", min: 45, max: 75 },
  { id: "late", label: "75s+ Late / Post", min: 75, max: 999 },
];

const SMOKE_RE = /(dark-cover|toxic-screen|poison-cloud|sky-smoke|nebula|high-tide|cascade|cove|cyber-cage|fast-lane|cloudburst|ruse|smoke|cosmic-divide|viper-s-pit|barrier-orb|contingency|blaze)/i;
const FLASH_RE = /(blindside|paranoia|flashpoint|flash-drive|guiding-light|leer|curveball|dizzy|flash|blind|arc-rose|shear|undercut)/i;
const RECON_RE = /(recon-bolt|haunt|prowler|owl-drone|seeker|trailblazer|stealth-drone|spycam|zero-point|neural-theft|nightfall|wingman|alarmbot|turret|trapwire|tripwire|sonic-sensor|trademark|drone|guided-salvo|special-delivery|stealth)/i;
const DAMAGE_RE = /(shock-bolt|snake-bite|paint-shells|incendiary|hot-hands|aftershock|mosh-pit|nanoswarm|nano-swarm|frag-ment|seize|meddle|gravnet|blast-pack|orbital-strike|showstopper|hunter-s-fury|thrash|armageddon|thorns|razorvine|molotov|molly)/i;

/**
 * Classify a GRID VALORANT ability ID into one of 5 tactical coaching buckets.
 */
export function classifyAbilityCategory(abilityId) {
  const id = String(abilityId || "").toLowerCase();
  if (SMOKE_RE.test(id)) return "smokes";
  if (FLASH_RE.test(id)) return "flash";
  if (RECON_RE.test(id)) return "recon";
  if (DAMAGE_RE.test(id)) return "damage";
  return "mobility";
}

/**
 * Format a slugified GRID ability or map name ("dark-cover" -> "Dark Cover").
 */
export function formatSlug(raw) {
  if (!raw) return "Unknown";
  return String(raw)
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Strictly honors val-ability-supplements/README.md quality contract:
 * - missing_both -> null
 * - gap_exceeded -> DO NOT use interpolated; pick frame_before or frame_after with smallest |offset_ms|
 * - ok / missing_after / missing_before -> use interpolated (fallback nearest frame)
 * Also flags 1 Hz VCT Americas 2025 low-rate series (sample interval >= 700ms).
 */
export function resolveSupplementPose(record) {
  if (!record || record.quality === "missing_both") return null;

  const fb = record.frame_before || null;
  const fa = record.frame_after || null;
  const intervalMs = fb && fa && typeof fb.offset_ms === "number" && typeof fa.offset_ms === "number"
    ? Math.abs(fa.offset_ms - fb.offset_ms)
    : 0;
  const lowRate = intervalMs >= 700;

  let chosen = null;
  if (record.quality === "gap_exceeded") {
    if (fb && fa) {
      chosen = Math.abs(fb.offset_ms ?? 99999) <= Math.abs(fa.offset_ms ?? 99999) ? fb : fa;
    } else {
      chosen = fb || fa;
    }
  } else {
    chosen = record.interpolated || fb || fa;
  }

  if (!chosen || !chosen.position || typeof chosen.position.x !== "number" || typeof chosen.position.y !== "number") {
    return null;
  }

  const view = chosen.view || { x: 1, y: 0, z: 0 };
  const mag = Math.hypot(view.x || 0, view.y || 0) || 1;
  return {
    x: Math.round(chosen.position.x),
    y: Math.round(chosen.position.y),
    z: Math.round(chosen.position.z || 0),
    vx: Number(((view.x || 0) / mag).toFixed(3)),
    vy: Number(((view.y || 0) / mag).toFixed(3)),
    quality: record.quality || "ok",
    lowRate,
  };
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, embedded commas, and escaped quotes.
 */
export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rows[r][c] ?? "";
    }
    out.push(obj);
  }
  return out;
}

/**
 * Compute round timing bucket index (0..3) from seconds elapsed after freezetime end.
 */
export function getTimingBucketIndex(sec) {
  const s = Number.isFinite(sec) ? Math.max(0, sec) : 30;
  if (s < 20) return 0;
  if (s < 45) return 1;
  if (s < 75) return 2;
  return 3;
}

/**
 * Build normalized scouting index from either:
 *   - OFFICIAL_GRID_LOCAL (.cache/val_tactical_index.json built by gridValParser)
 *   - SYNTHETIC_SANDBOX (src/data/syntheticSandbox.js)
 *   - BROWSER_META_CSV (client-side dropped meta/games.csv + meta/rosters.csv)
 */
export function buildValScoutingIndex(corpus) {
  const teamsById = new Map();
  const teamList = [];
  const mapsSet = new Set();

  for (const rawTeam of corpus.teams || []) {
    const id = String(rawTeam.id);
    const games = rawTeam.games || 0;
    const wins = rawTeam.wins || 0;
    const rounds = rawTeam.rounds || 0;
    const roundsWon = rawTeam.roundsWon || 0;
    const atkRounds = rawTeam.atkRounds || 0;
    const atkWins = rawTeam.atkWins || 0;
    const defRounds = rawTeam.defRounds || 0;
    const defWins = rawTeam.defWins || 0;
    const pistolRounds = rawTeam.pistolRounds || 0;
    const pistolWins = rawTeam.pistolWins || 0;
    const plantRounds = rawTeam.plantRounds || 0;
    const postPlantWins = rawTeam.postPlantWins || 0;

    const opRounds = rawTeam.opRounds || 0;
    const opRoundWins = rawTeam.opRoundWins || 0;
    const opAtkRounds = rawTeam.opAtkRounds || 0;
    const opDefRounds = rawTeam.opDefRounds || 0;
    const noOpRounds = Math.max(0, rounds - opRounds);
    const noOpRoundWins = Math.max(0, roundsWon - opRoundWins);
    const opFirstBloods = rawTeam.opFirstBloods || 0;
    const opFirstBloodWins = rawTeam.opFirstBloodWins || 0;
    const opSurvivedRounds = rawTeam.opSurvivedRounds || 0;

    const mapStats = {};
    for (const [mName, ms] of Object.entries(rawTeam.maps || {})) {
      mapsSet.add(mName);
      mapStats[mName] = {
        map: mName,
        games: ms.games || 0,
        wins: ms.wins || 0,
        wr: ms.games ? ms.wins / ms.games : 0.5,
        atkRounds: ms.atkRounds || 0,
        atkWins: ms.atkWins || 0,
        atkWr: ms.atkRounds ? ms.atkWins / ms.atkRounds : 0.5,
        defRounds: ms.defRounds || 0,
        defWins: ms.defWins || 0,
        defWr: ms.defRounds ? ms.defWins / ms.defRounds : 0.5,
        pistolRounds: ms.pistolRounds || 0,
        pistolWins: ms.pistolWins || 0,
        pistolWr: ms.pistolRounds ? ms.pistolWins / ms.pistolRounds : 0.5,
        plantRounds: ms.plantRounds || 0,
        postPlantWins: ms.postPlantWins || 0,
        postPlantWr: ms.plantRounds ? ms.postPlantWins / ms.plantRounds : 0.5,
        opRounds: ms.opRounds || 0,
        opKills: ms.opKills || 0,
        topComps: (ms.topComps || []).slice(0, 3),
        utilityCasts: ms.utilityCasts || [],
        plants: ms.plants || [],
        opVectors: ms.opVectors || [],
      };
    }

    const players = (rawTeam.players || [])
      .map((p) => {
        const pKills = p.kills || 0;
        const pDeaths = Math.max(1, p.deaths || 0);
        const pOpKills = p.opKills || 0;
        const pOpRounds = p.opRounds || 0;
        const pOpFb = p.opFirstBloods || 0;
        const pTotalDist = p.opDistSumM || 0;
        const avgOpDistM = pOpKills ? pTotalDist / pOpKills : 0;
        const sniperThreat = Math.min(
          100,
          Math.round(
            Math.min(45, pOpKills * 1.4) +
            Math.min(25, pOpFb * 3.8) +
            Math.min(20, (pOpRounds / Math.max(1, p.rounds || 1)) * 90) +
            Math.min(10, p.games ? (p.opRoundWins || 0) / Math.max(1, pOpRounds) * 10 : 0)
          )
        );
        return {
          ...p,
          kd: Number((pKills / pDeaths).toFixed(2)),
          opSharePct: pKills ? Number(((pOpKills / pKills) * 100).toFixed(1)) : 0,
          opBuyRatePct: p.rounds ? Number(((pOpRounds / p.rounds) * 100).toFixed(1)) : 0,
          avgOpDistM: Number(avgOpDistM.toFixed(1)),
          sniperThreat,
        };
      })
      .sort((a, b) => (b.games || 0) - (a.games || 0) || (b.kills || 0) - (a.kills || 0));

    const teamObj = {
      id,
      name: rawTeam.name,
      region: rawTeam.region || "VCT",
      games,
      wins,
      losses: Math.max(0, games - wins),
      wr: games ? wins / games : 0.5,
      rounds,
      roundsWon,
      roundWr: rounds ? roundsWon / rounds : 0.5,
      atkWr: atkRounds ? atkWins / atkRounds : 0.5,
      defWr: defRounds ? defWins / defRounds : 0.5,
      pistolWr: pistolRounds ? pistolWins / pistolRounds : 0.5,
      postPlantWr: plantRounds ? postPlantWins / plantRounds : 0.5,
      atkRounds,
      defRounds,
      pistolRounds,
      plantRounds,
      op: {
        rounds: opRounds,
        wins: opRoundWins,
        rate: rounds ? opRounds / rounds : 0,
        atkRate: atkRounds ? opAtkRounds / atkRounds : 0,
        defRate: defRounds ? opDefRounds / defRounds : 0,
        wrWithOp: opRounds ? opRoundWins / opRounds : 0.5,
        wrWithoutOp: noOpRounds ? noOpRoundWins / noOpRounds : 0.5,
        wrLift: (opRounds ? opRoundWins / opRounds : 0.5) - (noOpRounds ? noOpRoundWins / noOpRounds : 0.5),
        kills: rawTeam.opKills || 0,
        firstBloods: opFirstBloods,
        firstBloodWr: opFirstBloods ? opFirstBloodWins / opFirstBloods : 0.5,
        survivalRate: opRounds ? opSurvivedRounds / opRounds : 0,
      },
      utilityTotal: rawTeam.utilityTotal || 0,
      supplementMatched: rawTeam.supplementMatched || 0,
      lowRateCasts: rawTeam.lowRateCasts || 0,
      abilitySummary: (rawTeam.abilitySummary || []).slice(0, 24),
      maps: mapStats,
      players,
    };

    teamsById.set(id, teamObj);
    teamList.push(teamObj);
  }

  teamList.sort((a, b) => {
    const aC9 = /^Cloud9/i.test(a.name) ? 1 : 0;
    const bC9 = /^Cloud9/i.test(b.name) ? 1 : 0;
    if (aC9 !== bC9) return bC9 - aC9;
    return b.games - a.games || b.wr - a.wr;
  });

  const maps = [...mapsSet].sort();
  return {
    meta: {
      sourceMode: corpus.meta?.sourceMode || "SYNTHETIC_SANDBOX",
      generatedAt: corpus.meta?.generatedAt || new Date().toISOString(),
      seriesCount: corpus.meta?.seriesCount || 0,
      gamesCount: corpus.meta?.gamesCount || 0,
      roundsCount: corpus.meta?.roundsCount || 0,
      teamsCount: teamList.length,
      abilityCastsCount: corpus.meta?.abilityCastsCount || 0,
      opKillsCount: corpus.meta?.opKillsCount || 0,
      events: corpus.meta?.events || [],
      maps,
    },
    mapBounds: corpus.mapBounds || {},
    teamsById,
    teamList,
  };
}

/**
 * Resolve map bounding box from real GRID map.bounds or derive tightly from spatial points.
 */
export function resolveMapBounds(index, mapName, points = []) {
  const known = index.mapBounds?.[mapName];
  if (known && known.min && known.max && known.max.x > known.min.x && known.max.y > known.min.y) {
    return known;
  }
  if (!points.length) {
    return { min: { x: -6500, y: -6500 }, max: { x: 6500, y: 6500 } };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    const xs = [pt.x, pt.kx, pt.vx2].filter((v) => typeof v === "number");
    const ys = [pt.y, pt.ky, pt.vy2].filter((v) => typeof v === "number");
    for (const x of xs) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    for (const y of ys) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const padX = Math.max(800, (maxX - minX) * 0.12);
  const padY = Math.max(800, (maxY - minY) * 0.12);
  return {
    min: { x: Math.round(minX - padX), y: Math.round(minY - padY) },
    max: { x: Math.round(maxX + padX), y: Math.round(maxY + padY) },
  };
}

/**
 * Blueprint #1: Filter & analyze spatial utility placements + 3D aim vectors for a team & map.
 */
export function getUtilityAtlas(index, { teamId, map, side = "both", category = "all", playerName = "all" }) {
  const team = index.teamsById.get(String(teamId)) || index.teamList[0];
  if (!team) {
    return { team: null, map, bounds: resolveMapBounds(index, map), casts: [], plants: [], timing: [0, 0, 0, 0], signatures: [], counters: [] };
  }

  const mData = team.maps[map] || Object.values(team.maps)[0];
  const activeMap = mData ? mData.map : map;
  const rawCasts = mData ? mData.utilityCasts : [];
  const plants = mData ? mData.plants : [];

  const filtered = rawCasts.filter((c) => {
    if (side !== "both" && c.side !== side) return false;
    if (category !== "all" && c.cat !== category) return false;
    return playerName === "all" || c.player === playerName;
  });

  const timing = [0, 0, 0, 0];
  const sigMap = new Map();
  let lowRateCount = 0;

  for (const c of filtered) {
    timing[getTimingBucketIndex(c.sec)]++;
    if (c.lowRate) lowRateCount++;
    const key = `${c.player}|${c.agent}|${c.ability}|${c.cat}`;
    let entry = sigMap.get(key);
    if (!entry) {
      entry = { player: c.player, agent: c.agent, ability: c.ability, cat: c.cat, count: 0, wins: 0, secSum: 0, atk: 0, def: 0 };
      sigMap.set(key, entry);
    }
    entry.count++;
    if (c.won) entry.wins++;
    entry.secSum += c.sec || 0;
    if (c.side === "attacker") entry.atk++;
    else entry.def++;
  }

  const signatures = [...sigMap.values()]
    .map((s) => ({
      ...s,
      avgSec: Number((s.secSum / Math.max(1, s.count)).toFixed(1)),
      winRate: Number(((s.wins / Math.max(1, s.count)) * 100).toFixed(1)),
      primarySide: s.atk >= s.def ? "Attack" : "Defense",
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const totalTiming = Math.max(1, timing.reduce((a, b) => a + b, 0));
  const earlyPct = Math.round((timing[0] / totalTiming) * 100);
  const hitPct = Math.round((timing[2] / totalTiming) * 100);
  const counters = [];

  if (earlyPct >= 34) {
    counters.push(`Heavy Early-Info Utility (${earlyPct}% in 0–20s): bait opening recon/flashes with silent default, then re-hit the cleared lane after cooldown.`);
  }
  if (hitPct >= 28) {
    counters.push(`Structured Late-Clock Site Hits (${hitPct}% in 45–75s): save counter-smokes and defensive mollies until the 45s choke trigger.`);
  }
  if (signatures[0]) {
    const top = signatures[0];
    counters.push(`Priority Counter-Util: ${top.player} (${formatSlug(top.agent)}) anchors ${formatSlug(top.ability)} at ~${top.avgSec}s (${top.winRate}% round WR) — pre-aim or break line-of-sight before execute.`);
  }
  if (!counters.length) {
    counters.push("Balanced utility curve across round phases — mirror default spacing and contest orb/choke control early.");
  }

  const bounds = resolveMapBounds(index, activeMap, [...filtered, ...plants]);
  return {
    team,
    map: activeMap,
    bounds,
    casts: filtered,
    plants,
    timing,
    lowRateCount,
    signatures,
    counters,
  };
}

/**
 * Blueprint #2: Operator Tendency, Kill Sightlines & Economic Impact Profiler.
 */
export function getOperatorProfile(index, { teamId, map = "all", side = "both" }) {
  const team = index.teamsById.get(String(teamId)) || index.teamList[0];
  if (!team) {
    return { team: null, map, bounds: resolveMapBounds(index, map), vectors: [], snipers: [], counterAdvice: [] };
  }

  const targetMap = map === "all" ? Object.values(team.maps).sort((a, b) => (b.opVectors?.length || 0) - (a.opVectors?.length || 0))[0]?.map || "ascent" : map;
  const mData = team.maps[targetMap];
  const rawVectors = mData ? mData.opVectors || [] : [];
  const vectors = rawVectors.filter((v) => side === "both" || v.side === side);
  const plants = mData ? mData.plants || [] : [];

  const snipers = team.players
    .filter((p) => (p.opKills || 0) > 0 || (p.opRounds || 0) > 0)
    .sort((a, b) => b.sniperThreat - a.sniperThreat || b.opKills - a.opKills)
    .slice(0, 6);

  const counterAdvice = [];
  const topSniper = snipers[0];
  if (topSniper) {
    counterAdvice.push(`Primary AWPer Alert: ${topSniper.name} (${topSniper.opKills} Op kills, ${topSniper.opFirstBloods || 0} Opening FBs, avg ${topSniper.avgOpDistM}m sightline, Threat ${topSniper.sniperThreat}/100).`);
  }
  const defOpPct = Math.round(team.op.defRate * 100);
  const atkOpPct = Math.round(team.op.atkRate * 100);
  if (defOpPct >= 14) {
    counterAdvice.push(`Defense Operator Reliance (${defOpPct}% of Def rounds vs ${atkOpPct}% Atk): reserve jump-peeks, recon darts, and deep choke smokes starting Round 3+ whenever opponent bank crosses $4,700.`);
  } else {
    counterAdvice.push(`Selective Operator Deployment (${defOpPct}% Def / ${atkOpPct}% Atk): punish double-peek angles and deny Operator save exits to break their economic snowballs.`);
  }
  const liftPct = Number((team.op.wrLift * 100).toFixed(1));
  if (liftPct >= 5) {
    counterAdvice.push(`High Economic Leverage: ${team.name} gains +${liftPct}% round WR when fielding an Operator (${(team.op.wrWithOp * 100).toFixed(1)}% vs ${(team.op.wrWithoutOp * 100).toFixed(1)}%) — hunt the Op carrier on post-plants to force $4,700 resets.`);
  } else {
    counterAdvice.push(`Win Conversion With Op: ${(team.op.wrWithOp * 100).toFixed(1)}% (${liftPct >= 0 ? "+" : ""}${liftPct}% vs non-Op rounds); track survival rate (${(team.op.survivalRate * 100).toFixed(1)}%) to deny carry-over rounds.`);
  }

  const bounds = resolveMapBounds(index, targetMap, [...vectors, ...plants]);
  return {
    team,
    map: targetMap,
    bounds,
    vectors,
    plants,
    snipers,
    counterAdvice,
  };
}

/**
 * Bo3 / Bo5 Automated Map Veto & Side-by-Side Macro Matchup Advisor.
 */
export function recommendMapVeto(index, teamAId, teamBId) {
  const teamA = index.teamsById.get(String(teamAId)) || index.teamList[0];
  const teamB = index.teamsById.get(String(teamBId)) || index.teamList[1] || teamA;
  if (!teamA || !teamB) return { teamA: null, teamB: null, rows: [] };

  const mapNames = new Set([...Object.keys(teamA.maps), ...Object.keys(teamB.maps)]);
  const rows = [];

  for (const m of mapNames) {
    const a = teamA.maps[m] || { games: 0, wins: 0, wr: 0.5, atkWr: 0.5, defWr: 0.5, pistolWr: 0.5, postPlantWr: 0.5, opRounds: 0, topComps: [] };
    const b = teamB.maps[m] || { games: 0, wins: 0, wr: 0.5, atkWr: 0.5, defWr: 0.5, pistolWr: 0.5, postPlantWr: 0.5, opRounds: 0, topComps: [] };
    if (a.games === 0 && b.games === 0) continue;

    // Bayesian smoothed WR (prior 0.50 with 3 pseudo-games)
    const smoothA = (a.wins + 1.5) / (a.games + 3);
    const smoothB = (b.wins + 1.5) / (b.games + 3);
    const edge = (smoothA - smoothB) * 100;

    let verdict = "DECIDER";
    if (edge >= 6.5) verdict = "PICK EDGE";
    else if (edge <= -6.5) verdict = "BAN TARGET";

    rows.push({
      map: m,
      a,
      b,
      edge: Number(edge.toFixed(1)),
      verdict,
    });
  }

  rows.sort((x, y) => y.edge - x.edge);
  return { teamA, teamB, rows };
}

/**
 * Export complete Markdown Pre-Match VALORANT Tactical Scouting Dossier.
 */
export function generateValCoachBrief(index, teamAId, teamBId, focusMap) {
  const veto = recommendMapVeto(index, teamAId, teamBId);
  const { teamA, teamB, rows } = veto;
  if (!teamA || !teamB) return "# SIGHTLINE SCOUT — No Data Loaded";

  const oppUtil = getUtilityAtlas(index, { teamId: teamB.id, map: focusMap, side: "both", category: "all" });
  const oppOp = getOperatorProfile(index, { teamId: teamB.id, map: focusMap, side: "both" });

  const pickMaps = rows.filter((r) => r.verdict === "PICK EDGE").slice(0, 2).map((r) => `${formatSlug(r.map)} (+${r.edge}%)`).join(", ") || "Neutral pool";
  const banMaps = rows.filter((r) => r.verdict === "BAN TARGET").slice(-2).reverse().map((r) => `${formatSlug(r.map)} (${r.edge}%)`).join(", ") || "No hard permaban";

  const lines = [
    "# SIGHTLINE SCOUT — Pre-Match VALORANT Tactical Scouting Dossier",
    "",
    `**Matchup:** ${teamA.name} (Our Squad) vs ${teamB.name} (Opponent)`,
    `**Corpus:** ${index.meta.sourceMode} · ${index.meta.seriesCount} valid series · ${index.meta.gamesCount} maps · ${index.meta.roundsCount} rounds`,
    `**Focus Map:** ${formatSlug(oppUtil.map)}`,
    "",
    "---",
    "",
    "## 1. Bo3 / Bo5 Map Veto & Macro Edge",
    "",
    `- **Recommended Picks for ${teamA.name}:** ${pickMaps}`,
    `- **Priority Bans vs ${teamB.name}:** ${banMaps}`,
    "",
    `| Metric | ${teamA.name} | ${teamB.name} |`,
    "|---|---|---|",
    `| Map Win Rate | ${(teamA.wr * 100).toFixed(1)}% (${teamA.wins}W-${teamA.losses}L) | ${(teamB.wr * 100).toFixed(1)}% (${teamB.wins}W-${teamB.losses}L) |`,
    `| Attack / Defense Round WR | ${(teamA.atkWr * 100).toFixed(1)}% / ${(teamA.defWr * 100).toFixed(1)}% | ${(teamB.atkWr * 100).toFixed(1)}% / ${(teamB.defWr * 100).toFixed(1)}% |`,
    `| Pistol Round WR | ${(teamA.pistolWr * 100).toFixed(1)}% | ${(teamB.pistolWr * 100).toFixed(1)}% |`,
    `| Post-Plant Conversion | ${(teamA.postPlantWr * 100).toFixed(1)}% | ${(teamB.postPlantWr * 100).toFixed(1)}% |`,
    `| Operator Round Rate (Def / Atk) | ${(teamA.op.defRate * 100).toFixed(1)}% / ${(teamA.op.atkRate * 100).toFixed(1)}% | ${(teamB.op.defRate * 100).toFixed(1)}% / ${(teamB.op.atkRate * 100).toFixed(1)}% |`,
    `| Round WR With vs Without Op | ${(teamA.op.wrWithOp * 100).toFixed(1)}% vs ${(teamA.op.wrWithoutOp * 100).toFixed(1)}% | ${(teamB.op.wrWithOp * 100).toFixed(1)}% vs ${(teamB.op.wrWithoutOp * 100).toFixed(1)}% |`,
    "",
    "---",
    "",
    `## 2. ${teamB.name} Utility Placement & Execute Timing (${formatSlug(oppUtil.map)})`,
    "",
    ...oppUtil.signatures.slice(0, 5).map(
      (s) => `- **${s.player} (${formatSlug(s.agent)}) — ${formatSlug(s.ability)} [${CATEGORY_LABELS[s.cat]}]:** ${s.count} casts · avg **${s.avgSec}s** · ${s.primarySide} · **${s.winRate}%** round WR`
    ),
    "",
    "### Counter-Utility Adjustments",
    ...oppUtil.counters.map((c) => `- ${c}`),
    "",
    "---",
    "",
    `## 3. ${teamB.name} Operator Tendency & Anti-Sniper Plan`,
    "",
    ...(oppOp.snipers.length
      ? oppOp.snipers.slice(0, 4).map(
          (p) => `- **${p.name}:** ${p.opKills} Op kills · ${p.opFirstBloods || 0} Opening FBs · ${p.opBuyRatePct}% Op round rate · avg **${p.avgOpDistM}m** sightline · Threat **${p.sniperThreat}/100**`
        )
      : ["- Low Operator frequency detected in current corpus sample."]),
    "",
    ...oppOp.counterAdvice.map((c) => `- ${c}`),
    "",
    "---",
    "*Generated locally by SIGHTLINE SCOUT (Cloud9 x JetBrains Sky's The Limit Hackathon 2026 — Category 1: VALORANT).*",
  ];

  return lines.join("\n");
}

/**
 * Client-side LICENSE.md-compliant browser loader from official meta/games.csv + meta/rosters.csv.
 * Strictly filters to title === "val" and session_valid === "True" (skips invalid / LoL rows).
 */
export function buildValCorpusFromMetaCsvTexts(gamesCsvText, rostersCsvText = "") {
  const gameRows = parseCsvText(gamesCsvText).filter(
    (r) => String(r.title || "").toLowerCase() === "val" && String(r.session_valid || "").toLowerCase() === "true" && String(r.finished || "").toLowerCase() === "true"
  );
  const rosterRows = rostersCsvText
    ? parseCsvText(rostersCsvText).filter((r) => String(r.title || "").toLowerCase() === "val")
    : [];

  const rosterByGameTeam = new Map();
  for (const rr of rosterRows) {
    const key = `${rr.game_id}|${rr.team_id}`;
    if (!rosterByGameTeam.has(key)) rosterByGameTeam.set(key, []);
    rosterByGameTeam.get(key).push({
      id: rr.player_id,
      name: (rr.player_name || "").trim(),
      agent: (rr.character_name || rr.character_id || "").trim().toLowerCase(),
    });
  }

  const teamsMap = new Map();
  const seriesSet = new Set();
  let totalRounds = 0;

  const ensureTeam = (id, name) => {
    const key = String(id);
    if (!teamsMap.has(key)) {
      teamsMap.set(key, {
        id: key,
        name: (name || `Team ${key}`).trim(),
        region: "GRID CSV",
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
        maps: {},
        playersMap: new Map(),
      });
    }
    return teamsMap.get(key);
  };

  for (const g of gameRows) {
    seriesSet.add(g.series_id);
    const mapName = String(g.map || "unknown").toLowerCase();
    const s1 = Number(g.team1_score || 0);
    const s2 = Number(g.team2_score || 0);
    const gameRounds = s1 + s2;
    totalRounds += gameRounds;

    const pairs = [
      { id: g.team1_id, name: g.team1_name, score: s1, won: String(g.winner_team_id) === String(g.team1_id) },
      { id: g.team2_id, name: g.team2_name, score: s2, won: String(g.winner_team_id) === String(g.team2_id) },
    ];

    for (const sideObj of pairs) {
      const t = ensureTeam(sideObj.id, sideObj.name);
      t.games++;
      if (sideObj.won) t.wins++;
      t.rounds += gameRounds;
      t.roundsWon += sideObj.score;

      if (!t.maps[mapName]) {
        t.maps[mapName] = { games: 0, wins: 0, atkRounds: 0, atkWins: 0, defRounds: 0, defWins: 0, pistolRounds: 0, pistolWins: 0, plantRounds: 0, postPlantWins: 0, opRounds: 0, opKills: 0, compCounts: new Map(), utilityCasts: [], plants: [], opVectors: [] };
      }
      const ms = t.maps[mapName];
      ms.games++;
      if (sideObj.won) ms.wins++;

      const players = rosterByGameTeam.get(`${g.game_id}|${sideObj.id}`) || [];
      if (players.length === 5) {
        const compKey = players.map((p) => formatSlug(p.agent)).sort().join(" · ");
        ms.compCounts.set(compKey, (ms.compCounts.get(compKey) || 0) + 1);
      }
      for (const p of players) {
        if (!t.playersMap.has(p.id)) {
          t.playersMap.set(p.id, { id: p.id, name: p.name, games: 0, rounds: 0, kills: 0, deaths: 0, opKills: 0, opRounds: 0, opRoundWins: 0, opFirstBloods: 0, opDistSumM: 0, agents: {} });
        }
        const ps = t.playersMap.get(p.id);
        ps.games++;
        ps.rounds += gameRounds;
        ps.agents[p.agent] = (ps.agents[p.agent] || 0) + 1;
      }
    }
  }

  const teams = [...teamsMap.values()].map((t) => {
    const maps = {};
    for (const [m, ms] of Object.entries(t.maps)) {
      const topComps = [...ms.compCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([comp, count]) => ({ comp, count }));
      const { compCounts: _ignore, ...rest } = ms;
      maps[m] = { ...rest, topComps };
    }
    const { playersMap, ...teamRest } = t;
    return {
      ...teamRest,
      maps,
      players: [...playersMap.values()],
      abilitySummary: [],
    };
  });

  return {
    meta: {
      sourceMode: "BROWSER_META_CSV",
      generatedAt: new Date().toISOString(),
      seriesCount: seriesSet.size,
      gamesCount: gameRows.length,
      roundsCount: totalRounds,
      abilityCastsCount: 0,
      opKillsCount: 0,
      events: ["Client-side meta/games.csv + meta/rosters.csv"],
    },
    mapBounds: {},
    teams,
  };
}

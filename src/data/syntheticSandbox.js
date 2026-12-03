/**
 * SIGHTLINE SCOUT — 100% Synthetic Fictional Pro VALORANT Sandbox (Zero GRID Data!)
 * Used on static GitHub Pages so zero proprietary GRID data is ever committed or hosted publicly.
 * Coaches/judges can drop local meta/games.csv + meta/rosters.csv in-browser or run STL_DATA_DIR=... npm start locally.
 */
import { classifyAbilityCategory } from "../engine/valorantEngine.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SANDBOX_MAPS = {
  ascent: { min: { x: -5800, y: -6200 }, max: { x: 5800, y: 5800 }, sites: [{ x: -2900, y: 2400 }, { x: 3100, y: 2100 }] },
  abyss: { min: { x: -6000, y: -6800 }, max: { x: 6000, y: 5800 }, sites: [{ x: -3400, y: -1800 }, { x: 3300, y: -1500 }] },
  haven: { min: { x: -5600, y: -6400 }, max: { x: 6100, y: 5400 }, sites: [{ x: -3300, y: 2600 }, { x: 100, y: 1800 }, { x: 3500, y: 2300 }] },
  lotus: { min: { x: -5400, y: -5800 }, max: { x: 6200, y: 6000 }, sites: [{ x: -3100, y: 2700 }, { x: 200, y: 1700 }, { x: 3400, y: 2500 }] },
  bind: { min: { x: -5200, y: -5900 }, max: { x: 5600, y: 5700 }, sites: [{ x: -2800, y: 2200 }, { x: 2900, y: 2000 }] },
  sunset: { min: { x: -5700, y: -6100 }, max: { x: 5900, y: 5600 }, sites: [{ x: -3000, y: 2300 }, { x: 3100, y: 2200 }] },
};

const FICTIONAL_SQUADS = [
  {
    id: "syn-skyline",
    name: "Skyline Nine (Sandbox)",
    region: "Synthetic VCT",
    strength: 0.64,
    opAffinity: 1.25,
    roster: [
      { id: "p-1", name: "Vortex", agent: "jett", role: "op", abilities: ["tailwind", "cloudburst", "updraft"] },
      { id: "p-2", name: "Kestrel", agent: "omen", role: "ctrl", abilities: ["dark-cover", "paranoia", "shrouded-step"] },
      { id: "p-3", name: "Marrow", agent: "sova", role: "init", abilities: ["recon-bolt", "shock-bolt", "owl-drone"] },
      { id: "p-4", name: "Solis", agent: "killjoy", role: "sent", abilities: ["nanoswarm", "alarmbot", "turret"] },
      { id: "p-5", name: "Riven", agent: "kayo", role: "flex", abilities: ["flash-drive", "zero-point", "frag-ment"] },
    ],
  },
  {
    id: "syn-apex",
    name: "Apex Vanguard (Sandbox)",
    region: "Synthetic VCT",
    strength: 0.68,
    opAffinity: 1.4,
    roster: [
      { id: "p-6", name: "CipherX", agent: "chamber", role: "op", abilities: ["rendezvous", "trademark", "headhunter"] },
      { id: "p-7", name: "Nyx", agent: "viper", role: "ctrl", abilities: ["toxic-screen", "poison-cloud", "snake-bite"] },
      { id: "p-8", name: "Boreal", agent: "fade", role: "init", abilities: ["haunt", "prowler", "seize"] },
      { id: "p-9", name: "Quill", agent: "yoru", role: "flex", abilities: ["blindside", "gatecrash", "fakeout"] },
      { id: "p-10", name: "Talin", agent: "cypher", role: "sent", abilities: ["cyber-cage", "trapwire", "spycam"] },
    ],
  },
  {
    id: "syn-aurora",
    name: "Aurora GC (Sandbox)",
    region: "Synthetic GC",
    strength: 0.61,
    opAffinity: 1.15,
    roster: [
      { id: "p-11", name: "Lyra", agent: "jett", role: "op", abilities: ["tailwind", "cloudburst", "updraft"] },
      { id: "p-12", name: "Mira", agent: "astra", role: "ctrl", abilities: ["nebula", "stars", "gravity-well"] },
      { id: "p-13", name: "Tessa", agent: "skye", role: "init", abilities: ["guiding-light", "trailblazer", "regrowth"] },
      { id: "p-14", name: "Kira", agent: "cypher", role: "sent", abilities: ["cyber-cage", "trapwire", "spycam"] },
      { id: "p-15", name: "Juno", agent: "raze", role: "flex", abilities: ["paint-shells", "blast-pack", "boom-bot"] },
    ],
  },
  {
    id: "syn-cobalt",
    name: "Cobalt Strike (Sandbox)",
    region: "Synthetic VCT",
    strength: 0.56,
    opAffinity: 0.95,
    roster: [
      { id: "p-16", name: "Drax", agent: "neon", role: "op", abilities: ["high-gear", "relay-bolt", "fast-lane"] },
      { id: "p-17", name: "Orrin", agent: "omen", role: "ctrl", abilities: ["dark-cover", "paranoia", "shrouded-step"] },
      { id: "p-18", name: "Sable", agent: "sova", role: "init", abilities: ["recon-bolt", "shock-bolt", "owl-drone"] },
      { id: "p-19", name: "Vega", agent: "vyse", role: "sent", abilities: ["arc-rose", "shear", "razorvine"] },
      { id: "p-20", name: "Kade", agent: "breach", role: "flex", abilities: ["flashpoint", "fault-line", "aftershock"] },
    ],
  },
  {
    id: "syn-zenith",
    name: "Zenith Pulse (Sandbox)",
    region: "Synthetic VCT",
    strength: 0.53,
    opAffinity: 1.1,
    roster: [
      { id: "p-21", name: "Haze", agent: "jett", role: "op", abilities: ["tailwind", "cloudburst", "updraft"] },
      { id: "p-22", name: "Loom", agent: "clove", role: "ctrl", abilities: ["ruse", "meddle", "pick-me-up"] },
      { id: "p-23", name: "Pryce", agent: "gekko", role: "init", abilities: ["dizzy", "wingman", "mosh-pit"] },
      { id: "p-24", name: "Nora", agent: "killjoy", role: "sent", abilities: ["nanoswarm", "alarmbot", "turret"] },
      { id: "p-25", name: "Fenn", agent: "iso", role: "flex", abilities: ["undercut", "contingency", "double-tap"] },
    ],
  },
  {
    id: "syn-ember",
    name: "Ember Nine GC (Sandbox)",
    region: "Synthetic GC",
    strength: 0.58,
    opAffinity: 1.05,
    roster: [
      { id: "p-26", name: "Sera", agent: "chamber", role: "op", abilities: ["rendezvous", "trademark", "headhunter"] },
      { id: "p-27", name: "Cleo", agent: "harbor", role: "ctrl", abilities: ["high-tide", "cascade", "cove"] },
      { id: "p-28", name: "Yuki", agent: "fade", role: "init", abilities: ["haunt", "prowler", "seize"] },
      { id: "p-29", name: "Rhea", agent: "cypher", role: "sent", abilities: ["cyber-cage", "trapwire", "spycam"] },
      { id: "p-30", name: "Nia", agent: "raze", role: "flex", abilities: ["paint-shells", "blast-pack", "boom-bot"] },
    ],
  },
];

export function buildSyntheticValCorpus() {
  const rand = mulberry32(20261203);
  const mapNames = Object.keys(SANDBOX_MAPS);
  const mapBounds = {};
  for (const [m, cfg] of Object.entries(SANDBOX_MAPS)) {
    mapBounds[m] = { min: cfg.min, max: cfg.max };
  }

  let totalGames = 0;
  let totalRounds = 0;
  let totalCasts = 0;
  let totalOpKills = 0;

  const teams = FICTIONAL_SQUADS.map((sq, sqIdx) => {
    const maps = {};
    const abilityCounts = new Map();
    const players = sq.roster.map((p) => ({
      id: p.id,
      name: p.name,
      games: 0,
      rounds: 0,
      kills: 0,
      deaths: 0,
      opKills: 0,
      opRounds: 0,
      opRoundWins: 0,
      opFirstBloods: 0,
      opDistSumM: 0,
      agents: { [p.agent]: 0 },
    }));

    let tGames = 0;
    let tWins = 0;
    let tRounds = 0;
    let tRoundsWon = 0;
    let tAtkR = 0;
    let tAtkW = 0;
    let tDefR = 0;
    let tDefW = 0;
    let tPisR = 0;
    let tPisW = 0;
    let tPlR = 0;
    let tPlW = 0;
    let tOpR = 0;
    let tOpW = 0;
    let tOpAtk = 0;
    let tOpDef = 0;
    let tOpKills = 0;
    let tOpFb = 0;
    let tOpFbW = 0;
    let tOpSurv = 0;
    let tUtil = 0;

    for (const [mIdx, mName] of mapNames.entries()) {
      const cfg = SANDBOX_MAPS[mName];
      const mGames = 6 + ((sqIdx + mIdx) % 5);
      const mapBias = ((sqIdx * 7 + mIdx * 11) % 13 - 6) * 0.025;
      const targetWr = Math.max(0.28, Math.min(0.82, sq.strength + mapBias));
      const mWins = Math.round(mGames * targetWr);
      const mRounds = mGames * 21;
      const mAtkR = Math.round(mRounds * 0.5);
      const mDefR = mRounds - mAtkR;
      const mAtkW = Math.round(mAtkR * Math.max(0.32, Math.min(0.74, targetWr - 0.03 + (rand() - 0.5) * 0.08)));
      const mDefW = Math.round(mDefR * Math.max(0.35, Math.min(0.78, targetWr + 0.03 + (rand() - 0.5) * 0.08)));
      const mPisR = mGames * 2;
      const mPisW = Math.round(mPisR * Math.max(0.3, Math.min(0.8, targetWr + (rand() - 0.5) * 0.14)));
      const mPlR = Math.round(mAtkR * 0.58);
      const mPlW = Math.round(mPlR * Math.max(0.54, Math.min(0.84, 0.64 + mapBias)));

      const mOpR = Math.round(mRounds * (0.14 * sq.opAffinity));
      const mOpDef = Math.round(mOpR * 0.68);
      const mOpAtk = mOpR - mOpDef;
      const mOpW = Math.round(mOpR * Math.min(0.82, targetWr + 0.09));
      const mOpSurv = Math.round(mOpR * 0.56);

      const utilityCasts = [];
      const plants = [];
      const opVectors = [];

      // Generate deterministic synthetic spatial utility clusters around sites + mid
      const castsForMap = 78;
      for (let i = 0; i < castsForMap; i++) {
        const p = sq.roster[i % sq.roster.length];
        const ability = p.abilities[i % p.abilities.length];
        const cat = classifyAbilityCategory(ability);
        const side = i % 2 === 0 ? "attacker" : "defender";
        const site = cfg.sites[i % cfg.sites.length];
        const x = Math.round(site.x + (rand() - 0.5) * 2800 + (side === "attacker" ? 0 : (rand() - 0.5) * 900));
        const y = Math.round(site.y + (side === "attacker" ? -1900 - rand() * 1400 : -400 + rand() * 1600));
        const tx = site.x + (rand() - 0.5) * 900;
        const ty = site.y + (rand() - 0.5) * 900;
        const mag = Math.hypot(tx - x, ty - y) || 1;
        const sec = cat === "recon" ? 8 + rand() * 24 : cat === "smokes" ? 22 + rand() * 42 : 16 + rand() * 56;

        utilityCasts.push({
          x,
          y,
          vx: Number(((tx - x) / mag).toFixed(3)),
          vy: Number(((ty - y) / mag).toFixed(3)),
          ability,
          cat,
          side,
          player: p.name,
          agent: p.agent,
          sec: Number(sec.toFixed(1)),
          won: rand() < targetWr ? 1 : 0,
          lowRate: 0,
        });
        abilityCounts.set(ability, (abilityCounts.get(ability) || 0) + 1);
      }
      tUtil += castsForMap * 4;
      totalCasts += castsForMap * 4;

      for (let i = 0; i < 18; i++) {
        const site = cfg.sites[i % cfg.sites.length];
        plants.push({
          x: Math.round(site.x + (rand() - 0.5) * 650),
          y: Math.round(site.y + (rand() - 0.5) * 650),
        });
      }

      const opKillsMap = Math.max(6, Math.round(mOpR * 0.72));
      const awper = sq.roster[0];
      const flex = sq.roster[4];
      for (let i = 0; i < opKillsMap; i++) {
        const isPrimary = i % 5 !== 0;
        const shooter = isPrimary ? awper : flex;
        const side = i % 3 === 0 ? "attacker" : "defender";
        const site = cfg.sites[i % cfg.sites.length];
        const kx = Math.round(site.x + (side === "defender" ? (rand() - 0.5) * 1400 : (rand() - 0.5) * 1800));
        const ky = Math.round(site.y + (side === "defender" ? 400 + rand() * 1200 : -2600 - rand() * 1000));
        const vx2 = Math.round(kx + (rand() - 0.5) * 1600);
        const vy2 = Math.round(ky + (side === "defender" ? -1900 - rand() * 1400 : 1800 + rand() * 1400));
        const distM = Number((Math.hypot(vx2 - kx, vy2 - ky) / 100).toFixed(1));
        const fb = i % 3 === 0 ? 1 : 0;
        const won = rand() < Math.min(0.84, targetWr + 0.1) ? 1 : 0;
        opVectors.push({
          kx,
          ky,
          vx2,
          vy2,
          killer: shooter.name,
          agent: shooter.agent,
          victim: `Opp-${(i % 5) + 1}`,
          side,
          distM,
          firstBlood: fb,
          won,
        });
        const pObj = players[isPrimary ? 0 : 4];
        pObj.opKills++;
        pObj.opDistSumM += distM;
        if (fb) {
          tOpFb++;
          if (won) tOpFbW++;
          pObj.opFirstBloods++;
        }
      }

      players[0].opRounds += Math.round(mOpR * 0.82);
      players[0].opRoundWins += Math.round(mOpW * 0.82);
      players[4].opRounds += mOpR - Math.round(mOpR * 0.82);
      players[4].opRoundWins += mOpW - Math.round(mOpW * 0.82);

      for (const p of players) {
        p.games += mGames;
        p.rounds += mRounds;
        p.kills += Math.round(mRounds * (0.68 + rand() * 0.24));
        p.deaths += Math.round(mRounds * (0.62 + rand() * 0.2));
        const aKey = Object.keys(p.agents)[0];
        p.agents[aKey] = p.games;
      }

      const compLabel = sq.roster.map((r) => r.agent.charAt(0).toUpperCase() + r.agent.slice(1)).sort().join(" · ");
      maps[mName] = {
        games: mGames,
        wins: mWins,
        atkRounds: mAtkR,
        atkWins: mAtkW,
        defRounds: mDefR,
        defWins: mDefW,
        pistolRounds: mPisR,
        pistolWins: mPisW,
        plantRounds: mPlR,
        postPlantWins: mPlW,
        opRounds: mOpR,
        opKills: opKillsMap,
        topComps: [{ comp: compLabel, count: mGames }],
        utilityCasts,
        plants,
        opVectors,
      };

      tGames += mGames;
      tWins += mWins;
      tRounds += mRounds;
      tRoundsWon += mAtkW + mDefW;
      tAtkR += mAtkR;
      tAtkW += mAtkW;
      tDefR += mDefR;
      tDefW += mDefW;
      tPisR += mPisR;
      tPisW += mPisW;
      tPlR += mPlR;
      tPlW += mPlW;
      tOpR += mOpR;
      tOpW += mOpW;
      tOpAtk += mOpAtk;
      tOpDef += mOpDef;
      tOpKills += opKillsMap;
      tOpSurv += mOpSurv;
      totalGames += mGames;
      totalRounds += mRounds;
      totalOpKills += opKillsMap;
    }

    const abilitySummary = [...abilityCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([ability, count]) => ({ ability, cat: classifyAbilityCategory(ability), count: count * 4 }));

    return {
      id: sq.id,
      name: sq.name,
      region: sq.region,
      games: tGames,
      wins: tWins,
      rounds: tRounds,
      roundsWon: tRoundsWon,
      atkRounds: tAtkR,
      atkWins: tAtkW,
      defRounds: tDefR,
      defWins: tDefW,
      pistolRounds: tPisR,
      pistolWins: tPisW,
      plantRounds: tPlR,
      postPlantWins: tPlW,
      opRounds: tOpR,
      opRoundWins: tOpW,
      opAtkRounds: tOpAtk,
      opDefRounds: tOpDef,
      opKills: tOpKills,
      opFirstBloods: tOpFb,
      opFirstBloodWins: tOpFbW,
      opSurvivedRounds: tOpSurv,
      utilityTotal: tUtil,
      supplementMatched: tUtil,
      lowRateCasts: 0,
      abilitySummary,
      maps,
      players,
    };
  });

  return {
    meta: {
      sourceMode: "SYNTHETIC_SANDBOX",
      generatedAt: "2026-12-03T12:30:00.000Z",
      seriesCount: 96,
      gamesCount: Math.round(totalGames / 2),
      roundsCount: Math.round(totalRounds / 2),
      abilityCastsCount: totalCasts,
      opKillsCount: totalOpKills,
      events: ["Synthetic VCT Pro Sandbox (Zero GRID Data Hosted)"],
    },
    mapBounds,
    teams,
  };
}

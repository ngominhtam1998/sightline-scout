import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildValCorpusFromMetaCsvTexts,
  buildValScoutingIndex,
  classifyAbilityCategory,
  generateValCoachBrief,
  getOperatorProfile,
  getUtilityAtlas,
  parseCsvText,
  recommendMapVeto,
  resolveSupplementPose,
} from "../src/engine/valorantEngine.js";
import { buildSyntheticValCorpus } from "../src/data/syntheticSandbox.js";
import { parseSingleValSeries } from "../src/etl/gridValParser.js";

test("1. Ability classifier buckets VALORANT abilities across all 5 tactical roles", () => {
  assert.equal(classifyAbilityCategory("dark-cover"), "smokes");
  assert.equal(classifyAbilityCategory("toxic-screen"), "smokes");
  assert.equal(classifyAbilityCategory("blindside"), "flash");
  assert.equal(classifyAbilityCategory("paranoia"), "flash");
  assert.equal(classifyAbilityCategory("recon-bolt"), "recon");
  assert.equal(classifyAbilityCategory("haunt"), "recon");
  assert.equal(classifyAbilityCategory("shock-bolt"), "damage");
  assert.equal(classifyAbilityCategory("snake-bite"), "damage");
  assert.equal(classifyAbilityCategory("tailwind"), "mobility");
});

test("2. Supplement pose resolver enforces README gap_exceeded fallback & 1Hz lowRate detection", () => {
  assert.equal(resolveSupplementPose({ quality: "missing_both" }), null);

  // On gap_exceeded, MUST ignore interpolated and choose nearest frame by |offset_ms|
  const gapRec = {
    quality: "gap_exceeded",
    frame_before: { offset_ms: -42, position: { x: 1000, y: 2000, z: 100 }, view: { x: 0.6, y: 0.8, z: 0 } },
    frame_after: { offset_ms: 9500, position: { x: -9999, y: -9999, z: 0 }, view: { x: -1, y: 0, z: 0 } },
    interpolated: { position: { x: -4444, y: -4444, z: 0 }, view: { x: 0, y: -1, z: 0 } },
  };
  const pose = resolveSupplementPose(gapRec);
  assert.equal(pose.x, 1000);
  assert.equal(pose.y, 2000);
  assert.equal(pose.vx, 0.6);
  assert.equal(pose.lowRate, true);

  // Standard 5Hz ok record uses interpolated position & view
  const okRec = {
    quality: "ok",
    frame_before: { offset_ms: -94, position: { x: 943, y: -5047, z: 1100 }, view: { x: 0.5, y: 0.86, z: 0 } },
    frame_after: { offset_ms: 109, position: { x: 1004, y: -4948, z: 1100 }, view: { x: 0.5, y: 0.86, z: 0 } },
    interpolated: { position: { x: 971.4, y: -5001.8, z: 1100 }, view: { x: 0.522, y: 0.853, z: 0 } },
  };
  const okPose = resolveSupplementPose(okRec);
  assert.equal(okPose.x, 971);
  assert.equal(okPose.y, -5002);
  assert.equal(okPose.lowRate, false);
});

test("3. Utility Vector Atlas filters cleanly by side, category & player and emits counter advice", () => {
  const index = buildValScoutingIndex(buildSyntheticValCorpus());
  const team = index.teamList[0];
  const allAtlas = getUtilityAtlas(index, { teamId: team.id, map: "ascent", side: "both", category: "all" });
  assert.ok(allAtlas.casts.length > 20);
  assert.ok(allAtlas.signatures.length > 0);
  assert.ok(allAtlas.counters.length > 0);
  assert.equal(allAtlas.timing.reduce((a, b) => a + b, 0), allAtlas.casts.length);

  const atkSmokes = getUtilityAtlas(index, { teamId: team.id, map: "ascent", side: "attacker", category: "smokes" });
  assert.ok(atkSmokes.casts.every((c) => c.side === "attacker" && c.cat === "smokes"));
});

test("4. Operator Tendency Profiler computes Sniper Threat 0..100, kill sightlines & economic WR lift", () => {
  const index = buildValScoutingIndex(buildSyntheticValCorpus());
  const team = index.teamList[1];
  const prof = getOperatorProfile(index, { teamId: team.id, map: "ascent", side: "both" });
  assert.ok(prof.vectors.length > 0);
  assert.ok(prof.snipers.length > 0);
  assert.ok(prof.snipers[0].sniperThreat >= 20 && prof.snipers[0].sniperThreat <= 100);
  assert.ok(prof.team.op.wrWithOp > prof.team.op.wrWithoutOp);
  assert.ok(prof.counterAdvice.length >= 2);
});

test("5. Map Veto Advisor & Markdown Coach Dossier generate complete actionable matchup briefs", () => {
  const index = buildValScoutingIndex(buildSyntheticValCorpus());
  const tA = index.teamList[0];
  const tB = index.teamList[1];
  const veto = recommendMapVeto(index, tA.id, tB.id);
  assert.ok(veto.rows.length >= 6);
  assert.ok(veto.rows.every((r) => ["PICK EDGE", "BAN TARGET", "DECIDER"].includes(r.verdict)));

  const md = generateValCoachBrief(index, tA.id, tB.id, "ascent");
  assert.ok(md.includes("SIGHTLINE SCOUT — Pre-Match VALORANT Tactical Scouting Dossier"));
  assert.ok(md.includes(tA.name) && md.includes(tB.name));
  assert.ok(md.includes("Operator Tendency & Anti-Sniper Plan"));
});

test("6. Client-side meta/*.csv builder filters strictly to title=val and session_valid=True", () => {
  const gamesCsv = [
    "title,series_id,game_id,game_number,map,patch,started_at,finished,winner_team_id,team1_id,team1_name,team1_side,team1_score,team2_id,team2_name,team2_side,team2_score,session,session_valid",
    "val,1001,g1,1,ascent,10.0,2026-01-01T00:00:00Z,True,79,79,Cloud9,attacker,13,96,G2 Esports,defender,9,1,True",
    "val,1002,g2,1,abyss,10.0,2026-01-02T00:00:00Z,True,79,79,Cloud9,attacker,13,96,G2 Esports,defender,4,1,False",
    "lol,2001,g3,1,summoners_rift,16.1,2026-01-03T00:00:00Z,True,47351,47351,Cloud9 Kia,blue,1,47494,Gen.G,red,0,1,True",
  ].join("\n");
  const rostersCsv = [
    "title,series_id,game_id,game_number,team_id,team_name,side,player_id,player_name,character_id,character_name,participation_status,session",
    "val,1001,g1,1,79,Cloud9,attacker,p1,oxy,jett,Jett,active,1",
    "val,1001,g1,1,79,Cloud9,attacker,p2,v1c,omen,Omen,active,1",
  ].join("\n");

  const corpus = buildValCorpusFromMetaCsvTexts(gamesCsv, rostersCsv);
  assert.equal(corpus.meta.sourceMode, "BROWSER_META_CSV");
  assert.equal(corpus.meta.gamesCount, 1);
  assert.equal(corpus.teams.length, 2);
  const c9 = corpus.teams.find((t) => t.id === "79");
  assert.equal(c9.wins, 1);
  assert.equal(c9.players.length, 2);
});

test("7. RFC-4180 CSV parser preserves quoted commas and duplicate-name teams disambiguate by team_id", () => {
  const rows = parseCsvText('id,name,note\n1,"Shopify Rebellion Gold","VCT, GC NA"\n2,"Shopify Rebellion Gold","VCT, GC LATAM"');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].note, "VCT, GC NA");

  const idx = buildValScoutingIndex({
    meta: { sourceMode: "TEST" },
    teams: [
      { id: "101", name: "Shopify Rebellion Gold", games: 10, wins: 8, rounds: 200, roundsWon: 120, maps: {}, players: [] },
      { id: "202", name: "Shopify Rebellion Gold", games: 8, wins: 3, rounds: 160, roundsWon: 70, maps: {}, players: [] },
    ],
  });
  assert.equal(idx.teamsById.size, 2);
  assert.equal(idx.teamsById.get("101").wins, 8);
  assert.equal(idx.teamsById.get("202").wins, 3);
});

test("8. Live official GRID VALORANT .jsonl.zst + ability-supplement join test (auto-runs when STL_DATA_DIR exists)", async (t) => {
  const dataDir = process.env.STL_DATA_DIR || path.resolve("..", "stl-hackathon-2026-grid-starter");
  const feedPath = path.join(dataDir, "val", "events_2972936_grid.jsonl.zst");
  const suppPath = path.join(dataDir, "val-ability-supplements", "2972936.jsonl.zst");
  if (!fs.existsSync(feedPath) || !fs.existsSync(suppPath)) {
    t.skip("STL_DATA_DIR not present in CI/static environment");
    return;
  }

  const parsed = await parseSingleValSeries(feedPath, suppPath, "Game Changers NA - Split 2 2026");
  assert.ok(parsed, "Should parse real Cloud9 GC series 2972936");
  assert.ok(parsed.games.length >= 2, `Expected >=2 maps, got ${parsed.games.length}`);
  const totalMatched = parsed.games.reduce((s, g) => s + g.utilityCasts.filter((c) => c.matchedSupplement).length, 0);
  const totalOp = parsed.games.reduce((s, g) => s + g.opVectors.length, 0);
  assert.ok(totalMatched > 500, `Expected >500 joined 3D ability casts, got ${totalMatched}`);
  assert.ok(totalOp >= 5, `Expected >=5 Operator sightline vectors, got ${totalOp}`);
  assert.ok(Object.keys(parsed.mapBounds).length >= 1, "Should capture exact GRID map.bounds");
});

/**
 * CLI indexer: streams official GRID VALORANT feeds + ability supplements from STL_DATA_DIR
 * into a local gitignored cache (.cache/val_tactical_index.json).
 * Per LICENSE.md, NEVER commit .cache/ or any GRID data file to git!
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOfficialValCorpus } from "./gridValParser.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const DATA_DIR = path.resolve(process.env.STL_DATA_DIR || path.join(PROJECT_ROOT, "..", "stl-hackathon-2026-grid-starter"));
const CACHE_DIR = path.join(PROJECT_ROOT, ".cache");
const CACHE_FILE = path.join(CACHE_DIR, "val_tactical_index.json");

const maxSeries = process.env.MAX_SERIES ? Number(process.env.MAX_SERIES) : Infinity;

async function main() {
  const t0 = Date.now();
  console.log(`Streaming official GRID VALORANT feeds + ability supplements from: ${DATA_DIR}`);
  const corpus = await buildOfficialValCorpus(DATA_DIR, {
    maxSeries,
    onProgress: ({ processed, total, validSeriesCount, totalGamesCount, totalAbilityCasts, totalOpKills }) => {
      console.log(`  Progress: ${processed}/${total} series (${validSeriesCount} valid, ${totalGamesCount} maps, ${totalAbilityCasts} casts, ${totalOpKills} Op kills)...`);
    },
  });

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(corpus), "utf8");
  const sec = ((Date.now() - t0) / 1000).toFixed(2);
  const mb = (fs.statSync(CACHE_FILE).size / (1024 * 1024)).toFixed(2);
  console.log(
    `Done in ${sec}s! Indexed ${corpus.meta.seriesCount} valid series (${corpus.meta.gamesCount} maps, ${corpus.meta.roundsCount} rounds, ${corpus.teams.length} teams, ${corpus.meta.abilityCastsCount} ability casts, ${corpus.meta.opKillsCount} Operator kills).`
  );
  console.log(`Local gitignored cache (${mb} MB) written to: ${CACHE_FILE}`);
}

main().catch((err) => {
  console.error("INDEX_ERROR:", err.message);
  process.exit(1);
});

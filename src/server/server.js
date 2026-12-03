/**
 * SIGHTLINE SCOUT — Zero-Dependency Local War Room HTTP Server
 * Serves the static War Room UI plus /api/corpus backed by gitignored .cache/val_tactical_index.json
 * (or auto-builds from STL_DATA_DIR if configured; falls back cleanly to Synthetic Sandbox).
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOfficialValCorpus } from "../etl/gridValParser.js";
import { buildSyntheticValCorpus } from "../data/syntheticSandbox.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const CACHE_FILE = path.join(PROJECT_ROOT, ".cache", "val_tactical_index.json");
const DATA_DIR = path.resolve(process.env.STL_DATA_DIR || path.join(PROJECT_ROOT, "..", "stl-hackathon-2026-grid-starter"));
const PORT = Number(process.env.PORT || 4174);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

async function loadCorpus() {
  if (fs.existsSync(CACHE_FILE)) {
    const data = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    console.log(`[srv] Loaded cached official GRID VALORANT index: ${data.meta.seriesCount} series (${data.meta.gamesCount} maps, ${data.teams.length} teams, ${data.meta.abilityCastsCount} casts).`);
    return data;
  }
  const seriesCsv = path.join(DATA_DIR, "val", "series.csv");
  if (fs.existsSync(seriesCsv)) {
    console.log(`[srv] Building official GRID VALORANT index from ${DATA_DIR}...`);
    const data = await buildOfficialValCorpus(DATA_DIR);
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data), "utf8");
    return data;
  }
  console.log("[srv] No local STL_DATA_DIR found — serving Synthetic Pro VALORANT Sandbox.");
  return buildSyntheticValCorpus();
}

async function start() {
  const corpus = await loadCorpus();
  const corpusJson = JSON.stringify(corpus);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, ...corpus.meta, teamsCount: corpus.teams.length }));
      return;
    }
    if (url.pathname === "/api/corpus") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(corpusJson);
      return;
    }

    const safeRel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
    const absPath = path.resolve(PROJECT_ROOT, safeRel);
    if (!absPath.startsWith(PROJECT_ROOT) || safeRel.startsWith(".cache") || safeRel.startsWith(".git")) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      res.end("Forbidden");
      return;
    }
    if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(absPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(absPath).pipe(res);
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log(`[srv] SIGHTLINE SCOUT War Room running at http://127.0.0.1:${PORT}/ [${corpus.meta.sourceMode}]`);
  });
}

start().catch((err) => {
  console.error("[srv] Fatal startup error:", err);
  process.exit(1);
});

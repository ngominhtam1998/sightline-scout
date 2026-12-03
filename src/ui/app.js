/**
 * SIGHTLINE SCOUT — Broadcast VALORANT Tactical Scouting War Room UI Controller
 * Renders real-time Canvas 2D Utility Vector Atlas & Operator Sightline Maps, Map Veto Matrix,
 * and One-Click Markdown Coach Brief.
 */
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  TIMING_BUCKETS,
  buildValCorpusFromMetaCsvTexts,
  buildValScoutingIndex,
  formatSlug,
  generateValCoachBrief,
  getOperatorProfile,
  getUtilityAtlas,
  recommendMapVeto,
} from "../engine/valorantEngine.js";
import { buildSyntheticValCorpus } from "../data/syntheticSandbox.js";

const state = {
  index: null,
  teamAId: "",
  teamBId: "",
  map: "ascent",
  tab: "utility",
  utilSide: "both",
  utilCat: "all",
  utilPlayer: "all",
  utilScope: "opp",
  opSide: "both",
};

function el(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function projectCoord(x, y, bounds, width, height, pad = 42) {
  const minX = bounds.min.x;
  const maxX = bounds.max.x;
  const minY = bounds.min.y;
  const maxY = bounds.max.y;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const ox = (width - spanX * scale) / 2;
  const oy = (height - spanY * scale) / 2;
  return {
    px: ox + (x - minX) * scale,
    py: height - (oy + (y - minY) * scale),
    scale,
  };
}

function drawTacticalGrid(ctx, width, height, mapName, bounds) {
  ctx.fillStyle = "#060c18";
  ctx.fillRect(0, 0, width, height);

  // Subtle radar grid lines
  ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
  ctx.lineWidth = 1;
  const step = 64;
  for (let x = 32; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 32; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Playable GRID map.bounds frame
  const pMin = projectCoord(bounds.min.x, bounds.min.y, bounds, width, height);
  const pMax = projectCoord(bounds.max.x, bounds.max.y, bounds, width, height);
  ctx.strokeStyle = "rgba(0, 180, 255, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pMin.px, pMax.py, pMax.px - pMin.px, pMin.py - pMax.py);

  // Subtle corner watermark
  ctx.fillStyle = "rgba(148, 179, 224, 0.35)";
  ctx.font = "700 12px Consolas, monospace";
  ctx.fillText(`MAP: ${formatSlug(mapName).toUpperCase()} · BOUNDS [${bounds.min.x}..${bounds.max.x}, ${bounds.min.y}..${bounds.max.y}] cm`, 18, 24);
}

function drawSpikePlants(ctx, plants, bounds, width, height) {
  for (const pl of plants) {
    const pt = projectCoord(pl.x, pl.y, bounds, width, height);
    ctx.beginPath();
    ctx.arc(pt.px, pt.py, 16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 70, 85, 0.09)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pt.px, pt.py, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#ff4655";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
}

function renderUtilityCanvas(atlas) {
  const canvas = el("utility-canvas");
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;

  drawTacticalGrid(ctx, width, height, atlas.map, atlas.bounds);
  drawSpikePlants(ctx, atlas.plants, atlas.bounds, width, height);

  // Heat halo layer first
  for (const c of atlas.casts) {
    const pt = projectCoord(c.x, c.y, atlas.bounds, width, height);
    const col = CATEGORY_COLORS[c.cat] || "#38bdf8";
    ctx.beginPath();
    ctx.arc(pt.px, pt.py, 15, 0, Math.PI * 2);
    ctx.fillStyle = `${col}1c`;
    ctx.fill();
  }

  // Aim direction rays + cast origin dots
  for (const c of atlas.casts) {
    const pt = projectCoord(c.x, c.y, atlas.bounds, width, height);
    const col = CATEGORY_COLORS[c.cat] || "#38bdf8";
    const rayLen = 28;
    const dx = (c.vx || 0) * rayLen;
    const dy = -(c.vy || 0) * rayLen;

    if (Math.hypot(dx, dy) > 2) {
      ctx.beginPath();
      ctx.moveTo(pt.px, pt.py);
      ctx.lineTo(pt.px + dx, pt.py + dy);
      ctx.strokeStyle = `${col}cc`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Aim tip dot
      ctx.beginPath();
      ctx.arc(pt.px + dx, pt.py + dy, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(pt.px, pt.py, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = "#060c18";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  if (atlas.casts.length === 0) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 15px Segoe UI, sans-serif";
    ctx.fillText("No spatial utility casts match this filter (switch map, side, or category).", 180, height / 2);
  }
}

function renderOperatorCanvas(prof) {
  const canvas = el("operator-canvas");
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;

  drawTacticalGrid(ctx, width, height, prof.map, prof.bounds);
  drawSpikePlants(ctx, prof.plants, prof.bounds, width, height);

  for (const v of prof.vectors) {
    const kPt = projectCoord(v.kx, v.ky, prof.bounds, width, height);
    const vPt = projectCoord(v.vx2, v.vy2, prof.bounds, width, height);

    const col = v.firstBlood ? "#facc15" : v.side === "defender" ? "#00b4ff" : "#fb923c";
    ctx.beginPath();
    ctx.moveTo(kPt.px, kPt.py);
    ctx.lineTo(vPt.px, vPt.py);
    ctx.strokeStyle = v.firstBlood ? "rgba(250, 204, 21, 0.9)" : `${col}99`;
    ctx.lineWidth = v.firstBlood ? 2.6 : 1.7;
    ctx.stroke();

    // Arrowhead at victim position
    const ang = Math.atan2(vPt.py - kPt.py, vPt.px - kPt.px);
    const headLen = 9;
    ctx.beginPath();
    ctx.moveTo(vPt.px, vPt.py);
    ctx.lineTo(vPt.px - headLen * Math.cos(ang - 0.42), vPt.py - headLen * Math.sin(ang - 0.42));
    ctx.lineTo(vPt.px - headLen * Math.cos(ang + 0.42), vPt.py - headLen * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();

    // Sniper origin marker
    ctx.beginPath();
    ctx.arc(kPt.px, kPt.py, v.firstBlood ? 5.8 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = "#060c18";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  if (prof.vectors.length === 0) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 15px Segoe UI, sans-serif";
    ctx.fillText("No Operator kill sightlines recorded on this map/side filter — try another map or Both sides.", 140, height / 2);
  }
}

function syncSelectors() {
  const { teamList, meta } = state.index;
  const selA = el("team-a-select");
  const selB = el("team-b-select");
  const selM = el("map-select");

  const optsHtml = teamList
    .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${t.wins}-${t.losses} · ${(t.wr * 100).toFixed(0)}%)</option>`)
    .join("");
  selA.innerHTML = optsHtml;
  selB.innerHTML = optsHtml;

  if (!state.index.teamsById.has(state.teamAId)) {
    const c9 = teamList.find((t) => /^Cloud9$/i.test(t.name)) || teamList[0];
    state.teamAId = c9 ? c9.id : "";
  }
  if (!state.index.teamsById.has(state.teamBId) || state.teamBId === state.teamAId) {
    const rival = teamList.find((t) => t.id !== state.teamAId && /G2|Sentinels|MIBR|NRG|Apex/i.test(t.name))
      || teamList.find((t) => t.id !== state.teamAId)
      || teamList[0];
    state.teamBId = rival ? rival.id : state.teamAId;
  }

  selA.value = state.teamAId;
  selB.value = state.teamBId;

  const opp = state.index.teamsById.get(state.teamBId);
  const availMaps = meta.maps.length ? meta.maps : Object.keys(opp?.maps || { ascent: {} });
  if (!availMaps.includes(state.map)) {
    // Pick map where opponent has the richest spatial utility + Op data
    const richest = Object.values(opp?.maps || {}).sort(
      (a, b) => (b.utilityCasts.length + b.opVectors.length * 4) - (a.utilityCasts.length + a.opVectors.length * 4)
    )[0];
    state.map = richest?.map || availMaps[0] || "ascent";
  }

  selM.innerHTML = availMaps.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(formatSlug(m))}</option>`).join("");
  selM.value = state.map;

  // Badge & meta strip
  const badge = el("corpus-badge");
  const isOfficial = meta.sourceMode === "OFFICIAL_GRID_LOCAL";
  badge.className = isOfficial ? "corpus-badge" : "corpus-badge sandbox";
  badge.textContent = isOfficial
    ? `OFFICIAL GRID CORPUS · ${meta.seriesCount} SERIES (${meta.gamesCount} MAPS)`
    : `${meta.sourceMode.replace(/_/g, " ")} · ${meta.seriesCount} SERIES (${meta.gamesCount} MAPS)`;

  el("meta-strip").textContent =
    `${meta.teamsCount} Teams · ${meta.roundsCount.toLocaleString()} Rounds · ${meta.abilityCastsCount.toLocaleString()} Ability Casts · ${meta.opKillsCount.toLocaleString()} Op Kills`;
}

function renderUtilityTab() {
  const targetId = state.utilScope === "opp" ? state.teamBId : state.teamAId;
  const targetTeam = state.index.teamsById.get(targetId);

  const playerSel = el("util-player-select");
  const playerNames = (targetTeam?.players || []).slice(0, 8).map((p) => p.name);
  if (state.utilPlayer !== "all" && !playerNames.includes(state.utilPlayer)) {
    state.utilPlayer = "all";
  }
  playerSel.innerHTML = `<option value="all">All Starters</option>` +
    playerNames.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  playerSel.value = state.utilPlayer;

  const atlas = getUtilityAtlas(state.index, {
    teamId: targetId,
    map: state.map,
    side: state.utilSide,
    category: state.utilCat,
    playerName: state.utilPlayer,
  });

  el("util-radar-title").textContent = `${atlas.team?.name || "Team"} — ${formatSlug(atlas.map)} Utility Vector Radar`;
  el("util-radar-sub").textContent = atlas.lowRateCount > 0
    ? `Joined 3D ability aim vectors (note: ${atlas.lowRateCount} VCT Americas 2025 1 Hz casts auto-flagged per supplement spec)`
    : "Interpolated 5 Hz 3D cast coordinates & aim direction rays joined via val-ability-supplements";
  el("util-sample-pill").textContent = `${atlas.casts.length} plotted casts`;

  renderUtilityCanvas(atlas);

  const totalT = Math.max(1, atlas.timing.reduce((a, b) => a + b, 0));
  const timingHost = el("util-timing-bars");
  timingHost.innerHTML = TIMING_BUCKETS.map((b, i) => {
    const pct = Math.round((atlas.timing[i] / totalT) * 100);
    return `<div class="timing-cell">
      <div class="t-label">${escapeHtml(b.label)}</div>
      <div class="t-val">${pct}% <span class="timing-count">(${atlas.timing[i]})</span></div>
      <div class="bar-track"><div class="bar-fill" data-pct="${pct}"></div></div>
    </div>`;
  }).join("");
  timingHost.querySelectorAll(".bar-fill").forEach((bar) => {
    bar.style.width = `${bar.dataset.pct}%`;
  });

  el("util-signatures").innerHTML = atlas.signatures.length
    ? atlas.signatures.map((s) => `
      <div class="sig-item">
        <div>
          <div class="sig-title">${escapeHtml(s.player)} (${escapeHtml(formatSlug(s.agent))}) · ${escapeHtml(formatSlug(s.ability))}</div>
          <div class="sig-meta">${escapeHtml(CATEGORY_LABELS[s.cat])} · ${s.count} casts · avg ${s.avgSec}s · ${s.primarySide}</div>
        </div>
        <span class="badge-wr">${s.winRate}% WR</span>
      </div>`).join("")
    : `<p class="sub-note">No ability casts match this filter.</p>`;

  el("util-counters").innerHTML = atlas.counters.map((c) => `<li>${escapeHtml(c)}</li>`).join("");
}

function renderOperatorTab() {
  const prof = getOperatorProfile(state.index, {
    teamId: state.teamBId,
    map: state.map,
    side: state.opSide,
  });
  const t = prof.team;
  if (!t) return;

  const lift = (t.op.wrLift * 100).toFixed(1);
  el("op-kpi-strip").innerHTML = `
    <div class="kpi-box">
      <div class="k-title">Opponent Op Buy Rate</div>
      <div class="k-main val-txt">${(t.op.rate * 100).toFixed(1)}%</div>
      <div class="k-sub">Def ${(t.op.defRate * 100).toFixed(1)}% · Atk ${(t.op.atkRate * 100).toFixed(1)}%</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Round WR With Operator</div>
      <div class="k-main em-txt">${(t.op.wrWithOp * 100).toFixed(1)}%</div>
      <div class="k-sub">vs ${(t.op.wrWithoutOp * 100).toFixed(1)}% without (${Number(lift) >= 0 ? "+" : ""}${lift}%)</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Operator Kills / FBs</div>
      <div class="k-main gold-txt">${t.op.kills} · ${t.op.firstBloods} FB</div>
      <div class="k-sub">Opening FB round conv: ${(t.op.firstBloodWr * 100).toFixed(1)}%</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Op Economic Survival</div>
      <div class="k-main c9-txt">${(t.op.survivalRate * 100).toFixed(1)}%</div>
      <div class="k-sub">${t.op.rounds} Op rounds tracked</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Anti-Op Buy Alert</div>
      <div class="k-main">$4,700+</div>
      <div class="k-sub">${t.op.defRate >= 0.14 ? "HIGH DEF OP THREAT (R3+)" : "SELECTIVE OP FLEX"}</div>
    </div>`;

  el("op-radar-title").textContent = `${t.name} — ${formatSlug(prof.map)} Operator Sightline Map`;
  el("op-sample-pill").textContent = `${prof.vectors.length} sightlines on ${formatSlug(prof.map)}`;
  renderOperatorCanvas(prof);

  el("op-snipers").innerHTML = prof.snipers.length
    ? prof.snipers.map((p) => {
      const cls = p.sniperThreat >= 65 ? "threat-high" : p.sniperThreat >= 35 ? "threat-med" : "threat-low";
      const mainAgent = Object.entries(p.agents || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || "flex";
      return `<div class="sniper-item">
        <div>
          <div class="sig-title">${escapeHtml(p.name)} <span style="color:#8ea3c7;font-weight:600">(${escapeHtml(formatSlug(mainAgent))})</span></div>
          <div class="sig-meta">${p.opKills} Op kills (${p.opFirstBloods || 0} FBs) · ${p.opBuyRatePct}% Op rounds · avg ${p.avgOpDistM}m · K/D ${p.kd}</div>
        </div>
        <span class="threat-badge ${cls}">Threat ${p.sniperThreat}/100</span>
      </div>`;
    }).join("")
    : `<p class="sub-note">No Operator usage detected for this team.</p>`;

  el("op-counters").innerHTML = prof.counterAdvice.map((c) => `<li>${escapeHtml(c)}</li>`).join("");
}

function renderVetoTab() {
  const { teamA, teamB, rows } = recommendMapVeto(state.index, state.teamAId, state.teamBId);
  if (!teamA || !teamB) return;

  el("macro-kpi-strip").innerHTML = `
    <div class="kpi-box">
      <div class="k-title">Map Win Rate</div>
      <div class="k-main"><span class="c9-txt">${(teamA.wr * 100).toFixed(1)}%</span> vs <span class="val-txt">${(teamB.wr * 100).toFixed(1)}%</span></div>
      <div class="k-sub">${teamA.wins}W-${teamA.losses}L vs ${teamB.wins}W-${teamB.losses}L</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Attack Round WR</div>
      <div class="k-main"><span class="c9-txt">${(teamA.atkWr * 100).toFixed(1)}%</span> vs <span class="val-txt">${(teamB.atkWr * 100).toFixed(1)}%</span></div>
      <div class="k-sub">${teamA.atkRounds} vs ${teamB.atkRounds} Attack rounds</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Defense Round WR</div>
      <div class="k-main"><span class="c9-txt">${(teamA.defWr * 100).toFixed(1)}%</span> vs <span class="val-txt">${(teamB.defWr * 100).toFixed(1)}%</span></div>
      <div class="k-sub">${teamA.defRounds} vs ${teamB.defRounds} Defense rounds</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Pistol Round WR</div>
      <div class="k-main"><span class="c9-txt">${(teamA.pistolWr * 100).toFixed(1)}%</span> vs <span class="val-txt">${(teamB.pistolWr * 100).toFixed(1)}%</span></div>
      <div class="k-sub">${teamA.pistolRounds} vs ${teamB.pistolRounds} pistols</div>
    </div>
    <div class="kpi-box">
      <div class="k-title">Post-Plant Conv WR</div>
      <div class="k-main"><span class="c9-txt">${(teamA.postPlantWr * 100).toFixed(1)}%</span> vs <span class="val-txt">${(teamB.postPlantWr * 100).toFixed(1)}%</span></div>
      <div class="k-sub">${teamA.plantRounds} vs ${teamB.plantRounds} plants</div>
    </div>`;

  el("veto-table-wrap").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Map</th>
          <th>Veto Call</th>
          <th>Edge</th>
          <th>${escapeHtml(teamA.name)} (WR · Atk/Def)</th>
          <th>${escapeHtml(teamB.name)} (WR · Atk/Def)</th>
          <th>Opponent Op Kills</th>
          <th>Opponent Top Agent Comp</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r) => {
          const vCls = r.verdict === "PICK EDGE" ? "verdict-pick" : r.verdict === "BAN TARGET" ? "verdict-ban" : "verdict-decider";
          const topComp = r.b.topComps?.[0]?.comp || "—";
          return `<tr>
            <td><strong>${escapeHtml(formatSlug(r.map))}</strong></td>
            <td><span class="verdict-pill ${vCls}">${r.verdict}</span></td>
            <td><strong>${r.edge >= 0 ? "+" : ""}${r.edge}%</strong></td>
            <td><span class="c9-txt">${(r.a.wr * 100).toFixed(0)}%</span> (${r.a.wins}-${r.a.games - r.a.wins}) · ${(r.a.atkWr * 100).toFixed(0)}%/${(r.a.defWr * 100).toFixed(0)}%</td>
            <td><span class="val-txt">${(r.b.wr * 100).toFixed(0)}%</span> (${r.b.wins}-${r.b.games - r.b.wins}) · ${(r.b.atkWr * 100).toFixed(0)}%/${(r.b.defWr * 100).toFixed(0)}%</td>
            <td>${r.b.opKills || 0} (${r.b.opRounds || 0}r)</td>
            <td style="color:#b8c9e8;font-size:12px">${escapeHtml(topComp)}</td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>`;
}

function renderBriefTab() {
  el("coach-brief-pre").textContent = generateValCoachBrief(state.index, state.teamAId, state.teamBId, state.map);
}

function renderAll() {
  syncSelectors();
  renderUtilityTab();
  renderOperatorTab();
  renderVetoTab();
  renderBriefTab();
}

function bindEvents() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const active = b.dataset.tab === state.tab;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.toggle("active", p.id === `tab-${state.tab}`);
      });
    });
  });

  el("team-a-select").addEventListener("change", (e) => {
    state.teamAId = e.target.value;
    renderAll();
  });

  el("team-b-select").addEventListener("change", (e) => {
    state.teamBId = e.target.value;
    state.utilPlayer = "all";
    renderAll();
  });

  el("map-select").addEventListener("change", (e) => {
    state.map = e.target.value;
    renderAll();
  });

  el("swap-btn").addEventListener("click", () => {
    const tmp = state.teamAId;
    state.teamAId = state.teamBId;
    state.teamBId = tmp;
    state.utilPlayer = "all";
    renderAll();
  });

  el("util-side-filters").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-side]");
    if (!btn) return;
    state.utilSide = btn.dataset.side;
    el("util-side-filters").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderUtilityTab();
  });

  el("util-cat-filters").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cat]");
    if (!btn) return;
    state.utilCat = btn.dataset.cat;
    el("util-cat-filters").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderUtilityTab();
  });

  el("util-player-select").addEventListener("change", (e) => {
    state.utilPlayer = e.target.value;
    renderUtilityTab();
  });

  el("util-scope-select").addEventListener("change", (e) => {
    state.utilScope = e.target.value;
    state.utilPlayer = "all";
    renderUtilityTab();
  });

  el("op-side-filters").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-op-side]");
    if (!btn) return;
    state.opSide = btn.dataset.opSide;
    el("op-side-filters").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderOperatorTab();
  });

  el("copy-brief-btn").addEventListener("click", async () => {
    const txt = el("coach-brief-pre").textContent || "";
    try {
      await navigator.clipboard.writeText(txt);
      el("copy-brief-btn").textContent = "Copied ✓";
      setTimeout(() => { el("copy-brief-btn").textContent = "Copy Markdown"; }, 1800);
    } catch {
      el("copy-brief-btn").textContent = "Select & Copy";
    }
  });

  el("download-brief-btn").addEventListener("click", () => {
    const txt = el("coach-brief-pre").textContent || "";
    const blob = new Blob([txt], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sightline_scout_${state.map}_brief.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  el("meta-csv-input").addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    let gamesText = "";
    let rostersText = "";
    for (const f of files) {
      const content = await f.text();
      if (/games/i.test(f.name) || content.startsWith("title,series_id,game_id,game_number,map")) {
        gamesText = content;
      } else if (/rosters/i.test(f.name) || content.includes("participation_status")) {
        rostersText = content;
      }
    }
    if (!gamesText) {
      el("csv-load-status").textContent = "Please include meta/games.csv (plus optional meta/rosters.csv).";
      return;
    }
    const corpus = buildValCorpusFromMetaCsvTexts(gamesText, rostersText);
    state.index = buildValScoutingIndex(corpus);
    state.teamAId = "";
    state.teamBId = "";
    state.map = "";
    el("csv-load-status").textContent = `Loaded ${corpus.meta.gamesCount} valid VALORANT maps (${corpus.teams.length} teams) locally in-browser!`;
    renderAll();
  });

  el("reset-sandbox-btn").addEventListener("click", () => {
    state.index = buildValScoutingIndex(buildSyntheticValCorpus());
    state.teamAId = "";
    state.teamBId = "";
    state.map = "";
    el("csv-load-status").textContent = "Restored Synthetic Pro VALORANT Sandbox.";
    renderAll();
  });
}

async function boot() {
  bindEvents();
  let corpus = null;
  const isLocalHost = window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
  if (isLocalHost) {
    try {
      const res = await fetch("./api/corpus", { cache: "no-store" });
      if (res.ok) corpus = await res.json();
    } catch {
      corpus = null;
    }
  }
  if (!corpus) {
    corpus = buildSyntheticValCorpus();
  }
  state.index = buildValScoutingIndex(corpus);
  renderAll();
}

boot().catch((err) => {
  console.error("SIGHTLINE SCOUT boot failed:", err);
});

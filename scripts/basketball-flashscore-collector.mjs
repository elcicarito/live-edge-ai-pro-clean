#!/usr/bin/env node
"use strict";

// Flashscore-only basketball collector. Writes to its own files so the legacy
// SportScore archive remains untouched until the new feed is verified.
import fs from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:8000";
const DATA = path.join(process.cwd(), "data");
const CURRENT = path.join(DATA, "basketball-flashscore-current.json");
const ARCHIVE = path.join(DATA, "basketball-flashscore-archive.json");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (_) { return fallback; }
}
function atomicJson(file, value) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
  fs.renameSync(tmp, file);
}
function dateOffset(offset) {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
async function getJSON(url) {
  const response = await fetch(url, {
    headers: { "Accept": "application/json", "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error("Flashscore API HTTP " + response.status + " for " + url);
  return response.json();
}
function flatten(payload, requestedDate) {
  const out = [];
  for (const group of Array.isArray(payload?.competitions) ? payload.competitions : []) {
    const competition = group.competition || {};
    for (const row of Array.isArray(group.matches) ? group.matches : []) {
      if (!row?.id) continue;
      out.push({
        ...row,
        competition: { ...competition, name: competition.name || "Unknown competition" },
        requested_date: requestedDate,
        source: "Flashscore"
      });
    }
  }
  return out;
}
function statusOf(match) {
  return String(match?.status || match?.stage || "").toLowerCase();
}
function isLive(match) {
  return statusOf(match) === "live" ||
    /in.?progress|1st quarter|2nd quarter|3rd quarter|4th quarter|half.?time|overtime/.test(statusOf(match));
}
function isFinished(match) {
  return statusOf(match) === "finished" ||
    /ended|after.?ot|after.?penalties/.test(statusOf(match));
}
function keyOf(match) {
  return String(match?.id || match?.link || "");
}
function validPeriods(match) {
  const periods = Array.isArray(match?.periods) ? match.periods : [];
  return periods.filter(p => p && p.home !== null && p.home !== undefined &&
    p.away !== null && p.away !== undefined &&
    Number.isFinite(Number(p.home)) && Number.isFinite(Number(p.away)));
}

async function main() {
  fs.mkdirSync(DATA, { recursive: true });
  const health = await getJSON(BASE + "/health");
  if (health.status !== "ok") throw new Error("Flashscore API health check failed");

  const days = [];
  for (let offset = -7; offset <= 7; offset++) {
    const date = dateOffset(offset);
    const url = BASE + "/matches?sport=basketball&date=" + date + "&timezone=Europe%2FBratislava";
    const payload = await getJSON(url);
    if (payload.sport?.slug !== "basketball" || payload.sport?.id !== 3) {
      throw new Error("Flashscore returned a non-basketball response for " + date);
    }
    days.push(...flatten(payload, date));
    await sleep(350);
  }

  const byId = new Map();
  for (const match of days) {
    const id = keyOf(match);
    if (id) byId.set(id, match);
  }
  const matches = [...byId.values()].sort((a,b) =>
    String(a.start_time || "").localeCompare(String(b.start_time || "")));
  const live = matches.filter(isLive);
  const finished = matches.filter(isFinished);
  const now = new Date().toISOString();

  const previous = readJson(ARCHIVE, { sport: "basketball", source: "Flashscore", matches: [] });
  const archiveById = new Map((Array.isArray(previous.matches) ? previous.matches : [])
    .filter(m => m && keyOf(m)).map(m => [keyOf(m), m]));
  for (const match of finished) {
    const old = archiveById.get(keyOf(match)) || {};
    const periods = validPeriods(match);
    archiveById.set(keyOf(match), {
      ...old, ...match,
      ...(periods.length ? { periods } : {}),
      status: "finished",
      archived_at: old.archived_at || now,
      last_seen_at: now
    });
  }
  const archiveMatches = [...archiveById.values()].sort((a,b) =>
    String(b.archived_at || b.start_time || "").localeCompare(String(a.archived_at || a.start_time || "")));

  atomicJson(CURRENT, {
    sport: "basketball",
    source: "Flashscore",
    collected_at: now,
    requested_days: 15,
    fixture_count: matches.length,
    live_count: live.length,
    finished_count_seen: finished.length,
    matches,
    live_matches: live
  });
  atomicJson(ARCHIVE, {
    sport: "basketball",
    source: "Flashscore",
    updated_at: now,
    retention_policy: "permanent",
    count: archiveMatches.length,
    matches: archiveMatches
  });
  console.log("FLASHSCORE BASKETBALL COLLECTOR", JSON.stringify({
    requested_days: 15, matches: matches.length, live: live.length,
    finished_seen: finished.length, permanent_archive: archiveMatches.length,
    live_with_periods: live.filter(m => validPeriods(m).length).length
  }));
  if (!matches.length) {
    console.log("No matches in Flashscore's 15-day window; valid empty feed published.");
  }
}
main().catch(error => {
  console.error("FLASHSCORE BASKETBALL COLLECTOR FAILED:", error.stack || error.message);
  process.exitCode = 1;
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildAthleteFragments, selectAndProtectAthleteContext } from "../src/athlete-context.js";

const repo = "https://raw.githubusercontent.com/dlinanhu/athleteProfile/main";
const sources = [
  ["athlete_profile.md", "de2c6ea98570d96de58118952fbabbddffdc2ebf"],
  ["director/02_CURRENT_STATE.md", "37d4b8b9b44ba765f148adad3b0413929e80a92c"],
  ["director/04_SEASON_PLAN_2027.md", "56c3fecf57dcb954db39a33fc1f0884f112077ab"],
  ["director/01_PLAYBOOK.md", "312038801e7311406bda7fff36fe7e7d8a61b7ca"],
  ["director/03_DECISION_LOG.md", "0f5a12202f8d96a8cea6dda847a534ec01bfc26a"],
  ["Activities/bicicleta/20261229_bicicleta_rodillo_z2.md", "ff715519e9a80afb917827bfbf2edfb642643e57"],
  ["Activities/bicicleta/20261230_bicicleta_rodillo_z2.md", "3010200981520d2c7631ef94defde074d0c13034"]
];

async function fetchActualRecord([path, sha]) {
  const response = await fetch(`${repo}/${path}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`ATHLETEPROFILE_FETCH_${response.status}:${path}`);
  return { path, sha, content: await response.text() };
}

test("live integration: current AthleteProfile documents satisfy fragment contract and privacy filtering", { timeout: 30000 }, async () => {
  const records = await Promise.all(sources.map(fetchActualRecord));
  const fragments = await buildAthleteFragments(records, { sport: "cycling", source_ref: "main" });
  assert.ok(fragments.length > 20, "expected section extraction from the actual AthleteProfile documents");

  const required = ["source_path", "source_sha", "source_ref", "section", "section_level", "category", "status", "priority", "relevance_reason", "sensitivity", "transmission_policy", "content_hash", "content"];
  for (const fragment of fragments) {
    for (const field of required) {
      assert.ok(fragment[field] !== undefined && fragment[field] !== null, `missing ${field} in ${fragment.source_path}`);
    }
  }

  const result = selectAndProtectAthleteContext(fragments, {
    analysis_type: "trends",
    sport: "cycling",
    cohort_dates: ["2026-12-29", "2026-12-30"]
  });
  assert.equal(result.status, "selected");
  assert.ok(result.context.some(x => x.category === "activity" && x.record_date === "2026-12-29"));
  assert.ok(result.context.some(x => x.category === "activity" && x.record_date === "2026-12-30"));
  assert.ok(result.context.length > 0);
  assert.ok(result.context.every(x => !["identifier", "health_sensitive", "unknown"].includes(x.sensitivity)));
  assert.ok(result.context.every(x => x.privacy_action === "allowed" || x.privacy_action === "minimized"));
  assert.ok(result.excluded_count > 0, "actual source set should exercise fail-closed exclusions");
});

test("live integration: latest-session selection restricts activity fragments to the latest cohort date", { timeout: 30000 }, async () => {
  const records = await Promise.all(sources.filter(([path]) => path.startsWith("Activities/")).map(fetchActualRecord));
  const fragments = await buildAthleteFragments(records, { sport: "cycling", source_ref: "main" });
  const result = selectAndProtectAthleteContext(fragments, {
    analysis_type: "latest_session",
    sport: "cycling",
    cohort_dates: ["2026-12-29", "2026-12-30"]
  });
  assert.equal(result.status, "selected");
  const activityDates = [...new Set(result.context.filter(x => x.category === "activity").map(x => x.record_date))];
  assert.deepEqual(activityDates, ["2026-12-30"]);
});

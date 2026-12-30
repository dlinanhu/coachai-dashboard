import test from "node:test";
import assert from "node:assert/strict";
import { buildAthleteFragments, selectAndProtectAthleteContext } from "../src/athlete-context.js";

const api = "https://api.github.com/repos/dlinanhu/athleteProfile/contents";
const paths = [
  "athlete_profile.md",
  "director/02_CURRENT_STATE.md",
  "director/04_SEASON_PLAN_2027.md",
  "director/01_PLAYBOOK.md",
  "director/03_DECISION_LOG.md",
  "Activities/bicicleta/20261229_bicicleta_rodillo_z2.md",
  "Activities/bicicleta/20261230_bicicleta_rodillo_z2.md"
];

async function fetchActualRecord(path) {
  const response = await fetch(`${api}/${path}?ref=main`, {
    headers: { "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`ATHLETEPROFILE_FETCH_${response.status}:${path}`);
  const file = await response.json();
  if (file.type !== "file" || typeof file.content !== "string" || !file.sha) {
    throw new Error(`ATHLETEPROFILE_INVALID_FILE:${path}`);
  }
  const binary = atob(file.content.replace(/\\s/g, ""));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return { path, sha: file.sha, content: new TextDecoder().decode(bytes) };
}

test("live integration: current AthleteProfile documents satisfy fragment contract and privacy filtering", { timeout: 30000 }, async () => {
  const records = await Promise.all(paths.map(fetchActualRecord));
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
  const records = await Promise.all(paths.filter(path => path.startsWith("Activities/")).map(fetchActualRecord));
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

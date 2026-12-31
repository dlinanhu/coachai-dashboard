import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const dashboard = await readFile(new URL("../../index.html", import.meta.url), "utf8");

test("Worker requires exactly one supported analysis type", () => {
  assert.match(worker, /\["latest_session",\s*"trends"\]\.includes\(p\.analysis_type\)/);
  assert.match(worker, /const analysisType = payload\.analysis_type/);
});

test("Worker selects one prompt and includes analysis type in cache identity", () => {
  assert.match(worker, /const selectedPrompt = analysisType === "latest_session" \? prompts\.latest : prompts\.analysis/);
  assert.match(worker, /analysis_type: analysisType,/);
  assert.doesNotMatch(worker, /requestBothAnalyses/);
  assert.match(worker, /analysis,\s*analysis_type: analysisType/);
});

test("latest-session request uses only the latest session and up to five comparables", () => {
  assert.match(worker, /previousComparable = sessions\.slice\(0, -1\)\.slice\(-5\)\.reverse\(\)/);
  assert.match(worker, /analysisType === "latest_session"/);
});

test("dashboard exposes two independent buttons wired to distinct analysis types", () => {
  assert.match(dashboard, /id="coachAiLatestRun"/);
  assert.match(dashboard, /id="coachAiTrendRun"/);
  assert.match(dashboard, /runCoachAIAnalysis\('latest_session'\)/);
  assert.match(dashboard, /runCoachAIAnalysis\('trends'\)/);
  assert.match(dashboard, /analysis_type:kind/);
  assert.doesNotMatch(dashboard, /id="coachAiRun"/);
});

test("each dashboard action renders only its own returned analysis", () => {
  assert.match(dashboard, /const result=document\.getElementById\(latestMode\?'coachAiLatestResult':'coachAiTrendResult'\)/);
  assert.match(dashboard, /result\.innerHTML=renderMarkdown\(body\.analysis\)/);
  assert.doesNotMatch(dashboard, /body\.latest_analysis/);
  assert.doesNotMatch(dashboard, /body\.trend_analysis/);
});

test("dashboard inline JavaScript parses successfully", () => {
  const scripts = dashboard.split("<script").slice(1)
    .map(part => part.slice(part.indexOf(">") + 1).split("</script>")[0])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0, "expected an inline dashboard script");
  for (const source of scripts) new vm.Script(source);
});

test("latest-session payload is compact and trend payload retains the full cohort", () => {
  assert.match(worker, /latest_session: sortedSessions\[sortedSessions\.length - 1\] \|\| null/);
  assert.match(worker, /previous_comparable_sessions: sortedSessions\.slice\(0, -1\)\.slice\(-5\)\.reverse\(\)/);
  assert.match(worker, /sessions: sortedSessions/);
  assert.match(worker, /analysisType === "latest_session"/);
});

test("Worker limits the shared methodology context to essential sections", () => {
  assert.match(worker, /"1\. Principio de comunicación"/);
  assert.match(worker, /"2\. Comparabilidad antes de calcular"/);
  assert.match(worker, /"3\. Estadística descriptiva mínima"/);
  assert.match(worker, /"4\. Tendencia matemática"/);
  assert.match(worker, /"9\. Calidad de datos y ausencia de información"/);
  assert.match(worker, /\], 4200\)/);
  assert.doesNotMatch(worker, /"10\. Validación y trazabilidad",\s*\n\s*\], 6500\)/);
});

test("token reduction budget scales with the number of secondary context fragments", () => {
  assert.match(worker, /const maxReductionAttempts = stableCount \+ activityCount \+ recoveryCount \+ 2/);
  assert.match(worker, /attempt < maxReductionAttempts/);
  assert.doesNotMatch(worker, /attempt < 12/);
});

test("token budget failure exposes aggregate size diagnostics without athlete content", () => {
  assert.match(worker, /budget_breakdown:/);
  assert.match(worker, /system_bytes: systemBytes/);
  assert.match(worker, /user_bytes: userBytes/);
  assert.match(worker, /context_bytes_remaining: contextBytes/);
  assert.match(worker, /selected_prompt_chars: selectedPrompt\.length/);
  assert.match(worker, /cohort_session_count: payload\.sessions\.length/);
  assert.match(worker, /secondary_fragments_remaining:/);
  assert.match(worker, /configured_request_limit: budgetOptions\.requestLimit/);
  assert.doesNotMatch(worker, /budget_breakdown:\s*\{[\s\S]{0,1200}athlete_context:\s*selectedAthleteContext/);
});
